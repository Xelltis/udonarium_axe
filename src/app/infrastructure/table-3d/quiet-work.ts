/** How long a piece of work waits for a quiet moment at most, in milliseconds: long enough for the first table to be shown before it. */
const WAITS_AT_MOST_MS = 5000;

/** Has some work done at a quiet moment of the page, or soon where the browser has no word for one. */
function atQuietMoment(work: () => void): void {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(work, { timeout: WAITS_AT_MOST_MS });
  else setTimeout(work, 50);
}

/**
 * Work that spares the page a wait later and that nothing on show waits for, as readying the graphics
 * card for what no one has asked for yet: begun once it is said to, and then done one piece after
 * another, each at a quiet moment. A piece that fails is left at that.
 */
export class QuietWork {
  private readonly waiting: (() => unknown)[] = [];
  private begun = false;
  private busy = false;

  constructor(private readonly quietly: (work: () => void) => void = atQuietMoment) {}

  /** Adds a piece of work, done after those added before it. */
  add(work: () => unknown): void {
    this.waiting.push(work);
    this.next();
  }

  /** Lets the work begin; nothing the second time. */
  begin(): void {
    if (this.begun) return;
    this.begun = true;
    this.next();
  }

  /** Drops the work still waiting. What is being done finishes. */
  dispose(): void {
    this.waiting.length = 0;
  }

  private next(): void {
    if (!this.begun || this.busy || this.waiting.length === 0) return;
    this.busy = true;
    this.quietly(() => void this.doNext());
  }

  private async doNext(): Promise<void> {
    try {
      await this.waiting.shift()?.();
    } catch {
      // What it would have readied is readied as it is first wanted instead.
    } finally {
      this.busy = false;
      this.next();
    }
  }
}
