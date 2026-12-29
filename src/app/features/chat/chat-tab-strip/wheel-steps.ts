/** A line of wheel travel in pixels, for the browsers that report the wheel in lines. */
const WHEEL_LINE_PX = 16;

/** How far a wheel has to travel before it counts as a step. */
const WHEEL_STEP_PX = 40;

/**
 * The steps a wheel turned up or down over something makes, to go from one thing to the next by. Travel is
 * gathered until it makes up a step, so a trackpad does not run through several at once, and turning back
 * starts the count again.
 */
export class WheelSteps {
  private travel = 0;

  /**
   * The way a turn of the wheel goes once it makes up a step: 1 on, -1 back, and 0 until it does; null for a
   * sideways push, which is no turn of it.
   */
  step(event: WheelEvent): 1 | -1 | 0 | null {
    const turned = travelOf(event);
    if (turned === 0) return null;
    if (this.travel !== 0 && Math.sign(turned) !== Math.sign(this.travel)) this.travel = 0;
    this.travel += turned;
    if (Math.abs(this.travel) < WHEEL_STEP_PX) return 0;
    this.travel = 0;
    return turned > 0 ? 1 : -1;
  }
}

/**
 * How far the wheel was turned, in px, up being less than none; none for a push sideways, which a trackpad
 * scrolls what is under it by.
 */
function travelOf(event: WheelEvent): number {
  if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return 0;
  const raw = event.deltaY;
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return raw * WHEEL_LINE_PX;
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return raw * WHEEL_STEP_PX;
  return raw;
}
