/** Which way the view of a map is to go for as long as it is held to: to the right, ahead, clockwise and nearer, each from -1 to 1. */
export interface GlideWay {
  readonly right?: number;
  readonly ahead?: number;
  readonly turn?: number;
  readonly nearer?: number;
}

/** How the view goes in the moment since it last did: in pixels, in degrees, and as many times nearer. */
export interface GlideStep {
  readonly right: number;
  readonly ahead: number;
  readonly turn: number;
  readonly nearer: number;
}

const WAYS = ['right', 'ahead', 'turn', 'nearer'] as const;
/** How fast it goes each way in a second: in pixels, in degrees, and as the logarithm of how many times nearer. */
const SPEEDS: Readonly<Record<(typeof WAYS)[number], number>> = { right: 900, ahead: 900, turn: 90, nearer: 1.2 };
/** How soon it comes to its speed, and comes to rest, in milliseconds. */
const EASING_MS = 70;
/** How long it goes at the least once it is begun, for a tap to do something, in milliseconds. */
const LEAST_MS = 130;
/** The longest a moment is taken to be, for the view not to leap after the page was held up. */
const LONGEST_MS = 50;
const AT_REST = 0.004;

/**
 * Has the view of a map go on by itself, smoothly, for as long as a key or a button is held: it comes to its speed and
 * to rest a little after being told to, and goes no further in a moment than that took.
 */
export class ViewGlide {
  private readonly held = new Map<string, GlideWay>();
  private readonly begun = new Map<string, number>();
  /** What is let go of a little after it was, by what it was held by. */
  private readonly ending = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly going = { right: 0, ahead: 0, turn: 0, nearer: 0 };
  private frame: number | null = null;
  private last = 0;

  constructor(private readonly go: (step: GlideStep) => void) {}

  /** Goes a way for as long as what it is held by is; `faster` is how many times as fast. */
  hold(by: string, way: GlideWay): void {
    // Held again before it was let go of for good, it goes on.
    if (this.keepOn(by) || !this.held.has(by)) this.begun.set(by, performance.now());
    this.held.set(by, way);
    if (this.frame !== null) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame((time) => this.step(time));
  }

  /** Lets go of what the view was held to go by. */
  letGo(by: string): void {
    const begun = this.begun.get(by);
    if (begun === undefined) return;
    const left = begun + LEAST_MS - performance.now();
    if (left <= 0) {
      this.held.delete(by);
      this.begun.delete(by);
    } else if (!this.ending.has(by)) {
      const end = () => {
        this.ending.delete(by);
        this.letGo(by);
      };
      this.ending.set(by, setTimeout(end, left));
    }
  }

  /** Calls off the letting go of what was held; whether there was any. */
  private keepOn(by: string): boolean {
    clearTimeout(this.ending.get(by));
    return this.ending.delete(by);
  }

  /** Stops at once, whatever is held. */
  stop(): void {
    for (const by of [...this.ending.keys()]) this.keepOn(by);
    this.held.clear();
    this.begun.clear();
    for (const way of WAYS) this.going[way] = 0;
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  private step(time: number): void {
    const took = Math.min(LONGEST_MS, Math.max(0, time - this.last));
    this.last = time;
    const share = 1 - Math.exp(-took / EASING_MS);
    for (const way of WAYS) {
      const wanted = [...this.held.values()].reduce((sum, held) => sum + (held[way] ?? 0), 0);
      this.going[way] += (wanted - this.going[way]) * share;
    }
    const isGoing = this.held.size > 0 || WAYS.some((way) => Math.abs(this.going[way]) > AT_REST);
    if (!isGoing) return this.stop();
    const far = (way: (typeof WAYS)[number]) => (this.going[way] * SPEEDS[way] * took) / 1000;
    this.go({ right: far('right'), ahead: far('ahead'), turn: far('turn'), nearer: Math.exp(far('nearer')) });
    if (this.frame !== null) this.frame = requestAnimationFrame((next) => this.step(next));
  }
}
