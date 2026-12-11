import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import {
  type ChohanPurse,
  hasSettled,
  readPurse,
  refillPurse,
  rememberSettled,
  settlePoints,
  writePurse,
} from '@axe/domain/chohan/chohan-purse';

/**
 * The points this browser plays chō-han with, kept in this browser alone, and the throws it has
 * settled. Each change is read from what the browser keeps first and written back at once, so that
 * two tabs open on the same browser share one purse; where the browser keeps nothing, the purse lasts
 * as long as the page.
 */
@Injectable({ providedIn: 'root' })
export class ChohanPurseService {
  private readonly held = signal<ChohanPurse>(readPurse(readLocal(STORAGE_KEYS.chohanPurse)));

  /** The points this browser holds. */
  readonly points = computed(() => this.held().points);

  constructor() {
    if (typeof window === 'undefined') return;
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEYS.chohanPurse) this.held.set(readPurse(event.newValue));
    };
    window.addEventListener('storage', onStorage);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('storage', onStorage));
  }

  /** Whether a round has been settled here already. */
  hasSettled(round: string): boolean {
    return hasSettled(this.current(), round);
  }

  /**
   * Settles a bet of points on a round, gaining or losing the payout, and answers what the points
   * went from and to; null where the round was settled here already.
   */
  settle(round: string, payout: number): { readonly from: number; readonly to: number } | null {
    const settled = settlePoints(this.current(), round, payout);
    if (!settled) return null;
    this.keep(settled.purse);
    return { from: settled.from, to: settled.to };
  }

  /** Remembers a round as settled, for a bet staked out of something other than these points. */
  remember(round: string): void {
    this.keep(rememberSettled(this.current(), round));
  }

  /** Whether the starting points may be taken back, which they may once none are left. */
  mayRefill(): boolean {
    return this.points() < 1;
  }

  /** Gives the starting points back where none are left. */
  refill(): void {
    this.keep(refillPurse(this.current()));
  }

  /** The purse as the browser keeps it now, or as held here where it keeps none. */
  private current(): ChohanPurse {
    const stored = readLocal(STORAGE_KEYS.chohanPurse);
    return stored === null ? this.held() : readPurse(stored);
  }

  private keep(purse: ChohanPurse): void {
    writeLocal(STORAGE_KEYS.chohanPurse, writePurse(purse));
    this.held.set(purse);
  }
}
