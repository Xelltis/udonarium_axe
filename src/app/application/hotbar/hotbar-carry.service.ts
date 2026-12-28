import { computed, Injectable, signal } from '@angular/core';
import type { HotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';

/** Something on its way to a slot under the pointer, as it is drawn there. */
export interface HotbarCarried {
  readonly draft: HotbarSlotDraft;
  readonly name: string;
  /** The picture it is known by; empty for one with none. */
  readonly picture: string;
}

/** The bar, as whatever is carried to it knows it: where the pointer is over it, and what is let go of there. */
export interface HotbarTaker {
  /** Shows what is carried with the pointer here, and where on the bar it would land. */
  over(carried: HotbarCarried, x: number, y: number): void;
  /** Takes what is let go of here into the slot under the pointer. False where there is none. */
  drop(carried: HotbarCarried, x: number, y: number): boolean;
  /** What was carried is let go of, or given up: nothing is shown of it any longer. */
  done(): void;
}

/**
 * Carries something from wherever the reader took hold of it, as a line of a chat palette, to the slot of
 * the bar they let go of it over: the way to choose the slot, where `HotbarFillService` takes the first
 * free one. Nothing is carried while no bar stands to take it.
 */
@Injectable({ providedIn: 'root' })
export class HotbarCarryService {
  private readonly taker = signal<HotbarTaker | null>(null);
  private carried: HotbarCarried | null = null;

  /** Whether a bar stands to carry something to. */
  readonly mayCarry = computed(() => this.taker() !== null);

  /** Has a bar take what is carried from now on. Answers what stops it. */
  standBy(taker: HotbarTaker): () => void {
    this.taker.set(taker);
    return () => {
      if (this.taker() !== taker) return;
      this.cancel();
      this.taker.set(null);
    };
  }

  begin(carried: HotbarCarried, x: number, y: number): void {
    this.carried = carried;
    this.move(x, y);
  }

  move(x: number, y: number): void {
    if (this.carried) this.taker()?.over(this.carried, x, y);
  }

  /** Lets go of what is carried. False where it landed on no slot. */
  drop(x: number, y: number): boolean {
    const { carried } = this;
    this.carried = null;
    const taker = this.taker();
    if (!carried || !taker) return false;
    const landed = taker.drop(carried, x, y);
    taker.done();
    return landed;
  }

  cancel(): void {
    if (!this.carried) return;
    this.carried = null;
    this.taker()?.done();
  }
}
