import { signal } from '@angular/core';

/**
 * How long the handles a thing on the table brings out while the pointer is over it stay out once
 * the pointer has left it, so that the pointer can cross what lies between the thing and a handle
 * standing clear of it, as the table, another piece or a block's side, on its way to the handle.
 */
export const HOVER_GRACE_MS = 600;

/**
 * Whether the pointer is over a thing on the table, or left it less than {@link HOVER_GRACE_MS} ago:
 * what brings out the handles that stand clear of the thing.
 */
export class HoverGrace {
  private readonly lingering = signal(false);
  private leaving: ReturnType<typeof setTimeout> | null = null;

  /** Whether the pointer is over the thing, or has only just left it. */
  readonly over = this.lingering.asReadonly();

  /** Says the pointer has come over the thing, or back onto it. */
  enter(): void {
    this.stay();
    this.lingering.set(true);
  }

  /** Says the pointer has left the thing, which it is taken to be over a moment longer. */
  leave(): void {
    this.stay();
    this.leaving = setTimeout(() => {
      this.leaving = null;
      this.lingering.set(false);
    }, HOVER_GRACE_MS);
  }

  /** Stops waiting on the pointer having left, as the thing goes. */
  dispose(): void {
    this.stay();
  }

  private stay(): void {
    if (this.leaving !== null) clearTimeout(this.leaving);
    this.leaving = null;
  }
}
