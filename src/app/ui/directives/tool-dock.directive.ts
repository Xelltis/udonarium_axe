import {
  afterNextRender,
  computed,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { type ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import type { PanelBox, PanelSize } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import type { DockTool } from '@axe/application/ui/panel-dock-driver';
import { PanelDragService } from '@axe/application/ui/panel-drag.service';
import { pointerOf } from '@axe/application/ui/panel-drag-helpers';
import { isElementNode, viewSizeOf } from '@axe/core/util/dom-node';
import { type DockSide, isDockBand, type PanelDocking } from '@axe/domain/ui/panel-dock';
import { viewportShift } from '@axe/ui/components/ui-panel/panel-geometry';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { buildDockContextMenu } from '@axe/ui/dock-context-menu';

/**
 * Hands what a tool's own menu offers of its docking to `open` (see `ToolDockDirective.withMenuEntries`),
 * or nothing for a tool that cannot be docked.
 */
export function withDockEntries(
  tool: ToolDockDirective | undefined,
  open: (entries: ContextMenuAction[]) => void
): void {
  if (tool) tool.withMenuEntries(open);
  else open([]);
}

/** The attribute a docked tool carries, naming the side it is docked at, for its own look to read. */
export const DOCKED_TOOL_ATTRIBUTE = 'data-docked-tool';

/**
 * Lets a tool dragged about over the table, such as a toolbar, a clock or the menu's button, be
 * docked at an edge of the screen as a panel is: carried by where it is taken hold of to the edge, it
 * stands there in a column or a band of its own, or beside a panel, and the table shrinks by it.
 *
 * A docked tool is drawn as wide as its column, and as high as it is laid out across it; a column
 * of tools alone is as wide as the widest of them is of itself (see `toolWidth`). In a band it
 * stands beside what else is docked there at its own width, no wider than the band, so that a band
 * of tools alone is as high as the highest. It is drawn on the island of its edge without a card of
 * its own (see the page's dock style sheet). It stands behind the panels that float, as docked panels do, coming in front of them
 * while it holds the focus, so what it opens is seen. It is pulled off by being dragged away far
 * enough, back at the size it floated at, and put back where it floated by the entry its right
 * click offers. A tool that goes, as one hidden does, leaves its edge, and is docked there again
 * as it comes, as the docking this browser remembers says.
 *
 * Where it floats it is left to its host, and to `appWidgetPlace` or `appTableBound`, which ask
 * `placesItself` to leave it alone while it is docked or being carried.
 */
@Directive({ selector: '[appToolDock]' })
export class ToolDockDirective implements DockTool {
  private readonly dock = inject(PanelDockService);
  private readonly panelDrag = inject(PanelDragService);
  private readonly contextMenu = inject(ContextMenuService);
  private readonly pointers = inject(PointerDeviceService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly draggable = inject(DraggableDirective, { self: true });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly element = this.host.nativeElement;

  /** What the tool is called in an arrangement of the windows that keeps where it is docked. */
  readonly name = input.required<string>({ alias: 'appToolDock' });
  /** Whether the tool may be docked now; one turned off while docked comes off its edge. */
  readonly enabled = input(true, { alias: 'toolDock.enabled' });
  /**
   * Whether the tool opens a menu of its own on a right click anywhere on it, which then offers
   * `menuEntries` itself; the tool's own is left alone otherwise, and its bare ground offers them.
   */
  readonly ownMenu = input(false, { alias: 'toolDock.ownMenu' });

  readonly docking = signal<PanelDocking | null>(null);
  readonly isFullScreen = signal(false);
  readonly isMinimized = signal(false);
  readonly rotationDegrees = signal(0);
  /** The side the tool is docked at, read as a signal; null while it floats. */
  readonly side = computed<DockSide | null>(() => this.docking()?.spot.side ?? null);

  private readonly laidOut = signal(0);
  private readonly laidOutWidth = signal(0);
  /** How wide the box the tool is docked at is, as last drawn; null while it floats. */
  private readonly drawnWidth = signal<number | null>(null);
  /**
   * Whether the tool is made as wide as its box: in a column. In a band it stands at the width it is
   * laid out at, beside what else is docked there, and no wider than the band.
   */
  private readonly fillsWidth = computed(() => {
    const side = this.side();
    return side !== null && !isDockBand(side);
  });
  private readonly carrying = signal(false);
  private grip: { x: number; y: number } | null = null;
  private dragFrom: PanelBox | null = null;
  /** What the tool's own style said of its width before it was drawn docked, put back as it floats. */
  private keptWidth: string | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(this.dock.register(this));
    effect(() => this.dock.driver()?.follow(this));
    effect(() => {
      this.dock.allowed();
      this.docking();
      untracked(() => this.restack());
    });
    effect(() => {
      const docking = this.docking();
      if (!docking || (this.enabled() && this.dock.allowed())) return;
      untracked(() => (this.enabled() ? this.floatAt(docking.before) : this.undock()));
    });
    effect(() => {
      const width = this.fillsWidth() ? this.drawnWidth() : null;
      untracked(() => this.writeWidth(width));
    });
    afterNextRender(() => {
      this.measure();
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => this.measure());
      observer.observe(this.element);
      destroyRef.onDestroy(() => observer.disconnect());
    });
    destroyRef.onDestroy(() => {
      if (untracked(this.carrying)) this.panelDrag.endTool();
    });
    this.draggable.onstart.subscribe((event) => this.onDragStart(event));
    this.draggable.onmove.subscribe((event) => this.onDragMove(event));
    this.draggable.onend.subscribe(() => this.onDragEnd());
    this.draggable.oncancel.subscribe(() => this.onDragEnd(false));
    const menuAsked = (event: MouseEvent) => this.onContextMenu(event);
    this.element.addEventListener('contextmenu', menuAsked);
    destroyRef.onDestroy(() => this.element.removeEventListener('contextmenu', menuAsked));
  }

  get left(): number {
    return parseFloat(this.element.style.left) || 0;
  }

  get top(): number {
    return parseFloat(this.element.style.top) || 0;
  }

  /**
   * Whether the tool is docked, or being carried to be: what places a floating tool leaves it alone
   * then, as it is drawn where docking says. Read as a signal.
   */
  placesItself(): boolean {
    return this.docking() !== null || this.carrying();
  }

  /**
   * Whether the tool is docked, or let go of now would be: where it is let go of is then not where it
   * floats, and is not to be written down as that.
   */
  standsDocked(): boolean {
    if (this.docking()) return true;
    return this.carrying() && this.panelDrag.dockAim()?.tool === true;
  }

  /**
   * What a menu of the tool's own offers of its docking (see `buildDockContextMenu`): the way back to
   * where it floated while it is docked, and the edges it may be docked at while it floats. The edges
   * are known only once the docking code is at hand; `withMenuEntries` waits for it.
   */
  menuEntries(): ContextMenuAction[] {
    const driver = this.dock.driver();
    return buildDockContextMenu(
      {
        docked: this.docking() !== null,
        sides: driver && this.mayDock() ? driver.markedSides(this.drawnSize()) : [],
        dockAt: (side) => driver?.dock(this, side, this.restingBox()),
        undock: () => this.undock(),
      },
      this.t
    );
  }

  /**
   * Hands `menuEntries` to `open`: at once where the docking code is at hand or the tool may not be
   * docked, and once the code has been fetched otherwise, so that a menu opened before anything was
   * ever docked offers the edges as well.
   */
  withMenuEntries(open: (entries: ContextMenuAction[]) => void): void {
    if (this.docking() || !this.mayDock()) open(this.menuEntries());
    else this.dock.withDriver(() => open(this.menuEntries()));
  }

  /** Takes the tool off its edge, back where it floated before it was docked. */
  undock(): void {
    const docking = this.docking();
    if (docking) this.dock.driver()?.undock(this, docking.before);
  }

  draggablePanel(): ElementRef<HTMLElement> {
    return this.host;
  }

  mayDock(): boolean {
    return this.enabled() && this.dock.allowed();
  }

  isFolded(): boolean {
    return false;
  }

  toolName(): string {
    return this.name();
  }

  toolHeight(): number {
    return this.laidOut();
  }

  /**
   * How wide the tool is of itself, as its own style lays it out, not as wide as a column has made it,
   * so that a column of tools alone narrows again once its widest goes.
   */
  toolWidth(): number {
    return this.laidOutWidth();
  }

  toggleMinimize(): void {}

  /**
   * Stands the tool at the box it is docked at, as high as it is laid out across it: as wide as the
   * box in a column (see `fillsWidth`), and as wide as it is of itself in a band.
   */
  applyPanelBox(_panel: HTMLElement, left: number, top: number, width: number): void {
    this.drawnWidth.set(width);
    this.writeWidth(this.fillsWidth() ? width : null);
    this.element.style.left = `${left}px`;
    this.element.style.top = `${top}px`;
  }

  /**
   * Draws the tool again where it is docked, for a host that has changed its size or its look in a
   * way the tool does not see, as a binding of its own width does.
   */
  redraw(): void {
    this.measure();
    this.dock.driver()?.draw(this);
  }

  /**
   * Stands the tool floating at a corner, as wide as it is of itself, and inside the window as it is
   * drawn so (`viewportShift`), as a panel is: the corner was taken on the screen it was docked on, which
   * may since have narrowed, as a window snapped to half the screen or a tablet turned has.
   */
  floatAt(box: PanelBox): void {
    this.drawnWidth.set(null);
    this.writeWidth(null);
    this.element.style.left = `${box.left}px`;
    this.element.style.top = `${box.top}px`;
    const shift = viewportShift(this.element.getBoundingClientRect(), viewSizeOf(this.element));
    if (shift.x === 0 && shift.y === 0) return;
    this.element.style.left = `${box.left + shift.x}px`;
    this.element.style.top = `${box.top + shift.y}px`;
  }

  restingBox(): PanelBox {
    return { left: this.left, top: this.top, width: this.element.offsetWidth, height: this.element.offsetHeight };
  }

  drawnSize(): PanelSize {
    return { width: this.element.offsetWidth, height: this.element.offsetHeight };
  }

  /**
   * Marks the tool with the side it is docked at (see `DOCKED_TOOL_ATTRIBUTE`), on a screen docking
   * holds on, which stands it on
   * the layer of docked panels, keeping the layer it floats on for it to come in front at while it
   * holds the focus; and takes the mark off once it floats, back on that layer. The layers are the
   * page's style sheet's to draw, so whatever the tool's own binds of its layer stays its own.
   */
  restack(): void {
    const side = this.dock.allowed() ? this.docking()?.spot.side : undefined;
    if (!side) {
      this.element.removeAttribute(DOCKED_TOOL_ATTRIBUTE);
      this.element.style.removeProperty('--axe-tool-layer');
      return;
    }
    if (!this.element.hasAttribute(DOCKED_TOOL_ATTRIBUTE)) {
      this.element.style.setProperty('--axe-tool-layer', getComputedStyle(this.element).zIndex);
    }
    this.element.setAttribute(DOCKED_TOOL_ATTRIBUTE, side);
  }

  regrab(left: number, top: number): void {
    this.element.style.left = `${left}px`;
    this.element.style.top = `${top}px`;
    this.draggable.regrab(left, top);
  }

  /** Makes the tool as wide as this, or as wide as its own style says where none is given. */
  private writeWidth(width: number | null): void {
    if (width === null) {
      if (this.keptWidth !== null) this.element.style.width = this.keptWidth;
      this.keptWidth = null;
      return;
    }
    this.keptWidth ??= this.element.style.width;
    this.element.style.width = `${width}px`;
  }

  /**
   * Reads how high the tool is laid out as it is drawn, and how wide it is of itself: where a column
   * has made it wider or narrower, as wide as its own style says, read with that style put back for
   * the moment.
   */
  private measure(): void {
    this.laidOut.set(this.element.offsetHeight);
    if (this.keptWidth === null) {
      this.laidOutWidth.set(this.element.offsetWidth);
      return;
    }
    const drawn = this.element.style.width;
    this.element.style.width = this.keptWidth;
    this.laidOutWidth.set(this.element.offsetWidth);
    this.element.style.width = drawn;
  }

  /** The size the tool is carried at: as it floated before it was docked, or as it is. */
  private floatingSize(): PanelSize {
    const before = this.docking()?.before;
    return before ? { width: before.width, height: before.height } : this.drawnSize();
  }

  private onDragStart(event: MouseEvent | TouchEvent): void {
    const docking = this.docking();
    if (!docking && !this.mayDock()) return;
    this.carrying.set(true);
    this.grip = docking ? pointerOf(event) : null;
    this.dragFrom = docking?.before ?? this.restingBox();
    this.panelDrag.beginTool(() => this.floatingSize(), pointerOf(event) ?? undefined);
  }

  /**
   * Carries the tool on: a docked one is pulled off its edge once it is drawn far enough from where
   * it was taken hold of, and drawn back where it is docked short of that; one that floats is told
   * where it would be docked.
   */
  private onDragMove(event: MouseEvent | TouchEvent): void {
    if (!this.carrying()) return;
    const at = pointerOf(event);
    if (!at) return;
    if (this.docking()) this.dock.driver()?.pullOff(this, this.grip ?? at, at);
    if (!this.docking()) this.panelDrag.moveTool(at.x, at.y);
  }

  /** Docks the tool where it was let go of at an edge, or draws one still docked back where it is docked. */
  private onDragEnd(dropped = true): void {
    if (!this.carrying()) return;
    const place = this.panelDrag.endTool();
    const from = this.dragFrom;
    this.carrying.set(false);
    this.grip = null;
    this.dragFrom = null;
    const driver = this.dock.driver();
    if (this.docking()) driver?.draw(this);
    else if (dropped && place && from) driver?.dock(this, place, from);
  }

  /**
   * Offers the tool's docking (see `menuEntries`) from a right click on its bare ground, where a press
   * takes hold of it (`DraggableDirective.grabsAt`): the way off its edge while it is docked, and the
   * edges it may be docked at while it floats. A right click on a control in it, as a field or a
   * button, is left to that control and the browser. A guest is offered it too, as docking lays out
   * this screen alone.
   */
  private onContextMenu(event: MouseEvent): void {
    if (this.ownMenu() || event.defaultPrevented) return;
    if (!isElementNode(event.target) || !this.draggable.grabsAt(event.target)) return;
    if (!this.docking() && !this.mayDock()) return;
    if (!this.pointers.isAllowedToOpenContextMenu) return;
    event.preventDefault();
    event.stopPropagation();
    const at = { ...this.pointers.pointers[0] };
    this.withMenuEntries((entries) => {
      if (entries.length > 0) this.contextMenu.open(at, entries, undefined, { forGuests: true });
    });
  }
}
