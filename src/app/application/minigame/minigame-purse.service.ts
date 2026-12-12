import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import {
  hasSettled,
  type MinigamePurse,
  readPurse,
  refillPurse,
  rememberSettled,
  settlePoints,
  writePurse,
} from '@axe/domain/minigame/minigame-purse';

/**
 * The points this browser plays the room's games of chance with, every game alike, kept in this
 * browser alone, and the bets it has settled. Each change is read from what the browser keeps first and written back at once, so that
 * two tabs open on the same browser share one purse; where the browser keeps nothing, the purse lasts
 * as long as the page.
 */
@Injectable({ providedIn: 'root' })
export class MinigamePurseService {
  private readonly held = signal<MinigamePurse>(readPurse(readLocal(STORAGE_KEYS.minigamePurse)));

  /** The points this browser holds. */
  readonly points = computed(() => this.held().points);

  constructor() {
    if (typeof window === 'undefined') return;
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEYS.minigamePurse) this.held.set(readPurse(event.newValue));
    };
    window.addEventListener('storage', onStorage);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('storage', onStorage));
  }

  /** Whether a bet has been settled here already, by the key its game settles it under. */
  hasSettled(key: string): boolean {
    return hasSettled(this.current(), key);
  }

  /**
   * Settles a bet of points, gaining or losing the payout, and answers what the points went from and
   * to; null where the bet was settled here already.
   */
  settle(key: string, payout: number): { readonly from: number; readonly to: number } | null {
    const settled = settlePoints(this.current(), key, payout);
    if (!settled) return null;
    this.keep(settled.purse);
    return { from: settled.from, to: settled.to };
  }

  /** Remembers a bet as settled, for one staked out of something other than these points. */
  remember(key: string): void {
    this.keep(rememberSettled(this.current(), key));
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
  private current(): MinigamePurse {
    const stored = readLocal(STORAGE_KEYS.minigamePurse);
    return stored === null ? this.held() : readPurse(stored);
  }

  private keep(purse: MinigamePurse): void {
    writeLocal(STORAGE_KEYS.minigamePurse, writePurse(purse));
    this.held.set(purse);
  }
}
