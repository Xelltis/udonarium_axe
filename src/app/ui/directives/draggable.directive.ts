import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input, output } from '@angular/core';
import { PointerCoordinate } from '@axe/application/input/pointer-device.service';
import { CSSNumber } from '@axe/core/transform/css-number';
import { debounce } from '@axe/core/util/debounce';
import { InputHandler } from '@axe/ui/directives/input-handler';
import { DRAGGED_ATTRIBUTE, shiftOf } from '@axe/ui/tool-spread-marks';

const ORIENTATION_SETTLE_MS = 250;
/** How long the window is left alone before the place it pushed something to is taken as final. */
const RESIZE_SETTLE_MS = 400;

/** Marks an element whose place in the stack was chosen for it, which bringing others forward leaves alone. */
export const Z_LAYER_ATTRIBUTE = 'data-z-layer';

/**
 * Marks an element of a stack lifted to stand at least at this number in it, with whatever is
 * brought forward after it numbered on from there (see `DraggableDirective.lift`).
 */
const Z_FLOOR_ATTRIBUTE = 'data-z-floor';

/**
 * Numbers a stack, given back to front, from one: each element one in front of the one behind it,
 * and no lower than the floor it is lifted to, if any. The one place a stack is numbered, so it
 * carries no gap that would leave any of it standing over what is drawn above the stack once
 * nothing in it is lifted.
 */
function numberStack(stack: readonly HTMLElement[]): void {
  let at = 0;
  for (const element of stack) {
    at = Math.max(at + 1, Number(element.getAttribute(Z_FLOOR_ATTRIBUTE)) || 0);
    element.style.zIndex = `${at}`;
  }
}

/**
 * How far a mouse may travel between pressing and letting go and still have only pressed, in px: a
 * release nearer than this to where the press began still clicks what is under it.
 */
export const DRAG_CLICK_SLACK_PX = 15;

@Directive({ selector: '[appDraggable]' })
export class DraggableDirective {
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly isDisable = input(false, { alias: 'draggable.disable' });
  readonly boundsSelector = input('body', { alias: 'draggable.bounds' });
  readonly handleSelector = input('', { alias: 'draggable.handle' });
  /**
   * What a press must not start a drag on.
   *
   * Besides the controls a press belongs to, and text that can be written in, where a drag
   * selects words, a panel's contents can claim a region of it by wearing `panel-no-drag`: a
   * timeline being scrubbed, a stage a layer is dragged around, a list being reordered.
   * Without it the panel takes the press as well and the two drags pull against each other.
   */
  readonly unhandleSelector = input(
    'input,textarea,button,select,option,span,[contenteditable]:not([contenteditable="false"]),.panel-no-drag',
    { alias: 'draggable.unhandle' }
  );
  readonly stackSelector = input('', { alias: 'draggable.stack' });
  readonly opacity = input(0.7, { alias: 'draggable.opacity' });
  readonly allowOverHalf = input(false, { alias: 'draggable.allowOverHalf' });

  readonly onstart = output<MouseEvent | TouchEvent>({ alias: 'draggable.start' });
  readonly onmove = output<MouseEvent | TouchEvent>({ alias: 'draggable.move' });
  readonly onend = output<MouseEvent | TouchEvent>({ alias: 'draggable.end' });
  /**
   * The window stopped changing shape, and what it pushed about has come to rest.
   *
   * A host that draws a thing from where it was left listens for this to draw it again for the
   * window it now has. Where it was left is kept: only a hand moving it changes that, so a window
   * made narrow for a while gives it back once it is wide again.
   */
  readonly onsettle = output<void>({ alias: 'draggable.settled' });
  /**
   * A drag the host was told of at `draggable.start` was given up without the pointer letting go:
   * another button was pressed in the middle of it, another finger came down, the system took the
   * touch away, a press arrived while the drag was still on because its release was never heard,
   * or the directive was told to cancel. The element stays where the drag had it. A drag is given
   * up before anything of the press that follows it is read.
   *
   * Every `draggable.start` is followed by exactly one of `draggable.end` and this for as long as
   * the directive lives, so a host that sets something up at the start hears when to take it down,
   * and can tell a drop from a drag that was dropped. A touch the system takes away counts as given
   * up. A directive that goes away in the middle of a drag says nothing, its host going with it.
   */
  readonly oncancel = output<void>({ alias: 'draggable.cancelled' });

  private callbackOnResize = () => {
    this.adjustPosition();
    this.settleLater();
  };
  /**
   * Keeps the browser from carrying off what lies under the pointer, an image, a link or words
   * picked out, while the element is being carried: the browser looks for that where the pointer
   * went down once it has moved, where the element carried there may no longer stand, and once it
   * carries anything off the pointer is taken from the drag.
   */
  private callbackOnNativeDrag = (e: DragEvent) => {
    if (this.begun && e.cancelable) e.preventDefault();
  };
  private callbackOnOrientationChange = () =>
    setTimeout(() => {
      this.adjustPosition();
      this.settleLater();
    }, ORIENTATION_SETTLE_MS);
  /** A window being dragged by its edge fires by the dozen, so only the last one counts. */
  private readonly settleLater = debounce(() => this.onsettle.emit(), RESIZE_SETTLE_MS);

  private input: InputHandler | null = null;
  private begun = false;
  private startPosition: PointerCoordinate = { x: 0, y: 0, z: 0 };
  private startPointer: PointerCoordinate = { x: 0, y: 0, z: 0 };
  private prevTrans: PointerCoordinate = { x: 0, y: 0, z: 0 };
  /**
   * The elements of the stack that stood behind the element as it was lifted, back to front, which
   * it goes back in front of (see `standInStack`); null while it is not lifted, or was lifted from
   * nowhere in the stack.
   */
  private liftedOver: readonly HTMLElement[] | null = null;

  constructor() {
    afterNextRender(() => {
      this.initialize();
      this.adjustPosition();
      this.bringForward();
    });
    this.destroyRef.onDestroy(() => {
      this.begun = false;
      this.cancel();
      this.destroy();
      this.leaveStack();
    });
  }

  private initialize() {
    this.input = new InputHandler(this.elementRef.nativeElement);
    this.elementRef.nativeElement.ownerDocument.addEventListener('dragstart', this.callbackOnNativeDrag, true);
    window.addEventListener('resize', this.callbackOnResize, false);
    window.addEventListener('orientationchange', this.callbackOnOrientationChange, false);
    this.input.onStart = (e) => this.onInputStart(e);
    this.input.onMove = (e) => this.onInputMove(e);
    this.input.onEnd = (e) => this.onInputEnd(e);
    this.input.onContextMenu = (e) => this.onContextMenu(e);
  }

  /**
   * Lets go of a drag in progress, if any, without moving the element any further, and tells the
   * host of it where the host was told the drag had begun.
   */
  cancel() {
    if (this.input) this.input.cancel();
    this.giveUp();
  }

  /**
   * Has a drag in progress carry the element on from another place, for an element whose box was
   * changed under the pointer: stood there now, it follows the pointer from there on as it did from
   * where it was taken hold of. Nothing while no drag is on.
   */
  regrab(left: number, top: number): void {
    if (!this.begun) return;
    const element = this.elementRef.nativeElement;
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
    this.startPosition = { x: left - this.prevTrans.x, y: top - this.prevTrans.y, z: 0 };
  }

  /** Ends a drag the host was told of as given up; nothing where no such drag is on. */
  private giveUp(): void {
    if (!this.begun) return;
    this.begun = false;
    this.elementRef.nativeElement.style.opacity = '';
    this.elementRef.nativeElement.style.willChange = '';
    this.elementRef.nativeElement.removeAttribute(DRAGGED_ATTRIBUTE);
    this.oncancel.emit();
  }

  /**
   * Stops listening for presses and for the window changing shape.
   *
   * A pending settle is dropped, so `draggable.settled` is not emitted after this.
   */
  destroy() {
    this.settleLater.cancel();
    this.elementRef.nativeElement.ownerDocument.removeEventListener('dragstart', this.callbackOnNativeDrag, true);
    window.removeEventListener('resize', this.callbackOnResize, false);
    window.removeEventListener('orientationchange', this.callbackOnOrientationChange, false);
    if (this.input) this.input.destroy();
  }

  private onInputStart(e: MouseEvent | TouchEvent) {
    this.giveUp();
    if ((e as MouseEvent).button === 1 || (e as MouseEvent).button === 2) return this.cancel();
    if (this.isDisable()) return this.cancel();
    if (!this.input) return this.cancel();

    this.bringForward();
    this.startPosition = this.calcElementPosition(this.elementRef.nativeElement);

    this.startPointer = this.input.pointer;
    this.prevTrans = { x: 0, y: 0, z: 0 };

    const isScrollable = 'touches' in e ? this.isScrollableElement(e.target as HTMLElement) : false;

    if (!this.grabsAt(e.target as Element) || isScrollable) {
      this.cancel();
      return;
    }
    e.stopPropagation();
    this.begun = true;
    this.onstart.emit(e);
  }

  /**
   * Marks the element as dragged once the hand has moved it, and makes the way the tools over the
   * table drew it out of one another's and the panels' way (see `TableToolSpread`) part of where it stands: it
   * goes on from where it was seen, not from where it was put.
   */
  private takeUpShift(): void {
    const element = this.elementRef.nativeElement;
    if (element.hasAttribute(DRAGGED_ATTRIBUTE)) return;
    element.setAttribute(DRAGGED_ATTRIBUTE, '');
    const shift = shiftOf(element);
    if (shift.x === 0 && shift.y === 0) return;
    element.style.translate = '';
    this.startPosition = {
      ...this.startPosition,
      x: this.startPosition.x + shift.x,
      y: this.startPosition.y + shift.y,
    };
  }

  private onInputMove(e: MouseEvent | TouchEvent) {
    const input = this.input;
    if (!input) return this.cancel();

    const trans = {
      x: input.pointer.x - this.startPointer.x,
      y: input.pointer.y - this.startPointer.y,
      z: input.pointer.z - this.startPointer.z,
    };

    const diff = {
      x: trans.x - this.prevTrans.x,
      y: trans.y - this.prevTrans.y,
      z: trans.z - this.prevTrans.z,
    };

    const correction = this.calcCorrectionPosition(diff);
    trans.x += correction.x;
    trans.y += correction.y;
    trans.z += correction.z;

    if (trans.x ** 2 + trans.y ** 2 + trans.z ** 2 > 0) {
      this.elementRef.nativeElement.style.opacity = this.opacity() + '';
      this.takeUpShift();
    }

    this.elementRef.nativeElement.style.willChange = 'top, left';
    this.elementRef.nativeElement.style.left = trans.x + this.startPosition.x + 'px';
    this.elementRef.nativeElement.style.top = trans.y + this.startPosition.y + 'px';

    this.prevTrans = trans;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    this.onmove.emit(e);
  }

  /**
   * Letting go is what the host waits for: it is where a moved thing writes down where it
   * came to rest. The end is told each time, or a host listening for it would hear nothing until
   * the page went away. A touch the system took away did not let go, and is told as given up.
   */
  private onInputEnd(e: MouseEvent | TouchEvent) {
    if (e.type === 'touchcancel') {
      e.stopPropagation();
      this.giveUp();
      return;
    }
    this.elementRef.nativeElement.style.opacity = '';
    this.elementRef.nativeElement.style.willChange = '';
    this.elementRef.nativeElement.removeAttribute(DRAGGED_ATTRIBUTE);
    if (this.input?.isDragging && e.cancelable) {
      this.preventClickIfNeeded(e);
      e.preventDefault();
    }
    e.stopPropagation();
    this.begun = false;
    this.onend.emit(e);
  }

  private onContextMenu(e: MouseEvent | TouchEvent) {
    e.stopPropagation();
  }

  private preventClickIfNeeded(e: MouseEvent | TouchEvent) {
    if ('touches' in e) return;
    if (!this.input) return;

    const diffX = this.input.pointer.x - this.startPointer.x;
    const diffY = this.input.pointer.y - this.startPointer.y;
    const diffZ = this.input.pointer.z - this.startPointer.z;
    const distance = diffX ** 2 + diffY ** 2 + diffZ ** 2;

    if (DRAG_CLICK_SLACK_PX ** 2 > distance) return;

    const callback = (e: Event) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
    };

    this.elementRef.nativeElement.addEventListener('click', callback, true);
    setTimeout(() => this.elementRef.nativeElement.removeEventListener('click', callback, true));
  }

  private adjustPosition() {
    const current = this.calcElementPosition(this.elementRef.nativeElement);
    const correction = this.calcCorrectionPosition();
    this.elementRef.nativeElement.style.left = correction.x + current.x + 'px';
    this.elementRef.nativeElement.style.top = correction.y + current.y + 'px';
  }

  /**
   * Whether the host is taken hold of at this element of it, which is its bare ground: inside its
   * handle where it names one (`handleSelector`), and in none of the controls and regions it leaves to
   * what they hold (`unhandleSelector`). A press there starts a drag, and a tool docked offers its
   * docking from a right click there (`ToolDockDirective`).
   */
  grabsAt(target: Element): boolean {
    return this.isHandleElement(target) && !this.isUnhandleElement(target);
  }

  private isHandleElement(target: Element): boolean {
    if (this.handleSelector().length === 0) return true;
    return this.isContainsElement(target, this.handleSelector());
  }

  private isUnhandleElement(target: Element): boolean {
    if (this.unhandleSelector().length === 0) return false;
    return this.isContainsElement(target, this.unhandleSelector());
  }

  private isContainsElement(target: Element, selectors: string): boolean {
    const elms = this.elementRef.nativeElement.querySelectorAll<HTMLElement>(selectors);
    for (let i = 0; i < elms.length; i++) {
      if (elms[i].contains(target)) return true;
    }
    return false;
  }

  private isScrollableElement(target: HTMLElement) {
    const boundsElm = this.elementRef.nativeElement.ownerDocument.querySelector(this.boundsSelector());
    let node: HTMLElement | null = target;
    const overflowType = ['scroll', 'auto'];
    const positionType = ['fixed', 'sticky', '-webkit-sticky'];
    while (node && boundsElm !== node && this.elementRef.nativeElement !== node) {
      const css: CSSStyleDeclaration = window.getComputedStyle(node);
      if (overflowType.includes(css.overflowY) && node.offsetHeight < node.scrollHeight) return true;
      if (positionType.includes(css.position)) return false;
      node = node.parentElement as HTMLElement | null;
    }
    return false;
  }

  private calcCorrectionPosition(diff: PointerCoordinate = { x: 0, y: 0, z: 0 }): PointerCoordinate {
    const correction: PointerCoordinate = { x: 0, y: 0, z: 0 };
    const box = this.elementRef.nativeElement.getBoundingClientRect();
    const boundsElm = this.elementRef.nativeElement.ownerDocument.querySelector(this.boundsSelector());
    if (!boundsElm) return correction;
    const bounds = boundsElm.getBoundingClientRect();
    if (this.allowOverHalf()) {
      const boxWidth = box.right - box.left;
      const boxHeight = box.bottom - box.top;
      if (bounds.right + boxWidth / 2 < box.right + diff.x) {
        correction.x += bounds.right + boxWidth / 2 - (box.right + diff.x);
      }
      if (box.left + diff.x < bounds.left - boxWidth / 2) {
        correction.x += bounds.left - boxWidth / 2 - (box.left + diff.x);
      }
      if (bounds.bottom + boxHeight / 2 < box.bottom + diff.y) {
        correction.y += bounds.bottom + boxHeight / 2 - (box.bottom + diff.y);
      }
      if (box.top + diff.y < bounds.top - boxHeight / 2) {
        correction.y += bounds.top - boxHeight / 2 - (box.top + diff.y);
      }
    } else {
      if (bounds.right < box.right + diff.x) {
        correction.x += bounds.right - (box.right + diff.x);
      }
      if (box.left + diff.x < bounds.left) {
        correction.x += bounds.left - (box.left + diff.x);
      }
      if (bounds.bottom < box.bottom + diff.y) {
        correction.y += bounds.bottom - (box.bottom + diff.y);
      }
      if (box.top + diff.y < bounds.top) {
        correction.y += bounds.top - (box.top + diff.y);
      }
    }
    return correction;
  }

  private calcElementPosition(target: HTMLElement): PointerCoordinate {
    const css: CSSStyleDeclaration = window.getComputedStyle(target);
    const parentElm = target.parentElement;
    return {
      x: CSSNumber.relation(css.left, parentElm?.offsetWidth ?? 0, (parentElm?.offsetWidth ?? 0) * 0.5),
      y: CSSNumber.relation(css.top, parentElm?.offsetHeight ?? 0, (parentElm?.offsetHeight ?? 0) * 0.5),
      z: 0,
    };
  }

  /**
   * Brings what was taken hold of to the front of its own stack, as it is also brought by whoever
   * asks for it to be shown, and numbers the stack from one again (see `numberStack`).
   *
   * Anything put on a layer of its own is left out of this on both sides: it was opened above
   * or below the ordinary stack on purpose, so it is neither shuffled down into that stack nor
   * counted as the top of it, which would carry every other panel up over the modal veil. The
   * stack is numbered from one, so that what is put on the layer under it, as a panel docked at a
   * side is, stays under every one of it.
   */
  bringForward(): void {
    const element = this.elementRef.nativeElement;
    if (this.stackSelector().length < 1 || element.hasAttribute(Z_LAYER_ATTRIBUTE)) return;
    numberStack([...this.stackOrder().filter((held) => held !== element), element]);
  }

  /**
   * Lifts the element to the front of its stack, off a layer of its own where it stands on one, to
   * stand at least at `floor` there, as a panel filling the screen stands over what is drawn above
   * the stack; whatever is brought forward after it stands in front of it still, numbered on from
   * it. Where it stood in the stack is kept for `standInStack`: nowhere, for one that stood on a
   * layer of its own or was never numbered in the stack.
   */
  lift(floor: number): void {
    const element = this.elementRef.nativeElement;
    if (!element.hasAttribute(Z_FLOOR_ATTRIBUTE)) {
      const stack = this.stackOrder();
      const stood = element.hasAttribute(Z_LAYER_ATTRIBUTE) || !element.style.zIndex ? -1 : stack.indexOf(element);
      this.liftedOver = stood < 0 ? null : stack.slice(0, stood);
    }
    element.removeAttribute(Z_LAYER_ATTRIBUTE);
    element.setAttribute(Z_FLOOR_ATTRIBUTE, `${floor}`);
    this.bringForward();
  }

  /**
   * Stands the element in its stack again, and numbers the stack from one: off a layer of its own,
   * in front of the rest of it; down from a lift (see `lift`), back to where it stood as it was
   * lifted, in front of those that stood behind it then and still stand behind it, and behind
   * whatever was brought forward over it since. One lifted from nowhere in the stack stays in front
   * of what it was lifted over.
   */
  standInStack(): void {
    const element = this.elementRef.nativeElement;
    if (element.hasAttribute(Z_LAYER_ATTRIBUTE)) {
      element.removeAttribute(Z_LAYER_ATTRIBUTE);
      this.bringForward();
      return;
    }
    const over = this.liftedOver;
    this.liftedOver = null;
    element.removeAttribute(Z_FLOOR_ATTRIBUTE);
    const stack = this.stackOrder();
    const at = stack.indexOf(element);
    if (at < 0 || over === null) {
      numberStack(stack);
      return;
    }
    const behind = stack.slice(0, at);
    const back = behind.reduce((last, held, index) => (over.includes(held) ? index + 1 : last), 0);
    numberStack([...behind.slice(0, back), element, ...behind.slice(back), ...stack.slice(at + 1)]);
  }

  /**
   * Keeps the element on a layer of its own, out of its stack, drawn at `at` there: at the layer
   * itself where that is left out. One lifted comes down from that (see `lift`), and the stack it
   * leaves is numbered from one again, so nothing brought forward over it stays standing as high.
   */
  keepOn(layer: number, at = layer): void {
    const element = this.elementRef.nativeElement;
    this.liftedOver = null;
    element.removeAttribute(Z_FLOOR_ATTRIBUTE);
    element.setAttribute(Z_LAYER_ATTRIBUTE, `${layer}`);
    element.style.zIndex = `${at}`;
    numberStack(this.stackOrder());
  }

  /** Takes the element out of its stack as it goes, and numbers the rest of the stack from one again. */
  private leaveStack(): void {
    const element = this.elementRef.nativeElement;
    this.liftedOver = null;
    numberStack(this.stackOrder().filter((held) => held !== element));
  }

  /**
   * The elements of the stack, back to front, leaving out anything on a layer of its own: by their
   * numbers, one not numbered yet at the back, and those of one number as the page draws them, in
   * the order they stand in it. None where there is no stack.
   */
  private stackOrder(): HTMLElement[] {
    const selector = this.stackSelector();
    if (selector.length < 1) return [];
    return [...this.elementRef.nativeElement.ownerDocument.querySelectorAll<HTMLElement>(selector)]
      .filter((element) => !element.hasAttribute(Z_LAYER_ATTRIBUTE))
      .map((element, index) => ({ element, index, z: parseInt(element.style.zIndex) || 0 }))
      .sort((a, b) => a.z - b.z || a.index - b.index)
      .map(({ element }) => element);
  }
}
