import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureDescentService } from '@axe/application/adventure/adventure-descent.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { AdventureLootService, type Unopened } from '@axe/application/adventure/adventure-loot.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureSnareService } from '@axe/application/adventure/adventure-snare.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TableToolInHandService } from '@axe/application/tabletop/table-tool-in-hand.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { readRunOptions } from '@axe/domain/adventure/run-records';
import { boundsOfSnare } from '@axe/domain/adventure/run-snares';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { isUp } from '@axe/domain/rules5e/battle';
import { modifierOf } from '@axe/domain/rules5e/rules-data';
import { disarmDcOf, isSet, type Snare } from '@axe/domain/rules5e/snares';
import { cellColRow } from '@axe/domain/tabletop/fog/cell-grid';
import { Terrain } from '@axe/domain/tabletop/terrain';

/** How long after something changes the board is looked over for who is in sight, with all that changes meanwhile. */
export const SIGHT_MS = 150;

/** What of the room changing has the board looked over. */
const LOOKED_FOR = [GameCharacter, DataElement, Terrain, PeerCursor, DungeonRun].map(({ aliasName }) => aliasName);

/** A band the party sees that has not noticed them. */
export interface UnawareBand {
  readonly id: string;
  /** Those of it this reader is shown, under the names they go by here, as `Zombie ×2, Ghoul`. */
  readonly names: string;
}

/** What there is to strike first, and what that does to whoever is struck, or nothing where it does nothing. */
export interface FirstStrike {
  readonly bands: readonly UnawareBand[];
  readonly does: string;
}

/** Something that may be opened, and who of those this seat plays is near enough to, or null where nobody is. */
export interface ThingAtHand extends Unopened {
  readonly by: string | null;
  /** How far they stand from the middle of it, in cells. */
  readonly far: number;
}

/** A trap the party knows of, and who of those this seat plays would see to it, or null where nobody stands by it. */
export interface SnareAtHand {
  readonly snare: Snare;
  readonly by: string | null;
  /** What a roll to see to it has to come to, or null where it takes none. */
  readonly dc: number | null;
  /** The cells it lies on: those at its top left corner, and how many it is across and down. */
  readonly on: ReturnType<typeof boundsOfSnare>;
}

function isSameStrike(a: FirstStrike | null, b: FirstStrike | null): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

function isSameThings(a: readonly ThingAtHand[], b: readonly ThingAtHand[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      ({ thing, block, by, far }, at) =>
        thing.id === b[at].thing.id && block === b[at].block && by === b[at].by && far === b[at].far
    )
  );
}

/** How good a hand somebody has for a trap, for the best of those who stand by it to see to it. */
function deftness({ fighter: { creature } }: RunCast): number {
  const skill = creature.skills?.['sleight-of-hand'];
  return skill === undefined ? modifierOf(creature.scores[1]) - 10 : skill;
}

/** How far somebody stands from the middle of something, for the nearest of several to be told. */
function farFrom({ grid }: AdventureBoard, { thing: { x, y, w, h } }: Unopened, { fighter }: RunCast): number {
  const { col, row } = cellColRow(grid, fighter.at);
  const half = (fighter.span - 1) / 2;
  return Math.hypot(col + half - (x + (w - 1) / 2), row + half - (y + (h - 1) / 2));
}

/**
 * What there is for the party to do where they stand while no fight is on, besides going about: foes to
 * strike who have not noticed them, things to open, and stairs to go down. The seat that runs the adventure
 * is asked for it, and goes by the same rules as this does.
 */
@Injectable()
export class AtHandService {
  private readonly adventure = inject(AdventureRunService);
  private readonly boards = inject(AdventureBoardService);
  private readonly descent = inject(AdventureDescentService);
  private readonly lookout = inject(AdventureLookoutService);
  private readonly loot = inject(AdventureLootService);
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

  /** The floor the party may go down to now, all of them being by the stairs, or null while they are not. */
  readonly below = computed(() => {
    const board = this.open();
    const mine = PeerCursor.myCursor;
    return board && mine && this.descent.isGathered(board) && this.descent.mayAsk(board, mine)
      ? board.run.floor + 1
      : null;
  });

  /**
   * What this seat may strike first now, or null where there is nothing: nobody in sight who has not noticed,
   * or none of the party up who is this seat's to play.
   */
  readonly strike = computed<FirstStrike | null>(
    () => {
      const board = this.open();
      if (!board) return null;
      const mayPlay = board.cast.some(
        ({ band, fighter, piece }) => !band && isUp(fighter) && this.adventure.mayPlay(piece)
      );
      if (!mayPlay) return null;
      const bands = this.lookout.unaware(board).flatMap(({ id, seen }) => {
        const shown = seen.filter(({ piece }) => this.vision.mayBeListed(piece));
        return shown.length > 0 ? [{ id, names: this.namesOf(shown.map(({ piece }) => piece)) }] : [];
      });
      if (bands.length < 1) return null;
      const isWorse = readRunOptions(board.run.options).surprise;
      return { bands, does: isWorse ? board.words.ambushed(board.shelf.edition) : '' };
    },
    { equal: isSameStrike }
  );

  /**
   * What of the floor nobody has opened yet, each with who would open it: the nearest of those this seat plays
   * who reach it. Nothing where this seat plays none of the party who is up.
   */
  readonly things = computed<readonly ThingAtHand[]>(
    () => {
      const board = this.open();
      const mine = board?.cast.filter(
        ({ band, fighter, piece }) => !band && isUp(fighter) && this.adventure.mayPlay(piece)
      );
      if (!board || !mine || mine.length < 1) return [];
      return this.loot.unopened(board).map((one) => {
        const [nearest] = mine
          .filter(({ fighter }) => this.loot.reaches(board, one, fighter))
          .map((who) => ({ by: who.mark, far: farFrom(board, one, who) }))
          .sort((a, b) => a.far - b.far);
        return { ...one, ...(nearest ?? { by: null, far: Infinity }) };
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
      const board = this.open();
      const mine = board?.cast.filter(
        ({ band, fighter, piece }) => !band && isUp(fighter) && this.adventure.mayPlay(piece)
      );
      if (!board || !mine || mine.length < 1) return [];
      const { edition, snares = [] } = board.battle;
      return snares
        .filter((snare) => snare.known && isSet(edition, snare))
        .map((snare) => {
          const [best] = mine
            .filter((one) => this.traps.reaches(board, snare, one))
            .sort((a, b) => deftness(b) - deftness(a));
          const on = boundsOfSnare(board.grid, snare);
          return { snare, by: best?.mark ?? null, dc: disarmDcOf(edition, snare.kind), on };
        });
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) }
  );

  /** What somebody this seat plays could open from where they stand now, the nearest to whoever would first. */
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
    if (run) void this.boards.prepare(run).then(() => !destroyRef.destroyed && this.look());
  }

  /** Asks for the party to come at a band that has not noticed them. */
  at({ id }: UnawareBand): void {
    this.adventure.ask('strikeFirst', id);
  }

  /** Asks for something to be opened by whoever is near enough, and answers whether anybody is. */
  openThing({ thing, by }: ThingAtHand): boolean {
    if (by === null) return false;
    this.adventure.ask('open', by, thing.id);
    return true;
  }

  /** Asks for a trap to be seen to by whoever stands by it, and answers whether anybody does. */
  seeTo({ snare, by }: SnareAtHand): boolean {
    if (by === null) return false;
    this.adventure.ask('disarm', by, snare.id);
    return true;
  }

  /** Asks for the party to go down the stairs. */
  goDown(): void {
    this.adventure.ask('descend');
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
