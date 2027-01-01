import { HandFollowing, HandMove } from '@axe/domain/tabletop/camera/hand-following';

/**
 * Has a view turned by a dragging hand go after it once to a picture, a part of the way each time (`HandFollowing`).
 * A hand is only heard as it goes, which is many times in a picture's time; the view goes on in a frame of its own until
 * it is where the hand asked it to be.
 */
export class HandDrawnTurn {
  private readonly following = new HandFollowing();
  private frame: number | null = null;
  private since: number | null = null;

  /**
   * @param goBy takes the view on by so many pixels of the hand, within the frame it is to be shown in
   * @param isGliding whether a view may glide at all: it is there with the next frame where it may not
   */
  constructor(
    private readonly goBy: (by: HandMove) => void,
    private readonly isGliding: () => boolean
  ) {}

  /** Hears that the hand went on, in pixels. */
  heard(move: HandMove): void {
    this.following.heard(move);
    this.since ??= performance.now();
    this.frame ??= requestAnimationFrame((time) => this.goOn(time));
  }

  /** Lets go of what was asked for and is still to come, for the view to stay as it is or to be put somewhere else. */
  stop(): void {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    [this.frame, this.since] = [null, null];
    this.following.forget();
  }

  private goOn(time: number): void {
    this.frame = null;
    const took = Math.max(0, time - (this.since ?? time));
    const by = this.isGliding() ? this.following.goOn(took) : this.following.finish();
    this.since = this.following.isAtRest ? null : time;
    if (!this.following.isAtRest) this.frame = requestAnimationFrame((next) => this.goOn(next));
    this.goBy(by);
  }
}
