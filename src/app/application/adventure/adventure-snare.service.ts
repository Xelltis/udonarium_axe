import { DestroyRef, inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureLeavingsService } from '@axe/application/adventure/adventure-leavings.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { AdventureTallyService } from '@axe/application/adventure/adventure-tally.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { GameObject } from '@axe/core/sync/game-object';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { keepFighters, keepSnares, keepWorn, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunFight } from '@axe/domain/adventure/run-records';
import { boundsOfSnare, levelOf } from '@axe/domain/adventure/run-snares';
import { blockOf } from '@axe/domain/adventure/run-things';
import { fileUntaggedImage } from '@axe/domain/media/image-tagging';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import {
  type Battle,
  type Beat,
  type Fighter,
  hasBodyToGoTo,
  isItsOwn,
  isTrapAtWork,
  isUp,
} from '@axe/domain/rules5e/battle';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import { canAct } from '@axe/domain/rules5e/conditions';
import { hasHands } from '@axe/domain/rules5e/grappling';
import { clearAfterFight } from '@axe/domain/rules5e/resting';
import { SNARE_STOPS, type SnareStop, STONE_SPAN } from '@axe/domain/rules5e/snare-rules';
import { bestStop, disarm, stopsFor } from '@axe/domain/rules5e/snare-stops';
import {
  blastsFrom,
  calledSnare,
  caughtByBlast,
  isOpenPit,
  isSet,
  kegsInReach,
  lightKeg,
  lookRolled,
  setsOff,
  type Snare,
  type SnareKind,
  spotSnares,
  spring,
  tierOf,
  wadeAfoot,
  wouldNotice,
} from '@axe/domain/rules5e/snares';
import { comeBeforeFaces } from '@axe/domain/rules5e/stone-faces';
import { breakLoose, holdOn } from '@axe/domain/rules5e/uses';
import { FloorPicture, hasRoomForFloorPicture } from '@axe/domain/tabletop/floor-picture';
import { cellColRow, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';

/** Where the pictures that mark the traps are served from. */
const PICTURES = './assets/images/snares/';

/** How long one who is caught struggles before each try to get loose, in ms, while no fight is on. */
export const STRUGGLE_MS = 2500;

/** How many cells out of where a keg stood the ground is scorched, once it has gone up. */
const SCORCHED = 1;

/** Those a keg of powder would catch as it goes up, of everybody the party sees. */
export interface CaughtByKeg {
  readonly foes: readonly RunCast[];
  readonly friends: readonly RunCast[];
}

/** What marks a trap on the floor: the picture, its top left corner in cells, and how many it is across. */
interface SnareMark {
  readonly picture: string;
  readonly x: number;
  readonly y: number;
  readonly cells: number;
}

/**
 * The traps of a floor while the party goes about it: noticed by those of sharp eyes, gone off under whoever
 * steps on one, and seen to by hand. Each the party knows of is marked on the floor. Only the seat that runs
 * the adventure does any of it; where a walk ends for a trap, the seat that moves the piece sees to itself.
 */
@Injectable({ providedIn: 'root' })
export class AdventureSnareService {
  private readonly boards = inject(AdventureBoardService);
  private readonly deeds = inject(AdventureDeedsService);
  private readonly fights = inject(AdventureFightService);
  private readonly images = inject(ImageStorage);
  private readonly leavings = inject(AdventureLeavingsService);
  private readonly stage = inject(AdventureStageService);
  private readonly tallies = inject(AdventureTallyService);

  private struggling: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.deeds.handle('look', (run) => {
      const board = readRunFight(run.fight) ? null : this.boards.read(run);
      if (board) this.look(board);
    });
    this.deeds.handle('struggle', (run) => this.settleStruggle(run));
    inject(DestroyRef).onDestroy(() => this.struggling !== null && clearTimeout(this.struggling));
  }

  /** Looks a floor over for traps the party notices or has come to stand on, with no fight going on. */
  look(board: AdventureBoard): void {
    const { battle, cast } = board;
    const carried = new Set(PeerCursor.linkedCursors().map(({ carrying }) => carrying));
    const party = cast.filter(({ band, mark, fighter }) => !band && !carried.has(mark) && isUp(fighter));
    const beats = spotSnares(
      battle,
      party.flatMap(({ fighter }) => (isItsOwn(fighter) ? [fighter] : []))
    );
    beats.push(...comeBeforeFaces(battle, this.fights.draw));
    let isChanged = beats.length > 0;
    for (const snare of battle.snares ?? []) {
      if (snare.kind === 'filth') {
        const about = party.map(({ fighter }) => fighter);
        const [came, isOther] = wadeAfoot(battle, snare, about, this.fights.draw);
        beats.push(...came);
        isChanged ||= isOther;
        continue;
      }
      const on = party.find(({ fighter }) => isUp(fighter) && setsOff(battle, snare, fighter, -1));
      if (on) beats.push(...spring(battle, snare, on.fighter, this.fights.draw));
      else if (snare.last !== undefined && !party.some(({ fighter }) => standsOn(battle, snare, fighter))) {
        delete snare.last;
        isChanged = true;
      }
    }
    if (isChanged || beats.length > 0 || isTrapAtWork(battle)) this.settle(board, beats);
    if (party.some(({ fighter }) => isItsOwn(fighter) && holdOn(fighter))) this.struggle();
  }

  /** What one of the party may do about a trap from where it stands, by what was found of that. */
  waysTo({ battle }: AdventureBoard, snare: Snare, { fighter }: RunCast): SnareStop[] {
    return holdOn(fighter) ? [] : stopsFor(battle, fighter, snare);
  }

  /**
   * Has one of the party see to a trap they stand by, by one way of doing so, named after the trap with a stroke
   * between the two, or by the one they do best where none is.
   */
  seeTo(board: AdventureBoard, one: RunCast, what: string): void {
    const way = SNARE_STOPS.find((stop) => what.endsWith(`/${stop}`));
    const id = way ? what.slice(0, -way.length - 1) : what;
    const snare = board.battle.snares?.find((other) => other.id === id);
    if (!snare || this.waysTo(board, snare, one).length < 1) return;
    this.settle(board, disarm(board.battle, snare, one.fighter, this.fights.draw, way));
  }

  /** Whether one of the party could put a light to a keg from where they stand. */
  mayLight({ battle }: AdventureBoard, keg: Snare, { fighter }: RunCast): boolean {
    return canAct(fighter) && hasHands(battle, fighter) && kegsInReach(battle, fighter).includes(keg);
  }

  /** Those a keg would catch as it goes up with all it sets off, or null where no foe the party sees is one of them. */
  caughtBy({ battle, cast, seen }: AdventureBoard, { from = -1 }: Snare): CaughtByKeg | null {
    const struck = blastsFrom(battle, [from]).flatMap((blast) => caughtByBlast(battle, blast));
    const caught = cast.filter(({ fighter, mark }) => struck.includes(fighter) && seen.has(mark));
    const foes = caught.filter(({ band }) => band);
    return foes.length > 0 ? { foes, friends: caught.filter(({ band }) => !band) } : null;
  }

  /** Has one of the party put a light to a keg some foe stands by, which is all there is to gain by it. */
  light(board: AdventureBoard, one: RunCast, id: string): void {
    const keg = board.battle.snares?.find((other) => other.id === id);
    if (!keg || keg.from === undefined || !this.mayLight(board, keg, one) || !this.caughtBy(board, keg)) return;
    this.settle(board, lightKeg(board.battle, one.fighter, keg.from, this.fights.draw));
  }

  /**
   * What comes of a needle set in a lock, at the hand of whoever opens it: seen to where they notice it, and
   * stuck in them where they do not or their hand slips.
   */
  onALock(board: AdventureBoard, { fighter }: RunCast, id: string): void {
    const { battle, cast } = board;
    const levels = cast.flatMap(({ band, ally, fighter: { creature } }) => (band || ally ? [] : [creature.cr]));
    const { draw } = this.fights;
    const tier = tierOf(levelOf(levels));
    const needle: Snare = { id, kind: 'needle', cells: [], tier, look: lookRolled(draw), pored: lookRolled(draw) };
    if (wouldNotice(battle, needle, fighter)) needle.known = true;
    const seen: Beat[] = needle.known
      ? [{ is: 'spotted', who: fighter.id, name: calledSnare('needle'), cells: [] }]
      : [];
    const isStopped = bestStop(battle, fighter, stopsFor(battle, fighter, needle)) !== undefined;
    const came = isStopped ? disarm(battle, needle, fighter, draw) : spring(battle, needle, fighter, draw);
    this.settle(board, [...seen, ...came]);
  }

  /**
   * Marks on the floor each trap the party knows of, as it stands now, takes off what marks one no more, and has a
   * keg that has gone up lie there in pieces; all of it only once what a fight is still showing has been seen.
   */
  mark({ run, table, grid, battle, words }: AdventureBoard): void {
    const snares = battle.snares ?? [];
    if (DungeonRun.current() !== run || readRunFight(run.fight)?.busy) return;
    for (const { kind, from = -1, sprung = 0 } of snares) {
      if (kind !== 'keg' || sprung < 1) continue;
      const { col: x, row: y } = cellColRow(grid, from);
      const block = blockOf(table.terrains, { x, y, w: 1, h: 1 }, grid.sizePx);
      if (block) void this.leavings.leave('powderKeg', block);
    }
    const laid = table.children.filter(
      (child): child is FloorPicture => child instanceof FloorPicture && child.imageIdentifier.startsWith(PICTURES)
    );
    if (snares.length < 1 && laid.length < 1) return;
    const wanted = snares.flatMap((snare) => {
      const mark = markOf(battle, grid, snare);
      if (!mark) return [];
      const url = `${PICTURES}${mark.picture}.webp`;
      return [{ url, x: mark.x * grid.sizePx, y: mark.y * grid.sizePx, cells: mark.cells, snare }];
    });
    const isLaid = (mark: (typeof wanted)[number], picture: FloorPicture): boolean =>
      picture.imageIdentifier === mark.url && picture.location.x === mark.x && picture.location.y === mark.y;
    const gone = laid.filter((picture) => !wanted.some((mark) => isLaid(mark, picture)));
    const missing = wanted.filter((mark) => !laid.some((picture) => isLaid(mark, picture)));
    if (gone.length < 1 && missing.length < 1) return;
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        for (const picture of gone) picture.destroy();
        for (const { url, x, y, cells, snare } of missing) {
          if (!hasRoomForFloorPicture(table)) return;
          const { identifier } = this.images.get(url) ?? this.images.add(url);
          fileUntaggedImage(identifier, '');
          const picture = FloorPicture.create(words.snare(snare.kind), identifier, cells, cells);
          picture.isLock = true;
          picture.location = { ...picture.location, name: 'table', x, y };
          table.appendChild(picture);
        }
      })
    );
  }

  /** Has those who are caught try to get loose in a moment, again and again until they are. */
  private struggle(): void {
    this.struggling ??= setTimeout(() => {
      this.struggling = null;
      const run = DungeonRun.current();
      if (run) this.deeds.do(run, { is: 'struggle' });
    }, STRUGGLE_MS);
  }

  private settleStruggle(run: DungeonRun): void {
    const board = !run.isPaused && !readRunFight(run.fight) ? this.boards.read(run) : null;
    const caught = board?.cast.filter(({ band, fighter }) => !band && isItsOwn(fighter) && holdOn(fighter)) ?? [];
    if (!board || caught.length < 1) return;
    this.settle(
      board,
      caught.flatMap(({ fighter }) => breakLoose(board.battle, fighter, this.fights.draw))
    );
    if (caught.some(({ fighter }) => holdOn(fighter))) this.struggle();
  }

  /**
   * Writes down what came of a trap and shows it. Nobody lies dying with no fight on, as their friends see to
   * them; with none of them up the adventure is lost. Foes it came to have come at the party for it; and a stone that
   * rolls, or a face that draws somebody, has everybody about it act by turns till that is over.
   */
  private settle(board: AdventureBoard, beats: readonly Beat[]): void {
    const { run, battle, cast } = board;
    const party = cast.filter(({ band }) => !band).map(({ fighter }) => fighter);
    const harmed = cast.filter(({ band, mark }) => band && beats.some(({ who }) => who === mark));
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        this.stage.showAtOnce(board, beats);
        clearAfterFight(
          party.filter((fighter) => !isUp(fighter) && !fighter.dead),
          battle.standing
        );
        keepFighters(run, [...party, ...harmed.map(({ fighter }) => fighter)]);
        keepSnares(run, battle.snares ?? []);
        keepWorn(run, battle.worn);
      })
    );
    this.mark(board);
    const heroes = cast.filter(({ band, ally }) => !band && !ally).map(({ fighter }) => fighter);
    const isLeft = (one: Fighter): boolean => isUp(one) || hasBodyToGoTo(battle, one);
    const bands = [...new Set(harmed.flatMap(({ band }) => band?.id ?? []))];
    if (heroes.length > 0 && !heroes.some(isLeft)) this.tallies.close(run, 'lost');
    else if (isTrapAtWork(battle)) this.fights.begin(run, bands);
    else if (bands.length > 0) this.fights.harmed(run, bands);
  }
}

function standsOn({ ground }: Battle, { cells }: Snare, fighter: RunCast['fighter']): boolean {
  return footprintOf(ground.grid, fighter).some((cell) => cells.includes(cell));
}

/** What marks a trap on the floor as it stands, or null for one that nothing does. */
function markOf(battle: Battle, grid: CellGrid, snare: Snare): SnareMark | null {
  const { kind, from = -1, sprung = 0 } = snare;
  if (kind === 'keg') {
    if (sprung < 1) return null;
    const { col, row } = cellColRow(grid, from);
    return { picture: 'scorch', x: col - SCORCHED, y: row - SCORCHED, cells: SCORCHED * 2 + 1 };
  }
  if (snare.rolling) {
    const { col, row } = cellColRow(grid, snare.rolling.at);
    return { picture: 'stone', x: col, y: row, cells: STONE_SPAN };
  }
  const picture = pictureOf(battle, snare);
  if (!picture) return null;
  const { x, y, w, h } = boundsOfSnare(grid, snare);
  return { picture, x, y, cells: Math.max(w, h) };
}

/** What marks a trap that may go off yet, where that is not the wire of it. */
const SET_PICTURES: Readonly<Partial<Record<SnareKind, string>>> = {
  pit: 'lid',
  spikes: 'lid',
  darts: 'plate',
  statue: 'plate',
  stone: 'plate',
  maw: 'face',
  terrors: 'plate',
  rift: 'plate',
  filth: 'filth',
};

/** The picture a trap is marked by as it stands, or null for one nobody knows of and one that was seen to. */
function pictureOf({ edition }: Battle, snare: Snare): string | null {
  const { kind, known, off } = snare;
  if (!known || off || snare.cells.length < 1) return null;
  if (isOpenPit(snare) && !snare.shut) return kind === 'spikes' ? 'spikes' : 'pit';
  if (isSet(edition, snare)) return SET_PICTURES[kind] ?? 'wire';
  return kind === 'roof' ? 'rubble' : kind === 'net' ? 'net' : null;
}
