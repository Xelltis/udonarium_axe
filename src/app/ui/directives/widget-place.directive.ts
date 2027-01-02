import { afterNextRender, DestroyRef, Directive, effect, ElementRef, inject, Injector, input } from '@angular/core';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { WidgetLayoutService, WidgetSpot } from '@axe/application/ui/widget-layout.service';
import { keepOffDockedColumns, placeWidget, rememberWidget, writtenSpot } from '@axe/application/ui/widget-place';
import { observeSize } from '@axe/core/util/observe-size';
import type { TableRange } from '@axe/domain/ui/panel-dock';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';

/** Where a widget stands until it is dragged, worked out for its element in the table's part of the screen. */
export type WidgetFallback = (element: HTMLElement, range: TableRange) => WidgetSpot;

/** How far a widget keeps from the edge of the table's part of the screen where nothing has placed it, in pixels. */
const WIDGET_EDGE_GAP_PX = 8;

/**
 * Where a widget stands until it is dragged, for one that starts at the right of the table: its
 * right edge a gap in from the table's, its top so far down from the table's.
 */
export function topRightFallback(top: number): WidgetFallback {
  return (element, range) => ({
    left: Math.max(range.left + WIDGET_EDGE_GAP_PX, range.right - element.offsetWidth - WIDGET_EDGE_GAP_PX),
    top: range.top + top,
  });
}

/** The same for one that starts so far in from the top left corner of the table. */
export function topLeftFallback(left: number, top: number): WidgetFallback {
  return (_element, range) => ({ left: range.left + left, top: range.top + top });
}

/** The same for one that starts in the middle across the table, its top so far down from the table's. */
export function topMiddleFallback(top: number): WidgetFallback {
  return (element, range) => ({ left: middleAcross(element, range), top: range.top + top });
}

/** The same for one that starts in the middle across the table, its foot so far up from the bottom. */
export function bottomMiddleFallback(gap: number): WidgetFallback {
  return (element, range) => ({
    left: middleAcross(element, range),
    top: Math.max(range.top + WIDGET_EDGE_GAP_PX, range.bottom - element.offsetHeight - gap),
  });
}

/** What a widget that starts at the bottom right of the table has beside it, and where it goes where they leave no room. */
export interface BottomRightRoom {
  /** How far up from the bottom its foot stands. */
  readonly gap: number;
  /** How far down from the top of the table what stands down its right reaches. */
  readonly below: number;
  /** Where it stands instead on a table too low for it under that: so far in from the right, and down from the top. */
  readonly otherwise: { readonly right: number; readonly top: number };
}

/** The same for one that starts at the bottom right of the table, under what stands down the right where there is room. */
export function bottomRightFallback({ gap, below, otherwise }: BottomRightRoom): WidgetFallback {
  return (element, range) => {
    const foot = range.bottom - element.offsetHeight - gap;
    const fits = foot >= range.top + below;
    const right = fits ? WIDGET_EDGE_GAP_PX : otherwise.right;
    return {
      left: Math.max(range.left + WIDGET_EDGE_GAP_PX, range.right - element.offsetWidth - right),
      top: fits ? foot : range.top + otherwise.top,
    };
  };
}

function middleAcross(element: HTMLElement, range: TableRange): number {
  return Math.max(range.left + WIDGET_EDGE_GAP_PX, range.left + (range.width - element.offsetWidth) / 2);
}

/**
 * Puts a widget where it was last left, or where its fallback says, and writes down where a hand
 * moves it to.
 *
 * It is drawn in the table's part of the screen: with panels docked at its edges it is drawn in
 * from them, and stops at their edge as it is dragged, and a window too small for where it was left
 * draws it in from the window's edge. Only the drawing is moved for them; where it was left is
 * written down only once a hand moves it, so it goes back there when they are gone or the window is
 * wide again. A widget left nowhere follows its fallback as the window changes.
 *
 * Where it stands is worked out from its own width as well, which is not settled as it is first drawn: its
 * marks are as wide as their names until their font has come, and the size of the words, the language and
 * what it shows change it later. It is put where it belongs again each time.
 *
 * A widget docked at an edge of the screen (see `ToolDockDirective`), or being carried to be, is
 * drawn where docking says, and left alone here; where it was left before is kept, for it to come
 * back to.
 *
 * A widget is kept no wider than the table while it is placed here; one whose place is left to its host, as the hotbar
 * across a phone, is as wide as the host draws it.
 */
@Directive({
  selector: '[appWidgetPlace]',
  host: { '[attr.data-table-fit]': "enabled() ? '' : null" },
})
export class WidgetPlaceDirective {
  private readonly layout = inject(WidgetLayoutService);
  private readonly dock = inject(PanelDockService);
  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly draggable = inject(DraggableDirective, { self: true, optional: true });
  private readonly toolDock = inject(ToolDockDirective, { self: true, optional: true });

  readonly name = input.required<string>({ alias: 'appWidgetPlace' });
  readonly fallback = input.required<WidgetFallback>({ alias: 'widgetFallback' });
  readonly enabled = input(true, { alias: 'widgetPlaceEnabled' });

  private heldAt: WidgetSpot | null = null;
  /** Whether a hand has hold of the widget, which then stands where the hand says. */
  private held = false;

  constructor() {
    effect((onCleanup) => {
      if (!this.enabled() || this.toolDock?.placesItself()) return;
      const name = this.name();
      this.dock.columns();
      const pending = afterNextRender(() => this.place(name), { injector: this.injector });
      onCleanup(() => pending.destroy());
    });
    let width: number | null = null;
    const unwatch = observeSize(this.element, (size) => {
      const changed = width !== null && width !== size.width;
      width = size.width;
      if (changed && !this.held) this.settle();
    });
    inject(DestroyRef).onDestroy(unwatch);
    this.draggable?.onstart.subscribe(() => (this.held = true));
    this.draggable?.onend.subscribe(() => (this.held = false));
    this.draggable?.oncancel.subscribe(() => (this.held = false));
    this.draggable?.onstart.subscribe(() => (this.heldAt = writtenSpot(this.element)));
    this.draggable?.onmove.subscribe(() => {
      if (!this.toolDock?.docking()) keepOffDockedColumns(this.element, this.dock);
    });
    this.draggable?.onend.subscribe(() => this.rememberDrop());
    this.draggable?.oncancel.subscribe(() => this.rememberDrop());
    this.draggable?.onsettle.subscribe(() => this.settle());
  }

  /**
   * Writes where the widget now sits into the saved layout, so it opens there next time.
   *
   * For a host putting the widget somewhere on the reader's word, as the hotbar's way back to where
   * it first stood does. Does nothing while placing is turned off, nor while panels are docked,
   * which may have moved it in from where it was left, nor while the widget itself is docked, which
   * is drawn where docking says.
   */
  remember(): void {
    if (!this.enabled() || this.dock.docked() || this.toolDock?.docking()) return;
    rememberWidget(this.layout, this.name(), this.element);
  }

  /** Puts the widget where it belongs again, for a host whose widget has grown or shrunk. */
  settle(): void {
    if (this.enabled() && !this.toolDock?.placesItself()) this.place(this.name());
  }

  private place(name: string): void {
    placeWidget(this.layout, name, this.element, () => this.fallback()(this.element, this.dock.tableRange()));
  }

  /**
   * Writes down where a drag let go of or gave up left the widget. A press that moved it nowhere
   * writes nothing: one never moved goes on following its fallback, and beside docked panels where
   * it is drawn may not be where it was left. Nothing is written of a widget docked, or docked by
   * the drop.
   */
  private rememberDrop(): void {
    const held = this.heldAt;
    this.heldAt = null;
    if (!this.enabled() || this.toolDock?.standsDocked()) return;
    const now = writtenSpot(this.element);
    if (held && now && held.left === now.left && held.top === now.top) return;
    rememberWidget(this.layout, this.name(), this.element);
  }
}
