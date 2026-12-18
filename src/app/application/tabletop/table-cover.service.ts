import { computed, Injectable, signal } from '@angular/core';

/**
 * What lies over the table for a while, as the start of a fight told across it does, by name. While
 * anything does, the table draws nothing for what moves on it by itself, so that what covers it has the
 * page and the graphics card to itself; what the table is told is drawn all the same.
 */
@Injectable({ providedIn: 'root' })
export class TableCoverService {
  private readonly by = signal<ReadonlySet<string>>(new Set());

  /** Whether anything lies over the table now. */
  readonly covered = computed(() => this.by().size > 0);

  /** Has something lie over the table, or given false no longer, by the name it goes by. */
  cover(by: string, on: boolean): void {
    if (this.by().has(by) === on) return;
    this.by.update((all) => {
      const next = new Set(all);
      if (on) next.add(by);
      else next.delete(by);
      return next;
    });
  }
}
