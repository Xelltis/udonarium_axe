import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureDescentService } from '@axe/application/adventure/adventure-descent.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { AdventureLootService, type Untouched } from '@axe/application/adventure/adventure-loot.service';
import { AdventureRestService } from '@axe/application/adventure/adventure-rest.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureSnareService } from '@axe/application/adventure/adventure-snare.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { type DoorRefusal, DoorService } from '@axe/application/tabletop/door.service';
import { TableToolInHandService } from '@axe/application/tabletop/table-tool-in-hand.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { readRunOptions } from '@axe/domain/adventure/run-records';
import { boundsOfSnare } from '@axe/domain/adventure/run-snares';
import { blockOf, readRunThings } from '@axe/domain/adventure/run-things';
import type { RestBar } from '@axe/domain/adventure/run-time';
import { GameCharacter } from '@axe/domain/character/game-character';
import { initialOf } from '@axe/domain/character/piece-gauge';
import { DataElement } from '@axe/domain/data/data-element';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { modifierOf, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { blastsFrom, disarmDcOf, isSet, type Snare } from '@axe/domain/rules5e/snares';
import { cellColRow, type CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { Terrain } from '@axe/domain/tabletop/terrain';

/** How long after something changes the board is looked over for who is in sight, with all that changes meanwhile. */
export const SIGHT_MS = 150;

/** What of the room changing has the board looked over. */
const LOOKED_FOR = [GameCharacter, DataElement, Terrain, PeerCursor, DungeonRun].map(({ aliasName }) => aliasName);

/** The face of one of some foes, for them to be told by: its picture, or where it has none, what its name begins with. */
export interface FoeFace {
  readonly image: string;
  readonly initial: string;
}

/** A band the party sees that has not noticed them. */
export interface UnawareBand {
  readonly id: string;
  readonly face: FoeFace;
  /** Those of it this reader is shown, under the names they go by here, as `Zombie ×2, Ghoul`. */
  readonly names: string;
}

/** What there is to strike first, and what that does to whoever is struck, or nothing where it does nothing. */
export interface FirstStrike {
  readonly bands: readonly UnawareBand[];
  readonly does: string;
}

/** Something that may be opened, drunk of, prayed at or pulled, and who of those this seat plays is near enough to, or null where nobody is. */
export interface ThingAtHand extends Untouched {
  readonly by: string | null;
  /** The name they go by here, or nothing where nobody is. */
  readonly byName: string;
  /** How far they stand from the middle of it, in cells. */
  readonly far: number;
}

/** A trap the party knows of, and who of those this seat plays would see to it, or null where nobody stands by it. */
export interface SnareAtHand {
  readonly snare: Snare;
  readonly by: string | null;
  /** The name they go by here, or nothing where nobody stands by it. */
  readonly byName: string;
  /** What a roll to see to it has to come to, or null where it takes none. */
  readonly dc: number | null;
  /** The cells it lies on: those at its top left corner, and how many it is across and down. */
  readonly on: ReturnType<typeof boundsOfSnare>;
}

/** A keg of powder that foes stand by, who of those this seat plays would light it, and whom that would catch. */
export interface KegAtHand {
  readonly keg: Snare;
  readonly by: string;
  /** The name they go by here. */
  readonly byName: string;
  /** The face of one of the foes it would catch. */
  readonly face: FoeFace;
  /** Those it would catch, under the names they go by here, as `Zombie ×2, Ghoul`. */
  readonly foes: string;
  /** Those of the party it would catch, or nothing where it would catch none of them. */
  readonly friends: string;
  /** What tells one blast from another: kegs that set one another off go up together, whichever is lit. */
  readonly blast: string;
  /** The cell it stands on, at its top left corner, and how many it is across and down. */
  readonly on: ReturnType<typeof boundsOfSnare>;
  /** The block it stands as, or null where that is gone. */
  readonly block: Terrain | null;
}

function isSameKegs(a: readonly KegAtHand[], b: readonly KegAtHand[]): boolean {
  const told = ({ keg: { id }, by, byName, face, foes, friends, blast }: KegAtHand): string =>
    [id, by, byName, face.image, foes, friends, blast].join('/');
  return a.length === b.length && a.every((one, at) => told(one) === told(b[at]) && one.block === b[at].block);
}

/** How the party stands for a rest, for the seat that leads the adventure. */
export interface Resting {
  /** Why the party may not rest now, or null where it may. */
  readonly bar: RestBar | null;
  /** How long the party would wait before a long rest, in seconds; none where it may have one now. */
  readonly wait: number;
  /** The time in the story from which a long rest may be had. */
  readonly from: number;
  /** How many bands could come upon the party as it rests long. */
  readonly wandering: number;
  /** The rules it rests by, which count the time between long rests differently. */
  readonly edition: RulesEdition;
}

function isSameBlocks(a: readonly Terrain[], b: readonly Terrain[]): boolean {
  return a.length === b.length && a.every((block, at) => block === b[at]);
}

function isSameStrike(a: FirstStrike | null, b: FirstStrike | null): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

function isSameThings(a: readonly ThingAtHand[], b: readonly ThingAtHand[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      ({ thing, block, by, byName, far }, at) =>
        thing.id === b[at].thing.id &&
        block === b[at].block &&
        by === b[at].by &&
        byName === b[at].byName &&
        far === b[at].far
    )
  );
}

/** How good a hand somebody has for a trap, for the best of those who stand by it to see to it. */
function deftness({ fighter: { creature } }: RunCast): number {
  const skill = creature.skills?.['sleight-of-hand'];
  return skill === undefined ? modifierOf(creature.scores[1]) - 10 : skill;
}

/** How far somebody stands from the middle of something, for the nearest of several to be told. */
function farFrom({ grid }: AdventureBoard, { thing: { x, y, w, h } }: Untouched, { fighter }: RunCast): number {
  const { col, row } = cellColRow(grid, fighter.at);
  const half = (fighter.span - 1) / 2;
  return Math.hypot(col + half - (x + (w - 1) / 2), row + half - (y + (h - 1) / 2));
}

/** The cell the middle of a block stands on, as a box of cells of the floor one cell across. */
function cellOfBlock(grid: CellGrid, { location, width, depth }: Terrain): { x: number; y: number; w: 1; h: 1 } {
  const at = cellIndexAt(grid, location.x + (width * grid.sizePx) / 2, location.y + (depth * grid.sizePx) / 2);
  const { col, row } = cellColRow(grid, at);
  return { x: col, y: row, w: 1, h: 1 };
}

/**
 * What there is for the party to do where they stand while no fight is on, besides going about: foes to
 * strike who have not noticed them, kegs to light beside them, things to open, stairs to go down, and rests
 * to take. The seat that runs the adventure is asked for it, and goes by the same rules as this does.
 */
@Injectable()
export class AtHandService {
  private readonly adventure = inject(AdventureRunService);
  private readonly boards = inject(AdventureBoardService);
  private readonly clock = inject(AdventureClockService);
  private readonly descent = inject(AdventureDescentService);
  private readonly doorHands = inject(DoorService);
  private readonly lookout = inject(AdventureLookoutService);
  private readonly loot = inject(AdventureLootService);
  private readonly rests = inject(AdventureRestService);
  private readonly traps = inject(AdventureSnareService);
  private readonly names = inject(PieceNameService);
  private readonly tools = inject(TableToolInHandService);
  private readonly vision = inject(VisionService);
  private readonly t = inject(TRANSLATE_FN);

  private readonly board = signal<AdventureBoard | null>(null);
  private timer: ReturnType<typeof setTimeout> | null = null;

  /** The floor as it stands, for a seat that may do anything on it now; null where the foes are held, or a tool has the presses on the table. */
  private readonly open = computed(() => {
    const board = this.board();
    return board && !board.run.isPaused && !board.run.isLost && !this.tools.isInHand() ? board : null;
  });

  /** The same with those of the party who are up and this seat's to play, or null where there are none. */
  private readonly about = computed(() => {
    const board = this.open();
    const mine = board?.cast.filter(
      ({ band, fighter, piece }) => !band && isUp(fighter) && this.adventure.mayPlay(piece)
    );
    return board && mine && mine.length > 0 ? { board, mine } : null;
  });

  /** The floor the party may go down to now, all of them being by the stairs, or null while they are not. */
  readonly below = computed(() => {
    const board = this.open();
    const mine = PeerCursor.myCursor;
    return board && mine && this.descent.isGathered(board) && this.descent.mayAsk(board, mine)
      ? board.run.floor + 1
      : null;
  });

  /**
   * How the party stands for a rest, for a seat that may lead the adventure, paused or not; null for one that
   * may not, and where the whole party fell.
   */
  readonly resting = computed<Resting | null>(
    () => {
      const board = this.board();
      if (!board || board.run.isLost || this.adventure.barred() !== null) return null;
      const wait = this.rests.waitOf(board);
      return {
        bar: this.rests.barOf(board),
        wait,
        from: this.clock.timeOf(board.run).now + wait,
        wandering: this.rests.wandering(board),
        edition: board.shelf.edition,
      };
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) }
  );

  /** The same where the party may rest from the table now: as it is not held, and no tool has the presses on it. */
  readonly restsHere = computed(() => {
    const resting = this.resting();
    return resting && resting.bar === null && this.open() ? resting : null;
  });

  /**
   * What this seat may strike first now, or null where there is nothing: nobody in sight who has not noticed,
   * or none of the party up who is this seat's to play.
   */
  readonly strike = computed<FirstStrike | null>(
    () => {
      const board = this.about()?.board;
      if (!board) return null;
      const bands = this.lookout.unaware(board).flatMap(({ id, seen }) => {
        const shown = seen.filter(({ piece }) => this.vision.mayBeListed(piece));
        const pieces = shown.map(({ piece }) => piece);
        return pieces.length > 0 ? [{ id, face: this.faceOf(pieces[0]), names: this.namesOf(pieces) }] : [];
      });
      if (bands.length < 1) return null;
      const isWorse = readRunOptions(board.run.options).surprise;
      return { bands, does: isWorse ? board.words.ambushed(board.shelf.edition) : '' };
    },
    { equal: isSameStrike }
  );

  /**
   * What of the floor nobody has put a hand to yet, each with who would: the nearest of those this seat plays
   * who reach it. Nothing where this seat plays none of the party who is up.
   */
  readonly things = computed<readonly ThingAtHand[]>(
    () => {
      const at = this.about();
      if (!at) return [];
      const { board, mine } = at;
      return this.loot.untouched(board).map((one) => {
        const [nearest] = mine
          .filter(({ fighter }) => this.loot.reaches(board, one, fighter))
          .map((who) => ({ by: who.mark, byName: this.names.shown(who.piece), far: farFrom(board, one, who) }))
          .sort((a, b) => a.far - b.far);
        return { ...one, ...(nearest ?? { by: null, byName: '', far: Infinity }) };
      });
    },
    { equal: isSameThings }
  );

  /**
   * The traps the party knows of that may go off still, each with who would see to it: of those this seat plays
   * who stand by it, the one with the best hand for it. Nothing where this seat plays none of the party who is up.
   */
  readonly snares = computed<readonly SnareAtHand[]>(
    () => {
      const at = this.about();
      if (!at) return [];
      const { board, mine } = at;
      const { edition, snares = [] } = board.battle;
      return snares
        .filter((snare) => snare.known && snare.cells.length > 0 && isSet(edition, snare))
        .map((snare) => {
          const [best] = mine
            .filter((one) => this.traps.reaches(board, snare, one))
            .sort((a, b) => deftness(b) - deftness(a));
          const on = boundsOfSnare(board.grid, snare);
          const byName = best ? this.names.shown(best.piece) : '';
          return { snare, by: best?.mark ?? null, byName, dc: disarmDcOf(edition, snare.kind), on };
        });
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) }
  );

  /**
   * The kegs of powder that would catch foes in sight as they go up, each with who would light it: of those this
   * seat plays who can, the nearest who is out of the blast, or failing that the nearest.
   */
  readonly kegs = computed<readonly KegAtHand[]>(
    () => {
      const at = this.about();
      if (!at) return [];
      const { board, mine } = at;
      const { battle, grid, table } = board;
      return (battle.snares ?? []).flatMap((keg) => {
        const { from = -1 } = keg;
        const caught = keg.kind === 'keg' && isSet(battle.edition, keg) ? this.traps.caughtBy(board, keg) : null;
        const foes = caught?.foes.filter(({ piece }) => this.vision.mayBeListed(piece)) ?? [];
        if (!caught || foes.length < 1) return [];
        const feet = ({ fighter }: RunCast): number => feetBetween(grid, fighter, { at: from, span: 1 });
        const [by] = mine
          .filter((one) => this.traps.mayLight(board, keg, one))
          .sort((a, b) => Number(caught.friends.includes(a)) - Number(caught.friends.includes(b)) || feet(a) - feet(b));
        if (!by) return [];
        const { col: x, row: y } = cellColRow(grid, from);
        const on = { x, y, w: 1, h: 1 };
        return [
          {
            keg,
            by: by.mark,
            byName: this.names.shown(by.piece),
            face: this.faceOf(foes[0].piece),
            foes: this.namesOf(foes.map(({ piece }) => piece)),
            friends: this.namesOf(caught.friends.map(({ piece }) => piece)),
            blast: blastsFrom(battle, [from])
              .map((one) => one.keg.id)
              .sort()
              .join(),
            on,
            block: blockOf(table.terrains, on, grid.sizePx),
          },
        ];
      });
    },
    { equal: isSameKegs }
  );

  /** The doors a lever of the floor nobody has pulled yet is there to open. */
  readonly barred = computed<readonly Terrain[]>(
    () => {
      const board = this.open();
      if (!board) return [];
      const cells = readRunThings(board.run.things).flatMap(({ done, opens = [] }) => (done ? [] : opens));
      return [...new Set(cells.flatMap((cell) => this.boards.doorAt(board, cell) ?? []))];
    },
    { equal: isSameBlocks }
  );

  /**
   * The shut doors somebody this seat plays stands by, as near as something is opened from and with no wall
   * between them, that a hand of this seat reaches: locked ones as well, as a door is found locked by trying
   * it. Nothing where this seat plays none of the party who is up.
   */
  readonly doors = computed<readonly Terrain[]>(
    () => {
      const at = this.about();
      if (!at) return [];
      const { board, mine } = at;
      return board.table.terrains.filter(
        (block) =>
          block.isDoor &&
          !block.isDoorOpen &&
          this.doorHands.reaches(block) &&
          mine.some(({ fighter }) => this.loot.reaches(board, { thing: cellOfBlock(board.grid, block) }, fighter))
      );
    },
    { equal: isSameBlocks }
  );

  /** What somebody this seat plays could put a hand to from where they stand now, the nearest to whoever would first. */
  readonly inReach = computed(() =>
    this.things()
      .filter(({ by }) => by !== null)
      .sort((a, b) => a.far - b.far)
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    inject(ObjectChangeService).objectChanged$.subscribe(({ aliasName }) => {
      if (LOOKED_FOR.includes(aliasName)) this.stir();
    }, destroyRef);
    destroyRef.onDestroy(() => {
      if (this.timer !== null) clearTimeout(this.timer);
    });
    const run = this.adventure.run();
    if (run) void this.boards.ready(run).then((isReady) => isReady && !destroyRef.destroyed && this.look());
  }

  /** Asks for the party to come at a band that has not noticed them. */
  at({ id }: UnawareBand): void {
    this.adventure.ask('strikeFirst', id);
  }

  /** Asks for something to be opened, drunk of, prayed at or pulled by whoever is near enough, and answers whether anybody is. */
  openThing({ thing, by }: ThingAtHand): boolean {
    if (by === null) return false;
    this.adventure.ask('open', by, thing.id);
    return true;
  }

  /**
   * Opens a shut door by the hand of this seat, as a press on it does, and answers why it did not where it
   * did not: `locked` for a door locked with a key.
   */
  openDoor(door: Terrain): DoorRefusal | null {
    return this.doorHands.setOpen(door, true) ? null : this.doorHands.refusalOf(door);
  }

  /** Asks for a trap to be seen to by whoever stands by it, and answers whether anybody does. */
  seeTo({ snare, by }: SnareAtHand): boolean {
    if (by === null) return false;
    this.adventure.ask('disarm', by, snare.id);
    return true;
  }

  /** Asks for a keg of powder to be lit. */
  light({ keg, by }: KegAtHand): void {
    this.adventure.ask('light', by, keg.id);
  }

  /** Asks for the party to go down the stairs. */
  goDown(): void {
    this.adventure.ask('descend');
  }

  /** Asks for the party to rest, waiting first where a long rest may not be had yet. */
  rest(kind: 'shortRest' | 'longRest'): void {
    this.adventure.ask(kind);
  }

  private stir(): void {
    this.timer ??= setTimeout(() => {
      this.timer = null;
      this.look();
    }, SIGHT_MS);
  }

  private look(): void {
    const run = this.adventure.run();
    this.board.set(run && this.boards.read(run));
  }

  private faceOf(piece: GameCharacter): FoeFace {
    return { image: piece.imageFile.url, initial: initialOf(this.names.shown(piece)) };
  }

  /** The names of some pieces in a line, those told apart by nothing but a number counted up. */
  private namesOf(pieces: readonly GameCharacter[]): string {
    const alike = new Map<string, string[]>();
    for (const piece of pieces) {
      const name = this.names.shown(piece);
      const bare = name.replace(/\s*\d+$/, '');
      alike.set(bare, [...(alike.get(bare) ?? []), name]);
    }
    return [...alike]
      .map(([name, { length: count, 0: only }]) =>
        count > 1 ? this.t('feature.dungeonRun.firstStrike.several', { name, count }) : only
      )
      .join(this.t('feature.dungeonRun.rules.comma'));
  }
}
