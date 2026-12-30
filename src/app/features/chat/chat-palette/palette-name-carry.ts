import { signal } from '@angular/core';
import { DRAG_THRESHOLD_PX } from '@axe/core/input/drag-threshold';
import type { PaletteOut } from '@axe/features/chat/chat-palette/palette-desk';
import type {
  PaletteNamePlace,
  PaletteNameRow,
  PaletteNameRowsService,
} from '@axe/features/chat/chat-palette/palette-name-rows.service';

/** How long a finger is held on a name before it is taken up, in ms: a shorter press turns to it, a move scrolls the row. */
const HOLD_MS = 350;
/** How near an end of the row a name is held for the names out of sight there to come by, in px, and how fast they do. */
const ROLL_EDGE_PX = 12;
const ROLL_STEP_PX = 5;
const ROLL_EVERY_MS = 30;

/** What the names carried belong to. */
export interface PaletteNameCarryHost {
  /** The row carried from. */
  row(): PaletteNameRow;
  /** The element the names are scrolled in. */
  scroller(): HTMLElement | null;
  /** Puts a name let go of in a place of this row, or of another window's. */
  land(out: PaletteOut, place: PaletteNamePlace): void;
  /** Whether a name let go of over no window may have one of its own. */
  mayPart(): boolean;
  /** Gives the palette a window of its own where it is let go of. */
  part(out: PaletteOut, x: number, y: number): void;
  /** Opens the menu of a name a finger was held on without moving. */
  menu(out: PaletteOut, x: number, y: number): void;
}

interface Press {
  readonly out: PaletteOut;
  readonly pointerId: number;
  readonly byFinger: boolean;
  /** Where it was put down, or taken up by a finger held on it. */
  x: number;
  y: number;
  held?: ReturnType<typeof setTimeout>;
}

/** A name on its way, as it is drawn by the pointer. */
export interface CarriedName {
  readonly out: PaletteOut;
  readonly x: number;
  readonly y: number;
  /** Whether it would have a window of its own, let go of here. */
  readonly parts: boolean;
}

/**
 * Lets the name of a palette out be taken hold of: at once by a mouse, and by a finger held on it a moment. Let go of
 * among the names it stands there, over another window of palettes it goes over to that, and over none it has a window
 * of its own. A finger that lets go where it took it up gets the menu of the name instead. Escape gives it up.
 */
export class PaletteNameCarry {
  /** What is carried, or null while nothing is. */
  readonly carried = signal<CarriedName | null>(null);

  private pressed: Press | null = null;
  private moved = false;
  private swallowsClick = false;
  private roll: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly rows: PaletteNameRowsService,
    private readonly host: PaletteNameCarryHost
  ) {}

  /** Whether a finger is down on a name, whose menu is opened by letting go rather than by the browser asking for it. */
  get isUnderFinger(): boolean {
    return this.pressed?.byFinger ?? false;
  }

  press(event: PointerEvent, out: PaletteOut): void {
    this.swallowsClick = false;
    if (event.button !== 0 || this.pressed) return;
    const byFinger = event.pointerType === 'touch';
    const { clientX: x, clientY: y, pointerId } = event;
    this.pressed = { out, pointerId, byFinger, x, y };
    this.moved = false;
    if (byFinger) this.pressed.held = setTimeout(() => this.takeUp(x, y), HOLD_MS);
    // Followed over the whole window: a pointer held by the name instead would have the click of a mere press told of
    // to that and not to the button in it.
    for (const [kind, heard] of this.followed) this.view().addEventListener(kind, heard);
  }

  private move(event: PointerEvent): void {
    const { pressed } = this;
    if (!pressed || event.pointerId !== pressed.pointerId) return;
    const { clientX: x, clientY: y } = event;
    const travelled = Math.abs(x - pressed.x) + Math.abs(y - pressed.y) >= DRAG_THRESHOLD_PX;
    if (!this.carried()) {
      if (!travelled) return;
      // A finger that moves before it is held long enough scrolls the row.
      if (pressed.byFinger) this.rest();
      else this.takeUp(x, y);
      return;
    }
    if (travelled) this.moved = true;
    this.carryTo(x, y);
  }

  private release(event: PointerEvent): void {
    const { pressed } = this;
    if (!pressed || event.pointerId !== pressed.pointerId) return;
    const carried = this.carried();
    const wasMoved = this.moved || !pressed.byFinger;
    this.rest();
    if (!carried) return;
    this.swallowsClick = true;
    const { clientX: x, clientY: y } = event;
    if (!wasMoved) {
      this.host.menu(pressed.out, x, y);
      return;
    }
    const place = this.rows.under(x, y, this.host.row());
    if (place) this.host.land(pressed.out, place);
    else if (this.host.mayPart()) this.host.part(pressed.out, x, y);
  }

  /** Gives up what is pressed or carried, everything staying where it stood. */
  giveUp(): void {
    if (this.carried()) this.swallowsClick = true;
    this.rest();
  }

  /** Keeps the click that follows a name let go of from turning to it. */
  click(event: Event): void {
    if (!this.swallowsClick) return;
    this.swallowsClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  /** Keeps the row from scrolling under a finger that carries a name. */
  touchMove(event: Event): void {
    if (this.carried() && event.cancelable) event.preventDefault();
  }

  private view(): Document {
    return this.host.row().pane.ownerDocument;
  }

  private takeUp(x: number, y: number): void {
    const { pressed } = this;
    if (!pressed) return;
    [pressed.x, pressed.y] = [x, y];
    this.view().addEventListener('keydown', this.onKey, { capture: true });
    this.carryTo(x, y);
    this.roll = setInterval(() => this.rollNames(), ROLL_EVERY_MS);
  }

  private carryTo(x: number, y: number): void {
    const { pressed } = this;
    if (!pressed) return;
    const place = this.rows.under(x, y, this.host.row());
    this.rows.mark(place);
    this.carried.set({ out: pressed.out, x, y, parts: !place && this.host.mayPart() });
  }

  /** Has the names out of sight come by while a name is held at an end of the row. */
  private rollNames(): void {
    const carried = this.carried();
    const names = this.host.scroller();
    if (!carried || !names) return;
    const box = names.getBoundingClientRect();
    const { x, y } = carried;
    const across = names.scrollWidth > names.clientWidth;
    const [at, start, end, inLine] = across
      ? [x, box.left, box.right, y > box.top - ROLL_EDGE_PX && y < box.bottom + ROLL_EDGE_PX]
      : [y, box.top, box.bottom, x > box.left && x < box.right];
    if (!inLine) return;
    const step =
      at < start + ROLL_EDGE_PX && at > start - ROLL_EDGE_PX
        ? -ROLL_STEP_PX
        : at > end - ROLL_EDGE_PX && at < end + ROLL_EDGE_PX
          ? ROLL_STEP_PX
          : 0;
    if (step === 0) return;
    if (across) names.scrollLeft += step;
    else names.scrollTop += step;
    this.carryTo(x, y);
  }

  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    this.giveUp();
  };

  private readonly followed: readonly (readonly [
    'pointermove' | 'pointerup' | 'pointercancel',
    (event: PointerEvent) => void,
  ])[] = [
    ['pointermove', (event) => this.move(event)],
    ['pointerup', (event) => this.release(event)],
    ['pointercancel', () => this.giveUp()],
  ];

  private rest(): void {
    clearTimeout(this.pressed?.held);
    this.pressed = null;
    if (this.roll !== null) clearInterval(this.roll);
    this.roll = null;
    this.rows.mark(null);
    this.carried.set(null);
    const view = this.view();
    view.removeEventListener('keydown', this.onKey, { capture: true });
    for (const [kind, heard] of this.followed) view.removeEventListener(kind, heard);
  }
}
