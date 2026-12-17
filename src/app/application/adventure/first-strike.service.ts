import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TableToolInHandService } from '@axe/application/tabletop/table-tool-in-hand.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { readRunOptions } from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { isUp } from '@axe/domain/rules5e/battle';
import { Terrain } from '@axe/domain/tabletop/terrain';

/** How long after something changes the board is looked over for who is in sight, with all that changes meanwhile. */
export const SIGHT_MS = 150;

/** What of the room changing has the board looked over. */
const LOOKED_FOR = [GameCharacter, Terrain, PeerCursor, DungeonRun].map(({ aliasName }) => aliasName);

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

function isSameStrike(a: FirstStrike | null, b: FirstStrike | null): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The foes the party sees before they are seen, and the striking of them. The seat that runs the adventure
 * is asked for it, and goes by the same sight as this does.
 */
@Injectable()
export class FirstStrikeService {
  private readonly adventure = inject(AdventureRunService);
  private readonly boards = inject(AdventureBoardService);
  private readonly lookout = inject(AdventureLookoutService);
  private readonly names = inject(PieceNameService);
  private readonly tools = inject(TableToolInHandService);
  private readonly vision = inject(VisionService);
  private readonly t = inject(TRANSLATE_FN);

  private readonly board = signal<AdventureBoard | null>(null);
  private timer: ReturnType<typeof setTimeout> | null = null;

  /**
   * What this seat may strike first now, or null where there is nothing: nobody in sight who has not noticed,
   * none of the party up who is this seat's to play, the foes held, or a tool that has the presses on the table.
   */
  readonly strike = computed<FirstStrike | null>(
    () => {
      const board = this.board();
      if (!board || board.run.isPaused || this.tools.isInHand()) return null;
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
