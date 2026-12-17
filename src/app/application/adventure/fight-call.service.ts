import { DestroyRef, inject, Injectable, signal } from '@angular/core';

/** How long the start of a fight is told of over the table, before the first turn is taken. */
export const FIGHT_TOLD_MS = 1200;

/**
 * The start of a fight, told of over the table of every seat that saw it begin. Kept apart from what
 * sees it begin, so that a room on no adventure takes on nothing of that to ask whether one has.
 */
@Injectable({ providedIn: 'root' })
export class FightCallService {
  private readonly isCalling = signal(false);
  private readonly isNear = signal(false);
  private readonly isAmbush = signal(false);
  private timer: ReturnType<typeof setTimeout> | null = null;

  /** Whether a fight has just begun. */
  readonly calling = this.isCalling.asReadonly();

  /** Whether the one that has begun did so with the party striking first. */
  readonly ambush = this.isAmbush.asReadonly();

  /** Whether one may begin any moment, for what tells of it to be read before it does. */
  readonly near = this.isNear.asReadonly();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  /** Has what tells of a fight read before one begins. */
  expect(isNear: boolean): void {
    this.isNear.set(isNear);
  }

  /** Tells of a fight that has just begun, as a strike out of nowhere where it was one. */
  call({ ambush = false } = {}): void {
    this.stop();
    this.isAmbush.set(ambush);
    this.isCalling.set(true);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.isCalling.set(false);
    }, FIGHT_TOLD_MS);
  }

  private stop(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
