import { DestroyRef, inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureLeavingsService } from '@axe/application/adventure/adventure-leavings.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { AdventureTallyService } from '@axe/application/adventure/adventure-tally.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { GameObject } from '@axe/core/sync/game-object';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { keepFighters, keepSnares, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunFight } from '@axe/domain/adventure/run-records';
import { boundsOfSnare, levelOf } from '@axe/domain/adventure/run-snares';
import { blockOf } from '@axe/domain/adventure/run-things';
import { fileUntaggedImage } from '@axe/domain/media/image-tagging';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { type Battle, type Beat, isUp } from '@axe/domain/rules5e/battle';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import { canAct } from '@axe/domain/rules5e/conditions';
import { clearAfterFight } from '@axe/domain/rules5e/resting';
import {
  blastsFrom,
  calledSnare,
  disarm,
  isOpenPit,
  isSet,
  kegsInReach,
  lightKeg,
  lookRolled,
  setsOff,
  type Snare,
  spotSnares,
  spring,
  standingOn,
  tierOf,
  wouldNotice,
} from '@axe/domain/rules5e/snares';
import { breakLoose, holdOn } from '@axe/domain/rules5e/uses';
import { FloorPicture, hasRoomForFloorPicture } from '@axe/domain/tabletop/floor-picture';
import { cellColRow, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';

/** Where the pictures that mark the traps are served from. */
const PICTURES = './assets/images/snares/';

/** How long one who is caught struggles before each try to get loose, in ms, while no fight is on. */
export const STRUGGLE_MS = 2500;

/** How near a trap one has to be to see to it, in cells. */
const IN_REACH = 1;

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
  private readonly fights = inject(AdventureFightService);
  private readonly images = inject(ImageStorage);
  private readonly leavings = inject(AdventureLeavingsService);
  private readonly stage = inject(AdventureStageService);
  private readonly tallies = inject(AdventureTallyService);

  private struggling: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.struggling !== null && clearTimeout(this.struggling));
  }

  /** Looks a floor over for traps the party notices or has come to stand on, with no fight going on. */
  look(board: AdventureBoard): void {
    const { battle, cast } = board;
    const carried = new Set(PeerCursor.linkedCursors().map(({ carrying }) => carrying));
    const party = cast.filter(({ band, mark, fighter }) => !band && !carried.has(mark) && isUp(fighter));
    const beats = spotSnares(
      battle,
      party.map(({ fighter }) => fighter)
    );
    let isChanged = beats.length > 0;
    for (const snare of battle.snares ?? []) {
      const on = party.find(({ fighter }) => isUp(fighter) && setsOff(battle, snare, fighter, -1));
      if (on) beats.push(...spring(battle, snare, on.fighter, this.fights.draw));
      else if (snare.last !== undefined && !party.some(({ fighter }) => standsOn(battle, snare, fighter))) {
        delete snare.last;
        isChanged = true;
      }
    }
    if (isChanged || beats.length > 0) this.settle(board, beats);
    if (party.some(({ fighter }) => isUp(fighter) && holdOn(fighter))) this.struggle();
  }

  /** Whether one of the party is near enough to a trap they know of to see to it. */
  reaches({ battle }: AdventureBoard, snare: Snare, { fighter }: RunCast): boolean {
    if (!snare.known || !isSet(battle.edition, snare) || !isUp(fighter) || holdOn(fighter)) return false;
    const { grid } = battle.ground;
    const stands = footprintOf(grid, fighter).map((cell) => cellColRow(grid, cell));
    return snare.cells.some((cell) => {
      const { col, row } = cellColRow(grid, cell);
      return stands.some((at) => Math.max(Math.abs(at.col - col), Math.abs(at.row - row)) <= IN_REACH);
    });
  }

  /** Has one of the party see to a trap they stand by. */
  seeTo(board: AdventureBoard, one: RunCast, id: string): void {
    const snare = board.battle.snares?.find((other) => other.id === id);
    if (!snare || !this.reaches(board, snare, one)) return;
    this.settle(board, disarm(board.battle, snare, one.fighter, this.fights.draw));
  }

  /** Whether one of the party could put a light to a keg from where they stand. */
  mayLight({ battle }: AdventureBoard, keg: Snare, { fighter }: RunCast): boolean {
    return canAct(fighter) && kegsInReach(battle, fighter).includes(keg);
  }

  /** Those a keg would catch as it goes up with all it sets off, or null where no foe the party sees is one of them. */
  caughtBy({ battle, cast, seen }: AdventureBoard, { from = -1 }: Snare): CaughtByKeg | null {
    const struck = standingOn(
      battle,
      blastsFrom(battle, [from]).flatMap(({ cells }) => cells)
    );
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
    const levels = cast.flatMap(({ band, fighter: { creature } }) => (band ? [] : [creature.cr]));
    const { draw } = this.fights;
    const tier = tierOf(levelOf(levels));
    const needle: Snare = { id, kind: 'needle', cells: [], tier, look: lookRolled(draw) };
    const name = calledSnare('needle');
    const beats: Beat[] = wouldNotice(battle.edition, needle, fighter)
      ? [{ is: 'spotted', who: fighter.id, name, cells: [] }, ...disarm(battle, needle, fighter, draw)]
      : spring(battle, needle, fighter, draw);
    this.settle(board, beats);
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
      const board = run && !run.isLost && !run.isPaused && !readRunFight(run.fight) ? this.boards.read(run) : null;
      const caught = board?.cast.filter(({ band, fighter }) => !band && isUp(fighter) && holdOn(fighter)) ?? [];
      if (!board || caught.length < 1) return;
      this.settle(
        board,
        caught.flatMap(({ fighter }) => breakLoose(board.battle, fighter, this.fights.draw))
      );
      if (caught.some(({ fighter }) => holdOn(fighter))) this.struggle();
    }, STRUGGLE_MS);
  }

  /**
   * Writes down what came of a trap and shows it. Nobody lies dying with no fight on, as their friends see to
   * them; with none of them up the adventure is lost. Foes it came to have come at the party for it.
   */
  private settle(board: AdventureBoard, beats: readonly Beat[]): void {
    const { run, battle, cast } = board;
    const party = cast.filter(({ band }) => !band).map(({ fighter }) => fighter);
    const harmed = cast.filter(({ band, mark }) => band && beats.some(({ who }) => who === mark));
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        this.stage.showAtOnce(board, beats);
        for (const fighter of party) if (!isUp(fighter) && !fighter.dead) clearAfterFight(fighter);
        keepFighters(run, [...party, ...harmed.map(({ fighter }) => fighter)]);
        keepSnares(run, battle.snares ?? []);
      })
    );
    this.mark(board);
    if (party.length > 0 && !party.some(isUp)) this.tallies.close(run, 'lost');
    else if (harmed.length > 0) this.fights.harmed(run, [...new Set(harmed.flatMap(({ band }) => band?.id ?? []))]);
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
  const picture = pictureOf(battle, snare);
  if (!picture) return null;
  const { x, y, w, h } = boundsOfSnare(grid, snare);
  return { picture, x, y, cells: Math.max(w, h) };
}

/** The picture a trap is marked by as it stands, or null for one nobody knows of and one that was seen to. */
function pictureOf({ edition }: Battle, snare: Snare): string | null {
  const { kind, known, off } = snare;
  if (!known || off || snare.cells.length < 1) return null;
  if (isOpenPit(snare)) return kind === 'spikes' ? 'spikes' : 'pit';
  if (isSet(edition, snare))
    return kind === 'pit' || kind === 'spikes' ? 'lid' : kind === 'darts' || kind === 'statue' ? 'plate' : 'wire';
  return kind === 'roof' ? 'rubble' : kind === 'net' ? 'net' : null;
}
