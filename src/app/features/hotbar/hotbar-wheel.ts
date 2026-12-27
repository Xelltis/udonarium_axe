/** How far a wheel is turned for one page, in px: less than a notch of a mouse's, and a short stroke on a touchpad. */
const PAGE_PX = 60;
/** How long a touchpad rests between two strokes, in ms. */
const REST_MS = 220;

/** What a turn of a wheel is read from. */
export type WheelTurn = Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode' | 'timeStamp'>;

/**
 * Counts how a wheel is turned over the bar into pages: one for each notch of a mouse's, and one for each
 * stroke on a touchpad, which goes on telling of its stroke in small steps long after the fingers are off.
 */
export class HotbarWheel {
  private stroke = 0;
  private last = -REST_MS;
  private spent = false;

  /** How many pages this turn makes: one on, one back, or none. */
  pagesOf(turn: WheelTurn): -1 | 0 | 1 {
    const delta = Math.abs(turn.deltaY) >= Math.abs(turn.deltaX) ? turn.deltaY : turn.deltaX;
    if (delta === 0) return 0;
    const way = delta > 0 ? 1 : -1;
    if (turn.deltaMode !== 0 || Math.abs(delta) >= PAGE_PX) return way;
    if (turn.timeStamp - this.last > REST_MS) {
      this.stroke = 0;
      this.spent = false;
    }
    this.last = turn.timeStamp;
    if (this.spent) return 0;
    this.stroke += delta;
    if (Math.abs(this.stroke) < PAGE_PX) return 0;
    this.spent = true;
    return this.stroke > 0 ? 1 : -1;
  }
}
