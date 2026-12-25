import { computed, signal } from '@angular/core';

/**
 * What is ticked in a list narrowed by a tag, for what is done to several at once.
 *
 * A tick stays on what the list no longer shows, to be found again under its own tag, but only what
 * the list shows now is acted on: nothing is removed or filed away that the reader cannot see.
 */
export class TickList {
  private readonly _ticked = signal<ReadonlySet<string>>(new Set());
  /** The last one pressed, which a press with Shift held runs from. */
  private from: string | null = null;

  /**
   * `shown` gives the identifiers of what the list shows now, in its order, and `all` those of what
   * it would show with no tag picked.
   */
  constructor(
    private readonly shown: () => readonly string[],
    private readonly all: () => readonly string[]
  ) {}

  /** What is ticked among what the list shows, in its order: what an action on several acts on. */
  readonly acted = computed<readonly string[]>(() => {
    const ticked = this._ticked();
    return ticked.size === 0 ? [] : this.shown().filter((identifier) => ticked.has(identifier));
  });

  /** How many the list shows, ticked or not. */
  readonly shownCount = computed(() => this.shown().length);

  /** How many are ticked that another tag shows and this one does not. */
  readonly elsewhereCount = computed(() => {
    const ticked = this._ticked();
    const acted = this.acted().length;
    if (ticked.size === acted) return 0;
    return this.all().filter((identifier) => ticked.has(identifier)).length - acted;
  });

  /** Whether everything the list shows is ticked already; false for a list that shows nothing. */
  readonly allShownTicked = computed(() => this.shownCount() > 0 && this.acted().length === this.shownCount());

  has(identifier: string): boolean {
    return this._ticked().has(identifier);
  }

  /**
   * Ticks one, or unticks it. With `range`, as a press with Shift held asks for, everything between it
   * and the last one pressed is put the same way, unless the list no longer shows that one.
   */
  toggle(identifier: string, range = false): void {
    const on = !this.has(identifier);
    const span = range ? this.spanTo(identifier) : [identifier];
    this.from = identifier;
    this.set(span, on);
  }

  /** Ticks everything the list shows, leaving ticks under other tags as they are. */
  tickShown(): void {
    this.set(this.shown(), true);
  }

  /** Unticks these, as once they were acted on. */
  untick(identifiers: readonly string[]): void {
    this.set(identifiers, false);
  }

  /** Unticks everything, under other tags as well. */
  clear(): void {
    this.from = null;
    this._ticked.set(new Set());
  }

  /** Moves a tick to what took the place of the one ticked. */
  passOn(identifier: string, to: string): void {
    this.set([identifier], false);
    this.set([to], true);
  }

  private spanTo(identifier: string): readonly string[] {
    const shown = this.shown();
    const from = this.from === null ? -1 : shown.indexOf(this.from);
    const to = shown.indexOf(identifier);
    if (from < 0 || to < 0) return [identifier];
    return shown.slice(Math.min(from, to), Math.max(from, to) + 1);
  }

  private set(identifiers: readonly string[], on: boolean): void {
    this._ticked.update((ticked) => {
      const next = new Set(ticked);
      for (const identifier of identifiers) {
        if (on) next.add(identifier);
        else next.delete(identifier);
      }
      return next;
    });
  }
}
