import { DOCUMENT } from '@angular/common';
import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import {
  clearOfPanels,
  type PanelObstacle,
  type SpreadBox,
  type SpreadPlace,
  spreadTools,
} from '@axe/domain/ui/tool-spread';
import { PANEL_FRAME_ATTRIBUTE } from '@axe/infrastructure/ui/screen-boxes';
import { DOCKED_TOOL_ATTRIBUTE } from '@axe/ui/directives/tool-dock.directive';
import {
  DRAGGED_ATTRIBUTE,
  PUT_BY_HAND_ATTRIBUTE,
  shiftOf,
  SPREAD_LEAST_ATTRIBUTE,
  SPREAD_SCROLL_ATTRIBUTE,
  TABLE_ANCHOR_ATTRIBUTE,
  TOOLBAR_ATTRIBUTE,
} from '@axe/ui/tool-spread-marks';

/** The mark a panel's frame carries while it is docked at an edge of the screen. */
const PANEL_DOCKED_ATTRIBUTE = 'data-panel-docked';

const NO_SHIFT: SpreadPlace = { x: 0, y: 0 };

/** Whether two lists of boxes are the same, box for box. */
function sameBoxes(a: readonly PanelObstacle[], b: readonly PanelObstacle[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (box, at) =>
        box.left === b[at].left && box.top === b[at].top && box.width === b[at].width && box.height === b[at].height
    )
  );
}

/**
 * Keeps the tools floating over the table from coming over the panels floating there, one another,
 * or the menu, wherever they were first put or panels docked beside the table have drawn them in.
 *
 * Each tool that comes over a floating panel is drawn just past it, where that leaves it clear of
 * every panel within the table's part of the screen (see `clearOfPanels`), so that no tool hides a
 * panel's bar and buttons; a toolbar is not, as a panel it comes over is drawn down below it instead
 * (see `toolbars`), and the menu is not, which is never moved. Each tool that does not stand where a
 * hand put it is then drawn down past the tools it would come over, a toolbar first across past the
 * menu, and one whose content scrolls drawn shorter where the room below runs out (see
 * `spreadTools`, `SPREAD_LEAST_ATTRIBUTE`). A tool is moved by the CSS `translate` of its element,
 * apart from the `left` and `top` the directives placing it write, so where it was put is not
 * touched, and it goes back once the panel or the tool moves away. A hand taking hold of it moves it
 * from where it is drawn (see `DraggableDirective`). A tool docked at an edge of the screen, one
 * being dragged and one not drawn are left out, and so is a panel docked, being dragged, taking no
 * room or standing in a window of its own.
 *
 * The tools are registered by `TableBoundDirective`, `WidgetPlaceDirective`, `TableAnchorDirective`
 * and `TableSpreadDirective`, and the panels by their frames (see `watchPanel`). They are spread again
 * after any of them is placed, grows or shrinks, after a panel moves, opens, has flown in or closes,
 * and as the docked panels change. Nothing is spread on a screen without room for it, as a narrow
 * one, where the panels fill it (see `PanelDockService.roomy`), whether or not this browser docks.
 */
@Injectable({ providedIn: 'root' })
export class TableToolSpread {
  private readonly dock = inject(PanelDockService);
  private readonly document = inject(DOCUMENT);
  private readonly tools = new Set<HTMLElement>();
  private readonly panels = new Set<HTMLElement>();
  private readonly drawnToolbars = signal<readonly PanelObstacle[]>([], { equal: sameBoxes });

  /**
   * The boxes of the toolbars floating over the table, as they stand when they are last spread, read
   * as a signal: a panel they come over is drawn down below them.
   */
  readonly toolbars = this.drawnToolbars.asReadonly();
  private readonly ids = new WeakMap<HTMLElement, number>();
  private nextId = 0;
  private pending = 0;
  /** Whether any tool is drawn moved now, to be drawn back once nothing stands in its way. */
  private moved = false;
  private readonly resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.schedule());
  private readonly restyled =
    typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => this.schedule());

  constructor() {
    effect(() => {
      this.dock.columns();
      this.dock.roomy();
      untracked(() => this.schedule());
    });
  }

  /** Takes a tool in to be spread with the others; returns what lets it go again. */
  register(element: HTMLElement): () => void {
    this.tools.add(element);
    this.ids.set(element, this.nextId++);
    this.resized?.observe(element);
    this.restyled?.observe(element, {
      attributes: true,
      attributeFilter: ['style', PUT_BY_HAND_ATTRIBUTE, DRAGGED_ATTRIBUTE, DOCKED_TOOL_ATTRIBUTE],
    });
    this.schedule();
    return () => {
      this.tools.delete(element);
      this.resized?.unobserve(element);
      element.style.translate = '';
      this.schedule();
    };
  }

  /**
   * Takes a panel's frame in, for the tools to be drawn out of its way; returns what lets it go again.
   * The frame is read again as it ends a motion of its own, as it flies in from smaller than it
   * stands, which changes the box it is drawn in with neither its size nor its style.
   */
  watchPanel(element: HTMLElement): () => void {
    this.panels.add(element);
    this.resized?.observe(element);
    this.restyled?.observe(element, {
      attributes: true,
      attributeFilter: ['style', DRAGGED_ATTRIBUTE, PANEL_FRAME_ATTRIBUTE, PANEL_DOCKED_ATTRIBUTE],
    });
    const settled = (event: Event) => {
      if (event.target === element) this.schedule();
    };
    element.addEventListener('animationend', settled);
    this.schedule();
    return () => {
      this.panels.delete(element);
      this.resized?.unobserve(element);
      element.removeEventListener('animationend', settled);
      this.schedule();
    };
  }

  /**
   * Spreads the tools again before the next frame is painted: on a screen with room for it, while
   * anything is docked, a panel stands or more than one tool does, or while a tool is still drawn
   * moved, and not otherwise, so that nothing waits on a frame for a table with one tool or none
   * over it and nothing beside it.
   */
  schedule(): void {
    if (this.pending || typeof requestAnimationFrame === 'undefined') return;
    const crowded = this.dock.docked() || this.panels.size > 0 || this.tools.size > 1;
    if (!this.moved && !(this.dock.roomy() && crowded)) return;
    this.pending = requestAnimationFrame(() => {
      this.pending = 0;
      this.spread();
    });
  }

  /**
   * Spreads the tools now: draws each out of the panels' way and past the others as far as it has to
   * be, and the rest back to where they stand.
   */
  spread(): void {
    const roomy = this.dock.roomy();
    const boxes: SpreadBox[] = [];
    const bars = new Set<number>();
    const unmoved = new Set<number>();
    const drawn = new Map<number, HTMLElement>();
    for (const element of this.tools) {
      if (!roomy || !this.takesPart(element)) {
        this.drawAt(element, NO_SHIFT);
        continue;
      }
      const id = this.ids.get(element)!;
      const box = element.getBoundingClientRect();
      const shift = shiftOf(element);
      const menu = element.hasAttribute(TABLE_ANCHOR_ATTRIBUTE);
      const bar = element.hasAttribute(TOOLBAR_ATTRIBUTE);
      const least = Number.parseFloat(element.getAttribute(SPREAD_LEAST_ATTRIBUTE) ?? '');
      boxes.push({
        id,
        left: box.left - shift.x,
        top: box.top - shift.y,
        width: box.width,
        height: box.height + scrolledOut(element),
        fixed: element.hasAttribute(PUT_BY_HAND_ATTRIBUTE) || menu,
        menu,
        bar,
        ...(Number.isFinite(least) ? { least } : {}),
      });
      if (bar || menu) unmoved.add(id);
      if (bar) bars.add(id);
      drawn.set(id, element);
    }
    this.moved = false;
    if (boxes.length === 0) {
      this.drawnToolbars.set([]);
      return;
    }
    const range = this.dock.tableRange();
    const panels = this.panelBoxes();
    const clear = clearOfPanels(boxes, panels, range, unmoved);
    const cleared = boxes.map((box) => {
      const shift = clear.get(box.id) ?? NO_SHIFT;
      return { ...box, left: box.left + shift.x, top: box.top + shift.y };
    });
    const obstacles = panels.map((panel, at) => ({ ...panel, id: -1 - at, fixed: true, panel: true }));
    const spread = spreadTools([...cleared, ...obstacles], range);
    const placeOf = (id: number): SpreadPlace => {
      const shift = clear.get(id) ?? NO_SHIFT;
      const place = spread.get(id);
      return { x: shift.x + (place?.x ?? 0), y: shift.y + (place?.y ?? 0), height: place?.height };
    };
    for (const [id, element] of drawn) this.drawAt(element, placeOf(id));
    this.drawnToolbars.set(
      boxes
        .filter((box) => bars.has(box.id))
        .map((box) => ({ ...box, left: box.left + placeOf(box.id).x, top: box.top + placeOf(box.id).y }))
    );
    this.moved = clear.size > 0 || spread.size > 0;
  }

  /** The boxes of the panels floating over the table that take room there, as drawn now. */
  private panelBoxes(): PanelObstacle[] {
    const boxes: PanelObstacle[] = [];
    for (const element of this.panels) {
      if (
        !element.isConnected ||
        element.ownerDocument !== this.document ||
        !element.hasAttribute(PANEL_FRAME_ATTRIBUTE) ||
        element.hasAttribute(PANEL_DOCKED_ATTRIBUTE) ||
        element.hasAttribute(DRAGGED_ATTRIBUTE)
      ) {
        continue;
      }
      const { left, top, width, height } = element.getBoundingClientRect();
      if (width >= 1 && height >= 1) boxes.push({ left, top, width, height });
    }
    return boxes;
  }

  private takesPart(element: HTMLElement): boolean {
    return (
      element.isConnected &&
      !element.hasAttribute(DOCKED_TOOL_ATTRIBUTE) &&
      !element.hasAttribute(DRAGGED_ATTRIBUTE) &&
      element.offsetWidth > 0 &&
      element.offsetHeight > 0
    );
  }

  /**
   * Draws a tool moved by a shift, in whole pixels, and as high as it is to be drawn where it is drawn
   * shorter, each only where it is not drawn so already. The shift is read back from the style the
   * next time the tools are spread (see `shiftOf`), and the browser writes it out shortened, to six
   * figures and without a move down of nothing: a fraction would come back as another number and a
   * string as another string, and the tool would be drawn again every frame, a hair off from where
   * it was read to stand.
   */
  private drawAt(element: HTMLElement, place: SpreadPlace): void {
    const x = Math.round(place.x);
    const y = Math.round(place.y);
    const drawn = shiftOf(element);
    if (drawn.x !== x || drawn.y !== y) element.style.translate = x === 0 && y === 0 ? '' : `${x}px ${y}px`;
    const most = place.height === undefined ? '' : `${Math.floor(place.height)}px`;
    if (element.style.maxHeight !== most) element.style.maxHeight = most;
  }
}

/**
 * How much higher a tool whose content scrolls would stand than it is drawn: what its part marked to
 * scroll (see `SPREAD_SCROLL_ATTRIBUTE`) holds past what it shows, and nothing for any other tool.
 */
function scrolledOut(element: HTMLElement): number {
  const scroller = element.querySelector<HTMLElement>(`[${SPREAD_SCROLL_ATTRIBUTE}]`);
  return scroller ? Math.max(0, scroller.scrollHeight - scroller.clientHeight) : 0;
}
