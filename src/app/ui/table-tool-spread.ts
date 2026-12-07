import { effect, inject, Injectable, untracked } from '@angular/core';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { type SpreadBox, spreadTools } from '@axe/domain/ui/tool-spread';
import { DOCKED_TOOL_ATTRIBUTE } from '@axe/ui/directives/tool-dock.directive';
import { DRAGGED_ATTRIBUTE, PUT_BY_HAND_ATTRIBUTE, shiftOf, TABLE_ANCHOR_ATTRIBUTE } from '@axe/ui/tool-spread-marks';

/**
 * Keeps the tools floating over the table from coming over one another, or over the menu button,
 * where panels docked beside the table have drawn them in from where they stood.
 *
 * While anything is docked, each tool that does not stand where a hand put it is drawn moved down
 * past the tools it would come over (see `spreadTools`). It is moved by the CSS `translate` of its
 * element, apart from the `left` and `top` the directives placing it write, so where it was put is
 * not touched, and it goes back up once nothing is docked. A hand taking hold of it moves it from
 * where it is drawn (see `DraggableDirective`). A tool docked at an edge of the screen, one being
 * dragged and one not drawn are left out.
 *
 * The tools are registered by `TableBoundDirective` and `WidgetPlaceDirective`, and are spread again
 * after any of them is placed, grows or shrinks, and as the docked panels change.
 */
@Injectable({ providedIn: 'root' })
export class TableToolSpread {
  private readonly dock = inject(PanelDockService);
  private readonly tools = new Set<HTMLElement>();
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

  /**
   * Spreads the tools again before the next frame is painted: while anything is docked, or while a
   * tool is still drawn moved down, and not otherwise, so that nothing waits on a frame for a table
   * with nothing docked beside it.
   */
  schedule(): void {
    if (this.pending || typeof requestAnimationFrame === 'undefined') return;
    if (!this.moved && !(this.dock.allowed() && this.dock.docked())) return;
    this.pending = requestAnimationFrame(() => {
      this.pending = 0;
      this.spread();
    });
  }

  /** Spreads the tools now: moves each down as far as it has to be, and the rest back to where they stand. */
  spread(): void {
    const spreading = this.dock.allowed() && this.dock.docked();
    const boxes: SpreadBox[] = [];
    const drawn = new Map<number, HTMLElement>();
    for (const element of this.tools) {
      if (!spreading || !this.takesPart(element)) {
        this.drawDown(element, 0);
        continue;
      }
      const id = this.ids.get(element)!;
      const box = element.getBoundingClientRect();
      const top = box.top - shiftOf(element);
      const fixed = element.hasAttribute(PUT_BY_HAND_ATTRIBUTE) || element.hasAttribute(TABLE_ANCHOR_ATTRIBUTE);
      boxes.push({ id, left: box.left, top, width: box.width, height: box.height, fixed });
      drawn.set(id, element);
    }
    this.moved = false;
    if (boxes.length === 0) return;
    const offsets = spreadTools(boxes, this.dock.tableRange());
    for (const [id, element] of drawn) this.drawDown(element, offsets.get(id) ?? 0);
    this.moved = offsets.size > 0;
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

  private drawDown(element: HTMLElement, by: number): void {
    const translate = by === 0 ? '' : `0px ${by}px`;
    if (element.style.translate !== translate) element.style.translate = translate;
  }
}
