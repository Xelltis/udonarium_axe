import { computed, Injectable, signal } from '@angular/core';
import type { MinigameName } from '@axe/domain/minigame/minigame';

/**
 * The longest a game's table is floated over the play table for a throw, should its scene never draw:
 * it is taken down then rather than left waiting.
 */
export const MINIGAME_TABLE_SHOW_LIMIT_MS = 9000;

/** A game's round floated over the play table. */
export interface MinigameTableShown {
  readonly game: MinigameName;
  readonly round: string;
}

/**
 * The round of a game this screen floats over the play table, once its throw is shown and the room has
 * the dice played on the table: one round of one game at a time, a newer one, of whichever game, taking
 * the place of the one shown.
 */
@Injectable({ providedIn: 'root' })
export class MinigameTableShowService {
  private readonly _shown = signal<MinigameTableShown | null>(null);
  /** The round shown over the play table and its game, or null while none is. */
  readonly shown = this._shown.asReadonly();
  /** The game whose table is shown over the play table, or null while none is. */
  readonly game = computed(() => this._shown()?.game ?? null);
  private limit: ReturnType<typeof setTimeout> | null = null;

  /** The round of a game shown over the play table, or null while none of that game's is. */
  roundOf(game: MinigameName): string | null {
    const shown = this._shown();
    return shown?.game === game ? shown.round : null;
  }

  /** Floats a round's throw of a game over the play table. */
  show(game: MinigameName, round: string): void {
    this._shown.set({ game, round });
    this.clearLimit();
    this.limit = setTimeout(() => this.hide(), MINIGAME_TABLE_SHOW_LIMIT_MS);
  }

  /** Takes the table off the play table. */
  hide(): void {
    this.clearLimit();
    this._shown.set(null);
  }

  private clearLimit(): void {
    if (this.limit !== null) clearTimeout(this.limit);
    this.limit = null;
  }
}
