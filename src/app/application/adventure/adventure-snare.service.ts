import { DestroyRef, inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { AdventureTallyService } from '@axe/application/adventure/adventure-tally.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { GameObject } from '@axe/core/sync/game-object';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { keepFighters, keepSnares, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunFight } from '@axe/domain/adventure/run-records';
import { boundsOfSnare, levelOf } from '@axe/domain/adventure/run-snares';
import { fileUntaggedImage } from '@axe/domain/media/image-tagging';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { type Battle, type Beat, isUp } from '@axe/domain/rules5e/battle';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import { clearAfterFight } from '@axe/domain/rules5e/resting';
import {
  calledSnare,
  disarm,
  isOpenPit,
  isSet,
  lookRolled,
  setsOff,
  type Snare,
  spotSnares,
  spring,
  tierOf,
  wouldNotice,
} from '@axe/domain/rules5e/snares';
import { breakLoose, holdOn } from '@axe/domain/rules5e/uses';
import { FloorPicture, hasRoomForFloorPicture } from '@axe/domain/tabletop/floor-picture';
import { cellColRow } from '@axe/domain/tabletop/fog/cell-grid';

/** Where the pictures that mark the traps are served from. */
const PICTURES = './assets/images/snares/';

/** How long one who is caught struggles before each try to get loose, in ms, while no fight is on. */
export const STRUGGLE_MS = 2500;

/** How near a trap one has to be to see to it, in cells. */
const IN_REACH = 1;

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

  /** Marks on the floor each trap the party knows of, as it stands now, and takes off what marks one no more. */
  mark({ run, table, grid, battle, words }: AdventureBoard): void {
    const snares = battle.snares ?? [];
    const laid = table.children.filter(
      (child): child is FloorPicture => child instanceof FloorPicture && child.imageIdentifier.startsWith(PICTURES)
    );
    if (snares.length < 1 && laid.length < 1) return;
    const wanted = snares.flatMap((snare) => {
      const picture = pictureOf(battle, snare);
      if (!picture) return [];
      const { x, y, w, h } = boundsOfSnare(grid, snare);
      const url = `${PICTURES}${picture}.webp`;
      return [{ url, x: x * grid.sizePx, y: y * grid.sizePx, cells: Math.max(w, h), snare }];
    });
    const isLaid = (mark: (typeof wanted)[number], picture: FloorPicture): boolean =>
      picture.imageIdentifier === mark.url && picture.location.x === mark.x && picture.location.y === mark.y;
    const gone = laid.filter((picture) => !wanted.some((mark) => isLaid(mark, picture)));
    const missing = wanted.filter((mark) => !laid.some((picture) => isLaid(mark, picture)));
    if (DungeonRun.current() !== run || (gone.length < 1 && missing.length < 1)) return;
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
        caught.flatMap(({ fighter }) => breakLoose(fighter, this.fights.draw))
      );
      if (caught.some(({ fighter }) => holdOn(fighter))) this.struggle();
    }, STRUGGLE_MS);
  }

  /**
   * Writes down what came of a trap and shows it. Nobody lies dying with no fight on, as their friends see to
   * them; with none of them up the adventure is lost.
   */
  private settle(board: AdventureBoard, beats: readonly Beat[]): void {
    const { run, battle, cast } = board;
    const party = cast.filter(({ band }) => !band).map(({ fighter }) => fighter);
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        this.stage.showAtOnce(board, beats);
        for (const fighter of party) if (!isUp(fighter) && !fighter.dead) clearAfterFight(fighter);
        keepFighters(run, party);
        keepSnares(run, battle.snares ?? []);
      })
    );
    this.mark(board);
    if (party.length > 0 && !party.some(isUp)) this.tallies.close(run, 'lost');
  }
}

function standsOn({ ground }: Battle, { cells }: Snare, fighter: RunCast['fighter']): boolean {
  return footprintOf(ground.grid, fighter).some((cell) => cells.includes(cell));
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
