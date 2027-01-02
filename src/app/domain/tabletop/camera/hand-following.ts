/**
 * What a hand has asked for one way that is still to come, in pixels it went, and how fast it is coming, in pixels a
 * millisecond.
 */
interface Following {
  readonly left: number;
  readonly speed: number;
}

const AT_REST: Following = { left: 0, speed: 0 };

/** How long what is shown runs behind a hand that goes at an even pace, in milliseconds. */
const BEHIND_MS = 70;
/** With less than this left, in pixels, going slower than this, in pixels a millisecond, it has come to rest. */
const REST_PX = 0.05;
const REST_SPEED = 0.001;
/** No more time than this is made up for at once, in milliseconds: after a stall the view goes on rather than jumps. */
const MOST_MS = 50;

function followOn({ left, speed }: Following, ms: number): { readonly now: Following; readonly by: number } {
  const took = Math.min(MOST_MS, Math.max(0, ms));
  const pull = 2 / BEHIND_MS;
  const x = pull * took;
  // The share of what was off that is off still: an exponential, told by its series for it to hold at any step.
  const kept = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const drawn = (speed - pull * left) * took;
  const off = (drawn - left) * kept;
  const now = { left: -off, speed: (speed - pull * drawn) * kept };
  if (Math.abs(now.left) < REST_PX && Math.abs(now.speed) < REST_SPEED) return { now: AT_REST, by: left };
  return { now, by: left + off };
}

/** How far a hand went, or a view goes on after it: across the screen and down it, in pixels the hand went. */
export interface HandMove {
  readonly across: number;
  readonly down: number;
}

/**
 * What has a view turned by a dragging hand go after the hand, a part of the way with each picture. A mouse is heard in
 * whole pixels, a few of them at one picture and none at the next, and a pixel of it turns a view by several at its edge:
 * turned as it is heard, the view stands still and jumps by turns. Followed so, as a weight drawn after the hand that
 * never swings past it, the view goes as evenly as the hand does, however often that is heard and however many pictures
 * are shown.
 */
export class HandFollowing {
  private across = AT_REST;
  private down = AT_REST;

  /** Whether the view is where the hand asked it to be. */
  get isAtRest(): boolean {
    return this.across === AT_REST && this.down === AT_REST;
  }

  /** Hears that the hand went on. */
  heard({ across, down }: HandMove): void {
    if (across !== 0) this.across = { ...this.across, left: this.across.left + across };
    if (down !== 0) this.down = { ...this.down, left: this.down.left + down };
  }

  /** How far the view goes on by after so many milliseconds. */
  goOn(ms: number): HandMove {
    const [across, down] = [followOn(this.across, ms), followOn(this.down, ms)];
    [this.across, this.down] = [across.now, down.now];
    return { across: across.by, down: down.by };
  }

  /** All that is still to come, for the view to be there at once. */
  finish(): HandMove {
    const left = { across: this.across.left, down: this.down.left };
    this.forget();
    return left;
  }

  /** Lets go of what is still to come, for the view to stay as it is. */
  forget(): void {
    [this.across, this.down] = [AT_REST, AT_REST];
  }
}
