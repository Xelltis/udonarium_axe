import { observeSize } from '@axe/core/util/observe-size';

/** How far from its foot, in px, a log still counts as standing at it. */
export const LOG_FOOT_PX = 8;
/** How many frames in a row the foot has to stay where it is for the log to have settled. */
const STILL_FRAMES = 3;
/** The most frames a log is brought back to its foot over, for lines that never come to rest. */
const SETTLING_FRAMES_MOST = 60;
/** What the reader moves a log with: once they do so, it is theirs again. */
const READERS_HANDS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/** What a log asks of the window it stands in. */
export interface ChatLogFootHost {
  /** Draws the newest lines and brings the log to them. */
  drawNewest(): void;
  /** The log was scrolled by its reader, or has come to rest in another size. */
  moved(): void;
}

/**
 * Keeps a log that stands at its foot there as it is given another size, by palettes put beside it, a
 * docked column made narrower or a layout called up.
 *
 * Another width breaks every line anew, over several frames, and the browser cuts the scroll short on
 * the way; the `scroll` it tells of then says nothing of the reader. So the log leaves its foot only by
 * the reader's own hand, and until its lines have come to rest no scroll is taken for theirs.
 */
export class ChatLogFoot {
  /** Whether the reader stands at the foot of the log. */
  private stands = true;
  /** The size the log was last told to have, as the browser gives it to whoever asks. */
  private seen: { readonly width: number; readonly height: number } | null = null;
  /** The width the lines were last broken at, in px; 0 until the log is first drawn. */
  private wide = 0;
  /** The frame the log is next looked at in as it settles; null while it is at rest. */
  private frame: number | null = null;
  private frames = 0;
  private still = 0;

  constructor(
    private readonly log: HTMLElement,
    private readonly host: ChatLogFootHost
  ) {}

  /** Watches the log from here on. Answers what stops it. */
  watch(): () => void {
    const scrolled = () => this.onScroll();
    const handled = () => this.letGo();
    const stopSize = observeSize(this.log, ({ width }) => this.onSize(width));
    this.log.addEventListener('scroll', scrolled, { passive: true });
    for (const name of READERS_HANDS) this.log.addEventListener(name, handled, { passive: true });
    return () => {
      stopSize();
      this.letGo();
      this.log.removeEventListener('scroll', scrolled);
      for (const name of READERS_HANDS) this.log.removeEventListener(name, handled);
    };
  }

  /** Has the next scroll taken for the reader's own, as one to a line looked up is. */
  letGo(): void {
    if (this.frame != null) this.view.cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  private onScroll(): void {
    if (this.frame != null || this.isOfAnotherSize()) return;
    this.stands = this.distance() <= LOG_FOOT_PX;
    this.host.moved();
  }

  private onSize(width: number): void {
    this.seen = { width: this.log.clientWidth, height: this.log.clientHeight };
    if (width === 0) return;
    const before = this.wide;
    this.wide = width;
    if (before === 0) return;
    if (!this.stands) return this.host.moved();
    if (width !== before) this.host.drawNewest();
    this.frames = 0;
    this.still = 0;
    this.log.scrollTop = this.log.scrollHeight;
    this.frame ??= this.view.requestAnimationFrame(() => this.settle());
  }

  /** Brings the log to its foot again, frame by frame, until the foot has stopped moving. */
  private settle(): void {
    this.frame = null;
    this.still = this.distance() > 1 ? 0 : this.still + 1;
    if (this.still === 0) this.log.scrollTop = this.log.scrollHeight;
    if (this.still < STILL_FRAMES && ++this.frames < SETTLING_FRAMES_MOST) {
      this.frame = this.view.requestAnimationFrame(() => this.settle());
    } else {
      this.host.moved();
    }
  }

  /** Whether the log has a size it has not been told of yet, so that a scroll is the browser's doing. */
  private isOfAnotherSize(): boolean {
    return (
      this.seen != null && (this.seen.width !== this.log.clientWidth || this.seen.height !== this.log.clientHeight)
    );
  }

  private distance(): number {
    return this.log.scrollHeight - this.log.clientHeight - this.log.scrollTop;
  }

  /** The window the log is drawn in: a chat popped out has its own, whose frames go on while the page is out of sight. */
  private get view(): Window {
    return this.log.ownerDocument.defaultView ?? window;
  }
}
