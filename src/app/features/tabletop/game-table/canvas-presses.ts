import { isElementNode, isPointerEvent } from '@axe/core/util/dom-node';
import { HUD_CONTROLS } from '@axe/ui/tabletop/hud-controls';

/** The screen of pieces laid over the canvas. */
const HUD = '[data-testid="table-hud"]';

/**
 * The box of a sheet laid on the floor under everything on it, as a picture laid on the floor, which
 * reaches under what is drawn over it: a press on it that picking says lands on something drawn with
 * no element of its own, as a block drawn together with others, is the table's, as it is where the box
 * is not.
 */
const SHEET_BOX = '[data-hud-sheet]';

/**
 * The presses a block drawn on the canvas is handed, as the page would have handed them to it: a
 * click among them, as a door is opened and a switch pressed by one, and the pointer going down
 * before it, which tells a click from the end of a turn of the table.
 */
const HANDED_ON = ['pointerdown', 'mousedown', 'touchstart', 'click', 'contextmenu', 'dblclick'] as const;

/**
 * How the table hands presses on to a thing it draws on the canvas: to the element the thing listens
 * for presses on, or, for a thing with none of its own, by opening its menu on a right click and taking
 * a click where it takes one, as a thing drawn faint does.
 */
export interface CanvasPressEntry {
  readonly element: HTMLElement | null;
  readonly openMenu?: () => void;
  readonly press?: (event: MouseEvent) => void;
}

/**
 * How far a click may land from where the pointer went down and still be taken as a click on a thing
 * with no element of its own, rather than as the end of turning the table, in pixels.
 */
const PRESS_SLOP_PX = 6;

/** What handing presses on needs of the table. */
export interface CanvasPressRoutes {
  /** The identifier of what a point of the page lands on first, or null. */
  pickAt(pageX: number, pageY: number): string | null;
  /** What the table knows of a thing: the element it listens for presses on, or how to open its menu. */
  entryOf(identifier: string): CanvasPressEntry | undefined;
  /**
   * Whether a press is aimed at the element it is sent to rather than at a point, as one a script
   * sends is: where not given, any press not made by the user.
   */
  aimedAtTarget?(event: Event): boolean;
}

/**
 * Hands a press on a block drawn on the canvas to that block, until the function answered is called.
 *
 * A block drawn on the canvas still has its element, hidden, which is where its drag, its menu and
 * the rest listen. A press there lands on the table itself, so it is caught on the way down,
 * picked against what the canvas draws, and handed to the block it lands on as the same press. A
 * block drawn together with others has no element and is handed only its right click, as its menu;
 * a thing drawn faint, which has none either, is handed its right click and a click let go of where
 * the pointer went down, and nothing else, so it is never taken hold of. A press on something the
 * page still draws itself, a piece or a white board, is its own.
 *
 * A press the block cancels is cancelled on its way down too, so the presses are listened for as
 * ones that may be.
 *
 * A piece laid over the canvas is a box on the screen round where it is drawn, and its box and the
 * boxes of its parts take in more than the piece: a press on one is picked too, and handed to what
 * it lands on, or to the table where it lands on nothing. A press on a label of the piece that lands
 * on something else drawn, as a name hanging over the piece behind, is handed to that; one that lands
 * on nothing is the piece's own, as is one a script sends to it, which is aimed at it rather than at a
 * point. A press on a control on the screen is the control's own, whether or not it hangs on a piece,
 * as the faint mark of a thing put out of sight is. A press on the box of a sheet laid on the floor
 * that lands on a block drawn with others is handed to the table too (see {@link SHEET_BOX}).
 */
export function handCanvasPressesOn(root: HTMLElement, routes: CanvasPressRoutes): () => void {
  const handed = new WeakSet<Event>();
  let pressedAt: { x: number; y: number } | null = null;
  const handOn = (event: Event) => {
    if (handed.has(event)) return;
    if (event.type === 'pointerdown') pressedAt = pointOf(event as MouseEvent);
    const target = isElementNode(event.target) ? event.target : null;
    const aimed = routes.aimedAtTarget ? routes.aimedAtTarget(event) : !event.isTrusted;
    const onScreen = !aimed && target?.closest(HUD) ? target : null;
    const boxed = onScreen?.matches('[data-part], [data-hud-box]') ? onScreen : null;
    const label = !boxed && onScreen && !onScreen.closest(HUD_CONTROLS) ? onScreen : null;
    if (!boxed && !label && (onScreen || target?.closest('[data-object-id], white-board'))) return;
    const point = samePress(pointOf(event as MouseEvent | TouchEvent), event.type, pressedAt);
    if (!point) return;
    const picked = routes.pickAt(point.x, point.y);
    const own = (boxed ?? label)?.closest('[data-object-id]')?.getAttribute('data-object-id');
    if ((boxed || label) && picked === own) return;
    if (label && !picked) return;
    const entry = picked ? routes.entryOf(picked) : undefined;
    if (!entry) {
      if (boxed) handTo(event, root);
      return;
    }
    if (!entry.element) {
      if (event.type === 'click' && entry.press) {
        if (pressedAt && Math.hypot(point.x - pressedAt.x, point.y - pressedAt.y) > PRESS_SLOP_PX) return;
        event.stopPropagation();
        event.preventDefault();
        entry.press(event as MouseEvent);
        return;
      }
      if (event.type !== 'contextmenu' || !entry.openMenu) {
        if (boxed?.closest(SHEET_BOX)) handTo(event, root);
        return;
      }
      event.stopPropagation();
      event.preventDefault();
      entry.openMenu();
      return;
    }
    handTo(event, entry.element);
  };
  const handTo = (event: Event, element: Element) => {
    event.stopPropagation();
    const copy = copyOf(event as MouseEvent | TouchEvent);
    handed.add(copy);
    if (!element.dispatchEvent(copy)) event.preventDefault();
  };
  for (const type of HANDED_ON) root.addEventListener(type, handOn, { capture: true, passive: false });
  return () => {
    for (const type of HANDED_ON) root.removeEventListener(type, handOn, { capture: true });
  };
}

/** The presses the browser sends after the pointer goes down, placed at whole pixels. */
const FOLLOWS_POINTER_DOWN: readonly string[] = ['mousedown', 'contextmenu', 'click', 'dblclick'];

/**
 * The point a press is picked at: the point the pointer went down at, for the mouse press, the right
 * click, the click and the double click the browser sends after it, which it rounds to whole pixels,
 * so that all of them are handed to the same thing even at the edge of a piece. One with no press
 * before it, as the menu key sends a right click and a key a click, or one made after the pointer
 * moved on, as a click let go of elsewhere, is picked where it is.
 */
function samePress(
  point: { x: number; y: number } | null,
  type: string,
  pointerDown: { x: number; y: number } | null
): { x: number; y: number } | null {
  if (!point || !FOLLOWS_POINTER_DOWN.includes(type) || !pointerDown) return point;
  return Math.abs(point.x - pointerDown.x) < 1 && Math.abs(point.y - pointerDown.y) < 1 ? pointerDown : point;
}

function pointOf(event: MouseEvent | TouchEvent): { x: number; y: number } | null {
  if ('touches' in event) {
    const touch = event.changedTouches[0] ?? event.touches[0];
    return touch ? { x: touch.pageX, y: touch.pageY } : null;
  }
  return { x: event.pageX, y: event.pageY };
}

/** The same press, to be dispatched afresh on another element. */
function copyOf(event: MouseEvent | TouchEvent): Event {
  if ('touches' in event && typeof TouchEvent === 'function') {
    return new TouchEvent(event.type, {
      bubbles: true,
      cancelable: true,
      touches: [...event.touches],
      targetTouches: [...event.targetTouches],
      changedTouches: [...event.changedTouches],
      altKey: event.altKey,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      shiftKey: event.shiftKey,
    });
  }
  const mouse = event as MouseEvent;
  const init: MouseEventInit = {
    bubbles: true,
    cancelable: true,
    clientX: mouse.clientX,
    clientY: mouse.clientY,
    screenX: mouse.screenX,
    screenY: mouse.screenY,
    button: mouse.button,
    buttons: mouse.buttons,
    detail: mouse.detail,
    altKey: mouse.altKey,
    ctrlKey: mouse.ctrlKey,
    metaKey: mouse.metaKey,
    shiftKey: mouse.shiftKey,
  };
  if (isPointerEvent(event)) {
    return new PointerEvent(event.type, {
      ...init,
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      isPrimary: event.isPrimary,
    });
  }
  return new MouseEvent(mouse.type, init);
}
