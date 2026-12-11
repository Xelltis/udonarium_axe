import { computed, Injectable, signal } from '@angular/core';

/**
 * The longest the table is floated over the play table for a throw, should its scene never draw: it
 * is taken down then rather than left waiting.
 */
export const CHOHAN_TABLE_SHOW_LIMIT_MS = 9000;

/**
 * The chō-han round this screen floats over the play table, once its throw is shown and the room has
 * the dice played on the table: one round at a time, a newer one taking the place of the one shown.
 */
@Injectable({ providedIn: 'root' })
export class ChohanTableShowService {
  private readonly _round = signal<string | null>(null);
  /** The round shown over the play table, or null while none is. */
  readonly round = this._round.asReadonly();
  readonly shown = computed(() => this._round() !== null);
  private limit: ReturnType<typeof setTimeout> | null = null;

  /** Floats a round's throw over the play table. */
  show(round: string): void {
    this._round.set(round);
    this.clearLimit();
    this.limit = setTimeout(() => this.hide(), CHOHAN_TABLE_SHOW_LIMIT_MS);
  }

  /** Takes the table off the play table. */
  hide(): void {
    this.clearLimit();
    this._round.set(null);
  }

  private clearLimit(): void {
    if (this.limit !== null) clearTimeout(this.limit);
    this.limit = null;
  }
}
