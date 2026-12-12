import { signal } from '@angular/core';
import { isHtmlElement } from '@axe/core/util/dom-node';

/** What pressing a point of a scene would do, in words. */
export interface MinigameSceneHint {
  /** What the point is, as 合計 14. */
  readonly title: string;
  /** What is set beside the title: the odds, or who alone may press it. */
  readonly aside?: string;
  /** What a press does to it, and how to take back. */
  readonly hint: string;
}

/** The words shown by the pointer over a scene, with where on the canvas they are shown, in CSS pixels. */
export interface MinigameSceneTip extends MinigameSceneHint {
  readonly x: number;
  readonly y: number;
  /** How wide the canvas is, to keep the words within it. */
  readonly width: number;
  /** Whether they are shown for a finger's tap, which words them for a finger. */
  readonly touch: boolean;
}

/** What a scene's canvas is asked as the pointer goes over it and presses it. */
export interface MinigameScenePointerHost<P> {
  /** What a point of the canvas falls on, in CSS pixels from its top left corner. */
  pointAt(x: number, y: number): P | null;
  /** What pressing a thing would do, or null where it may not be pressed now; `touch` for a finger. */
  describe(point: P, touch: boolean): MinigameSceneHint | null;
  /** Whether two points are on the same thing. */
  same(a: P, b: P): boolean;
  /** Presses a thing: a click, or a tap of a finger. */
  press(point: P): void;
  /** Takes back from a thing: a right click, or a finger resting on it. */
  lift(point: P): void;
}

/** How long a finger rests on a thing before it takes back from it, in milliseconds. */
export const SCENE_LONG_PRESS_MS = 500;
/** How long the words stay by a finger's tap, in milliseconds. */
export const SCENE_TAP_TIP_MS = 1500;
/** How far a press may move before it is no press, in CSS pixels. */
const PRESS_SLOP = 8;

interface Press<P> {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly point: P;
  readonly touch: boolean;
  lifted: boolean;
}

/**
 * The pointer over a scene's canvas: lights what it is on that may be pressed and shows in words what
 * a press would do, presses it on a click or a tap, and takes back from it on a right click or a finger
 * resting on it. A finger has no pointer to light by, so a tap shows the words for a while instead.
 *
 * A press counts only where it is let go on the same thing, near where it went down, so that a drag
 * across the scene presses nothing.
 */
export class MinigameScenePointer<P> {
  /** What the pointer is on that may be pressed, to light in the scene. */
  readonly lit = signal<P | null>(null);
  /** The words shown by the pointer, or null. */
  readonly tip = signal<MinigameSceneTip | null>(null);

  private press: Press<P> | null = null;
  private restTimer: ReturnType<typeof setTimeout> | null = null;
  private tipTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly host: MinigameScenePointerHost<P>) {}

  /** Follows a mouse or a pen over the canvas, lighting and telling what it is on. */
  move(event: PointerEvent, canvas: Element): void {
    if (event.pointerType === 'touch') return;
    const { x, y, width } = this.within(event, canvas);
    const point = this.host.pointAt(x, y);
    const hint = point ? this.host.describe(point, false) : null;
    this.lit.set(hint ? point : null);
    this.tip.set(hint ? { ...hint, x, y, width, touch: false } : null);
  }

  /**
   * Puts out the light and the words as a mouse or a pen leaves the canvas. A finger leaves it each time
   * it is lifted, so the words shown for a tap stay their while.
   */
  leave(event: PointerEvent): void {
    if (event.pointerType === 'touch') return;
    this.lit.set(null);
    this.tip.set(null);
    this.press = null;
  }

  /** Starts a press, and for a finger counts how long it rests on what it went down on. */
  down(event: PointerEvent, canvas: Element): void {
    this.endRest();
    if (event.button !== 0) {
      this.press = null;
      return;
    }
    const { x, y, width } = this.within(event, canvas);
    const point = this.host.pointAt(x, y);
    const touch = event.pointerType === 'touch';
    if (!point || !this.host.describe(point, touch)) {
      this.press = null;
      return;
    }
    const press: Press<P> = { x, y, width, point, touch, lifted: false };
    this.press = press;
    if (!touch) return;
    this.restTimer = setTimeout(() => {
      this.restTimer = null;
      if (this.press !== press) return;
      press.lifted = true;
      this.host.lift(point);
      this.showFor(press);
    }, SCENE_LONG_PRESS_MS);
  }

  /** Ends a press, pressing what it went down on where it is let go on the same thing, near where it began. */
  up(event: PointerEvent, canvas: Element): void {
    this.endRest();
    const press = this.press;
    this.press = null;
    if (!press || press.lifted) return;
    const { x, y } = this.within(event, canvas);
    if (Math.abs(x - press.x) > PRESS_SLOP || Math.abs(y - press.y) > PRESS_SLOP) return;
    const point = this.host.pointAt(x, y);
    if (!point || !this.host.same(point, press.point)) return;
    this.host.press(point);
    if (press.touch) this.showFor(press);
    else this.move(event, canvas);
  }

  /** Drops a press the browser has taken over, as for a scroll. */
  cancel(): void {
    this.endRest();
    this.press = null;
  }

  /** Takes back from what a right click is on, keeping the browser's own menu off the scene. */
  contextMenu(event: MouseEvent, canvas: Element): void {
    event.preventDefault();
    if (this.press?.touch || (event as PointerEvent).pointerType === 'touch') return;
    const { x, y } = this.within(event, canvas);
    const point = this.host.pointAt(x, y);
    if (!point || !this.host.describe(point, false)) return;
    this.host.lift(point);
  }

  /** Stops counting, for when the scene goes. */
  dispose(): void {
    this.endRest();
    if (this.tipTimer !== null) clearTimeout(this.tipTimer);
    this.tipTimer = null;
  }

  private showFor(press: Press<P>): void {
    const hint = this.host.describe(press.point, true);
    if (this.tipTimer !== null) clearTimeout(this.tipTimer);
    this.lit.set(hint ? press.point : null);
    this.tip.set(hint ? { ...hint, x: press.x, y: press.y, width: press.width, touch: true } : null);
    this.tipTimer = setTimeout(() => {
      this.tipTimer = null;
      this.lit.set(null);
      this.tip.set(null);
    }, SCENE_TAP_TIP_MS);
  }

  private endRest(): void {
    if (this.restTimer !== null) clearTimeout(this.restTimer);
    this.restTimer = null;
  }

  private within(event: MouseEvent, canvas: Element): { x: number; y: number; width: number } {
    const box = canvas.getBoundingClientRect();
    const laidWidth = isHtmlElement(canvas) ? canvas.offsetWidth : 0;
    const laidHeight = isHtmlElement(canvas) ? canvas.offsetHeight : 0;
    const across = laidWidth > 0 && box.width > 0 ? laidWidth / box.width : 1;
    const upright = laidHeight > 0 && box.height > 0 ? laidHeight / box.height : 1;
    return {
      x: (event.clientX - box.left) * across,
      y: (event.clientY - box.top) * upright,
      width: laidWidth || box.width,
    };
  }
}
