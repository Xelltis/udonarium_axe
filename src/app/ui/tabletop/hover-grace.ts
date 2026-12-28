import { signal } from '@angular/core';
import { isElementNode } from '@axe/core/util/dom-node';

/**
 * How long the handles a thing on the table brings out while the pointer is over it stay out once
 * the pointer has left it, so that the pointer can cross what lies between the thing and a handle
 * standing clear of it, as the table, another piece or a block's side, on its way to the handle.
 */
export const HOVER_GRACE_MS = 600;

/**
 * Whether the pointer is over a thing on the table, or left it less than {@link HOVER_GRACE_MS} ago:
 * what brings out the handles that stand clear of the thing.
 *
 * A browser tells a thing of the pointer leaving it only while the thing stays where it is in the page.
 * One taken out and put back with the pointer over it, as a piece is where the order of the pieces
 * changes under it, is never told, so while the pointer is over the thing it is taken to have left as
 * well once it is seen over anything else.
 */
export class HoverGrace {
  private readonly lingering = signal(false);
  private readonly resting = signal(false);
  private leaving: ReturnType<typeof setTimeout> | null = null;

  /** Whether the pointer is over the thing, or has only just left it. */
  readonly over = this.lingering.asReadonly();

  /** Whether the pointer is over the thing now. */
  readonly now = this.resting.asReadonly();

  /** @param thing The thing as it stands in the page, or null while it does not. */
  constructor(private readonly thing: () => Element | null) {}

  /** Says the pointer has come over the thing, or back onto it. */
  enter(): void {
    this.stay();
    this.resting.set(true);
    this.lingering.set(true);
    document.addEventListener('pointerover', this.elsewhere, true);
  }

  /** Says the pointer has left the thing, which it is taken to be over a moment longer. */
  leave(): void {
    this.stay();
    this.resting.set(false);
    this.leaving = setTimeout(() => {
      this.leaving = null;
      this.lingering.set(false);
    }, HOVER_GRACE_MS);
  }

  /** Stops waiting on the pointer having left, as the thing goes. */
  dispose(): void {
    this.stay();
  }

  private readonly elsewhere = (event: Event): void => {
    const thing = this.thing();
    if (thing && isElementNode(event.target) && !thing.contains(event.target)) this.leave();
  };

  private stay(): void {
    if (this.leaving !== null) clearTimeout(this.leaving);
    this.leaving = null;
    document.removeEventListener('pointerover', this.elsewhere, true);
  }
}
