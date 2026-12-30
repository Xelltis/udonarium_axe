/** A point of the page. */
interface PagePoint {
  readonly x: number;
  readonly y: number;
}

/** What the fingers holding the view have done since they were last told of. */
export interface FingersMove {
  /** How many of them hold it: two, or the one left once the other was lifted. */
  readonly fingers: 1 | 2;
  /** The middle between them, on the page, as it was and as it is. */
  readonly from: PagePoint;
  readonly to: PagePoint;
  /** How many times further apart they are. */
  readonly by: number;
  /** How far they were turned about their middle, in degrees clockwise. */
  readonly turned: number;
}

/** What is done with fingers over the map. */
export interface FingersHeard {
  /** One finger is for the tool in hand: its press, told once it is known that no second one comes down with it. */
  press(down: PointerEvent): void;
  /** Two fingers hold the view, and one of them after. */
  view(move: FingersMove): void;
}

/** How long one finger waits for a second to come down with it, in milliseconds. */
const SECOND_WITHIN_MS = 90;
/** How far one finger goes, in pixels, before it is known to be alone. */
const ALONE_PAST_PX = 7;

/**
 * Tells a finger that works on the map from two that hold the view, as those holding a map by its edges
 * do: a finger is held back for the blink of an eye until it is known whether another comes with it, and
 * the fingers of a hand that took hold of the view are nothing to the tool until all of them are lifted.
 */
export class MapEditorFingers {
  private readonly held = new Map<number, PagePoint>();
  private waiting: { readonly down: PointerEvent; readonly timer: ReturnType<typeof setTimeout> } | null = null;
  private holdsView = false;
  private listening: AbortController | null = null;

  constructor(
    private readonly page: Document,
    private readonly heard: FingersHeard
  ) {}

  /** Takes in a finger that came down on the map; what it does is told of later. */
  down(event: PointerEvent): void {
    this.held.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this.listen();
    if (this.holdsView) return;
    if (this.waiting) {
      clearTimeout(this.waiting.timer);
      this.waiting = null;
      this.holdsView = true;
    } else if (this.held.size === 1) {
      this.waiting = { down: event, timer: setTimeout(() => this.isAlone(), SECOND_WITHIN_MS) };
    }
  }

  /** Lets go of every finger, telling of none. */
  destroy(): void {
    if (this.waiting) clearTimeout(this.waiting.timer);
    this.waiting = null;
    this.held.clear();
    this.holdsView = false;
    this.listening?.abort();
    this.listening = null;
  }

  private isAlone(): void {
    const { waiting } = this;
    if (!waiting) return;
    clearTimeout(waiting.timer);
    this.waiting = null;
    this.heard.press(waiting.down);
  }

  /** Hears of the fingers before anything on the page does, to keep from it those that are nothing to it. */
  private listen(): void {
    if (this.listening) return;
    this.listening = new AbortController();
    const options = { capture: true, signal: this.listening.signal };
    this.page.addEventListener('pointermove', (event) => this.moved(event), options);
    this.page.addEventListener('pointerup', (event) => this.lifted(event), options);
    this.page.addEventListener('pointercancel', (event) => this.lifted(event), options);
  }

  private moved(event: PointerEvent): void {
    const was = this.held.get(event.pointerId);
    if (!was) return;
    const now = { x: event.clientX, y: event.clientY };
    if (this.waiting) {
      if (Math.hypot(now.x - was.x, now.y - was.y) <= ALONE_PAST_PX) return event.stopPropagation();
      return this.isAlone();
    }
    if (!this.holdsView) return;
    event.stopPropagation();
    const before = [...this.held.values()].slice(0, 2);
    this.held.set(event.pointerId, now);
    const after = [...this.held.values()].slice(0, 2);
    this.heard.view(movedFrom(before, after));
  }

  private lifted(event: PointerEvent): void {
    if (!this.held.delete(event.pointerId)) return;
    if (this.waiting && event.type === 'pointerup') this.isAlone();
    if (this.holdsView) event.stopPropagation();
    if (this.held.size < 1) this.destroy();
  }
}

function movedFrom(before: readonly PagePoint[], after: readonly PagePoint[]): FingersMove {
  const [a, b] = before;
  const [c, d] = after;
  if (!b || !d) return { fingers: 1, from: a, to: c, by: 1, turned: 0 };
  const apart = Math.hypot(b.x - a.x, b.y - a.y);
  const now = Math.hypot(d.x - c.x, d.y - c.y);
  const turned = ((Math.atan2(d.y - c.y, d.x - c.x) - Math.atan2(b.y - a.y, b.x - a.x)) * 180) / Math.PI;
  return {
    fingers: 2,
    from: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    to: { x: (c.x + d.x) / 2, y: (c.y + d.y) / 2 },
    by: apart > 0 && now > 0 ? now / apart : 1,
    turned: turned - Math.round(turned / 360) * 360,
  };
}
