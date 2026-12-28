import { computed, inject, Injectable, signal } from '@angular/core';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { SeatView } from '@axe/domain/tabletop/seat-view';

/**
 * Whether the table refuses to be panned, zoomed or turned.
 *
 * A display lying flat with miniatures on it is touched all the time without anybody meaning to
 * move the view, so the lock is held per client and never shared: locking the table under the
 * miniatures says nothing about the laptop across the room. Nor is it written down - it says
 * what this screen is being used for right now, and a board that comes back locked in another
 * room simply looks broken.
 *
 * It is held for each way of looking apart, as everything set of one is: a screen locked as a tabletop
 * display and then looked at as a map is free to move.
 */
@Injectable({ providedIn: 'root' })
export class ViewLockService {
  private readonly tabletop = inject(TabletopService);
  private readonly held = signal<ReadonlySet<SeatView>>(new Set());

  /** Whether the view is locked for the way this seat is looking at the table by. */
  readonly locked = computed(() => this.held().has(this.tabletop.seenView().view));

  /** Locks the table view if it is free, or frees it. Held for this client only. */
  toggle(): void {
    this.set(!this.locked());
  }

  /** Locks or frees the view for the way this seat is looking by, on this client. Neither shared nor written down. */
  set(locked: boolean): void {
    this.setFor(this.tabletop.seenView().view, locked);
  }

  /** Frees the view for every way of looking. */
  free(): void {
    this.held.set(new Set());
  }

  /** Locks or frees the view for one way of looking, whichever this seat is looking by. */
  setFor(view: SeatView, locked: boolean): void {
    const held = new Set(this.held());
    if (locked) held.add(view);
    else held.delete(view);
    this.held.set(held);
  }
}
