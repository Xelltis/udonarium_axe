import { DOCUMENT } from '@angular/common';
import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import {
  clearOfPanels,
  type PanelObstacle,
  type SpreadBox,
  type SpreadShift,
  spreadTools,
} from '@axe/domain/ui/tool-spread';
import { PANEL_FRAME_ATTRIBUTE } from '@axe/infrastructure/ui/screen-boxes';
import { DOCKED_TOOL_ATTRIBUTE } from '@axe/ui/directives/tool-dock.directive';
import {
  DRAGGED_ATTRIBUTE,
  PUT_BY_HAND_ATTRIBUTE,
  shiftOf,
  TABLE_ANCHOR_ATTRIBUTE,
  TOOLBAR_ATTRIBUTE,
} from '@axe/ui/tool-spread-marks';

/** The mark a panel's frame carries while it is docked at an edge of the screen. */
const PANEL_DOCKED_ATTRIBUTE = 'data-panel-docked';

const NO_SHIFT: SpreadShift = { x: 0, y: 0 };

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
 * or the menu button, where panels docked beside the table have drawn them in from where they stood.
 *
 * Each tool that comes over a floating panel is drawn just past it, where that leaves it clear of
 * every panel within the table's part of the screen (see `clearOfPanels`), so that no tool hides a
 * panel's bar and buttons; a toolbar is not, as a panel it comes over is drawn down below it instead
 * (see `toolbars`). While anything is docked, each tool that does not stand where a hand put it is
 * also drawn moved down past the tools it would come over (see `spreadTools`). A tool is moved by
 * the CSS `translate` of its element, apart from the `left` and `top` the directives placing it
 * write, so where it was put is not touched, and it goes back once the panel moves away or nothing
 * is docked. A hand taking hold of it moves it from where it is drawn (see `DraggableDirective`). A
 * tool docked at an edge of the screen, one being dragged and one not drawn are left out, and so is
 * a panel docked, being dragged, taking no room or standing in a window of its own.
 *
 * The tools are registered by `TableBoundDirective` and `WidgetPlaceDirective`, and the panels by
 * their frames (see `watchPanel`). They are spread again after any of them is placed, grows or
 * shrinks, after a panel moves, opens or closes, and as the docked panels change. Nothing is spread
 * on a screen nothing may be docked on, as a narrow one, where the panels fill it.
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
  /** Whether any tool is drawn moved down now, to be drawn back once nothing is docked. */
  private moved = false;
  private readonly resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.schedule());
  private readonly restyled =
    typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => this.schedule());

  constructor() {
    effect(() => {
      this.dock.columns();
      this.dock.allowed();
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

  /** Takes a panel's frame in, for the tools to be drawn out of its way; returns what lets it go again. */
  watchPanel(element: HTMLElement): () => void {
    this.panels.add(element);
    this.resized?.observe(element);
    this.restyled?.observe(element, {
      attributes: true,
      attributeFilter: ['style', DRAGGED_ATTRIBUTE, PANEL_FRAME_ATTRIBUTE, PANEL_DOCKED_ATTRIBUTE],
    });
    this.schedule();
    return () => {
      this.panels.delete(element);
      this.resized?.unobserve(element);
      this.schedule();
    };
  }

  /**
   * Spreads the tools again before the next frame is painted: on a screen something may be docked
   * on, while anything is docked or a panel stands, or while a tool is still drawn moved, and not
   * otherwise, so that nothing waits on a frame for a table with nothing beside it or over it.
   */
  schedule(): void {
    if (this.pending || typeof requestAnimationFrame === 'undefined') return;
    if (!this.moved && !(this.dock.allowed() && (this.dock.docked() || this.panels.size > 0))) return;
    this.pending = requestAnimationFrame(() => {
      this.pending = 0;
      this.spread();
    });
  }

  /**
   * Spreads the tools now: draws each out of the panels' way and down past the others as far as it
   * has to be, and the rest back to where they stand.
   */
  spread(): void {
    const allowed = this.dock.allowed();
    const boxes: SpreadBox[] = [];
    const bars = new Set<number>();
    const drawn = new Map<number, HTMLElement>();
    for (const element of this.tools) {
      if (!allowed || !this.takesPart(element)) {
        this.drawAt(element, NO_SHIFT);
        continue;
      }
      const id = this.ids.get(element)!;
      const box = element.getBoundingClientRect();
      const shift = shiftOf(element);
      const fixed = element.hasAttribute(PUT_BY_HAND_ATTRIBUTE) || element.hasAttribute(TABLE_ANCHOR_ATTRIBUTE);
      boxes.push({ id, left: box.left - shift.x, top: box.top - shift.y, width: box.width, height: box.height, fixed });
      if (element.hasAttribute(TOOLBAR_ATTRIBUTE)) bars.add(id);
      drawn.set(id, element);
    }
    this.moved = false;
    this.drawnToolbars.set(boxes.filter((box) => bars.has(box.id)));
    if (boxes.length === 0) return;
    const range = this.dock.tableRange();
    const panels = this.panelBoxes();
    const clear = clearOfPanels(boxes, panels, range, bars);
    const cleared = boxes.map((box) => {
      const shift = clear.get(box.id) ?? NO_SHIFT;
      return { ...box, left: box.left + shift.x, top: box.top + shift.y };
    });
    const obstacles = panels.map((panel, at) => ({ ...panel, id: -1 - at, fixed: true }));
    const down = this.dock.docked() ? spreadTools([...cleared, ...obstacles], range) : new Map<number, number>();
    for (const [id, element] of drawn) {
      const shift = clear.get(id) ?? NO_SHIFT;
      this.drawAt(element, { x: shift.x, y: shift.y + (down.get(id) ?? 0) });
    }
    this.moved = clear.size > 0 || down.size > 0;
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
   * Draws a tool moved by a shift, in whole pixels, and only where it is not drawn so already. The
   * shift is read back from the style the next time the tools are spread (see `shiftOf`), and the
   * browser writes it out shortened, to six figures and without a move down of nothing: a fraction
   * would come back as another number and a string as another string, and the tool would be drawn
   * again every frame, a hair off from where it was read to stand.
   */
  private drawAt(element: HTMLElement, shift: SpreadShift): void {
    const x = Math.round(shift.x);
    const y = Math.round(shift.y);
    const drawn = shiftOf(element);
    if (drawn.x === x && drawn.y === y) return;
    element.style.translate = x === 0 && y === 0 ? '' : `${x}px ${y}px`;
  }
}
