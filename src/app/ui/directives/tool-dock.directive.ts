import {
  afterNextRender,
  ApplicationRef,
  type ComponentRef,
  computed,
  createComponent,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  EnvironmentInjector,
  inject,
  Injector,
  input,
  type OnInit,
  signal,
  type TemplateRef,
  untracked,
} from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { type ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import type { PanelBox, PanelHeaderControl, PanelSize } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import type { DockTool, DockToolFold } from '@axe/application/ui/panel-dock-driver';
import { PanelDragService } from '@axe/application/ui/panel-drag.service';
import { pointerOf } from '@axe/application/ui/panel-drag-helpers';
import { isElementNode, viewSizeOf } from '@axe/core/util/dom-node';
import {
  DOCK_TOOL_HEAD_BAND_PX,
  DOCK_TOOL_HEAD_PX,
  dockEdgeBox,
  type DockSide,
  isDockBand,
  type PanelDocking,
} from '@axe/domain/ui/panel-dock';
import { DockedToolHeadComponent } from '@axe/ui/components/docked-tool-head/docked-tool-head.component';
import { viewportShift } from '@axe/ui/components/ui-panel/panel-geometry';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { buildDockContextMenu } from '@axe/ui/dock-context-menu';
import { WINDOW_STACK_ATTRIBUTE } from '@axe/ui/window-stack';
import { Z_DOCKED_TOOL_FORWARD } from '@axe/ui/z-layers';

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
 * The attribute a docked tool drawn with a head carries (see `DockToolHead`): `column` where the head
 * stands over it, and `band` where it stands at its left. The page's dock style sheet draws by it.
 */
export const DOCK_HEAD_ATTRIBUTE = 'data-dock-head';

/** The style property telling how wide the head of a tool is in a band, where it is not as wide as heads are. */
const BAND_HEAD_PROPERTY = '--axe-dock-head';

/** The attribute a docked tool folded away to its head carries, as `DOCK_HEAD_ATTRIBUTE` names it. */
export const DOCK_FOLDED_ATTRIBUTE = 'data-dock-folded';

/**
 * What the head a docked tool is drawn with shows (see `DockedToolHeadComponent`): the tool's mark, as
 * a name of the icon font, the key of what it is called, and how it is hidden, as the menu of the
 * widgets hides it, for a tool that may be. A tool shown only for a while, as a vote while it runs,
 * comes unfolded each time it is shown (`unfoldsAnew`): its fold is not remembered. What the tool shows
 * is said in a row by `brief`, where it can be, as the time of a clock with the buttons that move it:
 * the head draws it in place of the name while the tool is folded in a column.
 */
export interface DockToolHead {
  readonly icon: string;
  readonly label: string;
  readonly hide?: () => void;
  readonly unfoldsAnew?: true;
  readonly brief?: () => TemplateRef<unknown> | undefined;
  /** What the head has room for besides in a band, for a tool that has no use for a row of its own there. */
  readonly band?: DockToolBandHead;
}

/**
 * What a tool puts in the head at its left in a band, this wide: buttons of its own beside the name,
 * and a row under them, as the pages of the hotbar.
 */
export interface DockToolBandHead {
  readonly width: number;
  readonly controls: () => readonly PanelHeaderControl[];
  readonly foot: () => TemplateRef<unknown> | undefined;
}

/** How wide a tool is drawn in a band: no narrower than `least`, and wider up to `most` where the band has width to spare. */
export interface DockToolSpread {
  readonly least: number;
  readonly most: number;
}

/**
 * Lets a tool dragged about over the table, such as a toolbar, a clock or the menu's button, be
 * docked at an edge of the screen as a panel is: carried by where it is taken hold of to the edge, it
 * stands there in a column or a band of its own, or beside a panel, and the table shrinks by it.
 *
 * A docked tool is drawn as wide as its column, and as high as it is laid out across it; a column
 * of tools alone is as wide as the widest of them is of itself (see `toolWidth`). In a band it
 * stands beside what else is docked there at its own width, no wider than the band, so that a band
 * of tools alone is as high as the highest. It is drawn on the island of its edge without a card of
 * its own (see the page's dock style sheet), with the head it is given (see `DockToolHead`), which
 * folds it away to the head and opens what may be done with it: moving it to another edge, taking it
 * off, hiding it. It stands behind the panels that float, as docked panels do, coming in front of
 * them while it holds the focus, so what it opens is seen. It is pulled off by being dragged away far
 * enough, by its head or its own ground, back at the size it floated at, and put back where it
 * floated by the entry its right click offers. A tool that goes, as one hidden does, leaves its edge,
 * and is docked there again as it comes, as the docking this browser remembers says.
 *
 * Where it floats it is left to its host, and to `appWidgetPlace` or `appTableBound`, which ask
 * `placesItself` to leave it alone while it is docked or being carried.
 */
@Directive({ selector: '[appToolDock]' })
export class ToolDockDirective implements DockTool, OnInit {
  private readonly dock = inject(PanelDockService);
  private readonly panelDrag = inject(PanelDragService);
  private readonly contextMenu = inject(ContextMenuService);
  private readonly pointers = inject(PointerDeviceService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly draggable = inject(DraggableDirective, { self: true });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly element = this.host.nativeElement;
  private readonly environment = inject(EnvironmentInjector);
  private readonly injector = inject(Injector);
  private readonly appRef = inject(ApplicationRef);
  private readonly destroyRef = inject(DestroyRef);

  /** What the tool is called in an arrangement of the windows that keeps where it is docked. */
  readonly name = input.required<string>({ alias: 'appToolDock' });
  /** Whether the tool may be docked now; one turned off while docked comes off its edge. */
  readonly enabled = input(true, { alias: 'toolDock.enabled' });
  /**
   * Whether the tool opens a menu of its own on a right click anywhere on it, which then offers
   * `menuEntries` itself; the tool's own is left alone otherwise, and its bare ground offers them.
   */
  readonly ownMenu = input(false, { alias: 'toolDock.ownMenu' });
  /**
   * The head the tool is drawn with while it is docked (see `DockToolHead`): every tool shown as a
   * card has one, and a tool whose own head is drawn already, as a toolbar or the menu's button, none.
   */
  readonly head = input<DockToolHead | null>(null, { alias: 'toolDock.head' });
  /**
   * The key of what the tool is called, for one drawn with no head, whose own head names it, as a
   * toolbar; a tool with a head is called as its head names it.
   */
  readonly title = input<string | null>(null, { alias: 'toolDock.title' });
  /**
   * The fold of the tool's own, for one drawn with no head that folds itself away, as a toolbar folds
   * down to its title (see `DockToolFold`): what the docking code folds it by to make room for a panel.
   */
  readonly fold = input<DockToolFold | null>(null, { alias: 'toolDock.fold' });

  /** How far the tool spreads over a band with width to spare; null for one as wide as it is laid out there. */
  readonly spread = input<DockToolSpread | null>(null, { alias: 'toolDock.spread' });

  readonly docking = signal<PanelDocking | null>(null);
  readonly isFullScreen = signal(false);
  readonly isMinimized = signal(false);
  readonly rotationDegrees = signal(0);
  /** The side the tool is docked at, read as a signal; null while it floats. */
  readonly side = computed<DockSide | null>(() => this.docking()?.spot.side ?? null);
  /**
   * The side the tool is drawn docked at, as its mark (`DOCKED_TOOL_ATTRIBUTE`) tells the page's style
   * sheet: null while it floats, as it does wherever it was docked while the screen docks nothing.
   */
  readonly markedSide = computed<DockSide | null>(() => (this.dock.allowed() ? this.side() : null));

  private readonly laidOut = signal(0);
  private readonly laidOutWidth = signal(0);
  /** How wide the box the tool is docked at is, as last drawn; null while it floats. */
  private readonly drawnWidth = signal<number | null>(null);
  /** Whether the tool spreads over the band it stands in (see `spread`): not once it is folded away to its head. */
  private readonly spreading = computed(() => {
    const side = this.side();
    return side !== null && isDockBand(side) && !this.headFolded() ? this.spread() : null;
  });
  /**
   * Whether the tool is made as wide as its box: in a column, and in a band it spreads over. In a band
   * otherwise it stands at the width it is laid out at, beside what else is docked there, and no wider
   * than the band.
   */
  private readonly fillsWidth = computed(() => {
    const side = this.side();
    return side !== null && (!isDockBand(side) || this.spreading() !== null);
  });
  /**
   * What the tool's own width is written as for it to fill its box; null where it is as wide as it is of
   * itself. The room of a head at its left in a band is added to it there (see the page's dock style sheet).
   */
  private readonly widthWritten = computed(() => {
    const width = this.drawnWidth();
    if (!this.fillsWidth() || width === null) return null;
    const head = this.spreading() ? this.head() : null;
    return head ? width - (head.band?.width ?? DOCK_TOOL_HEAD_BAND_PX) : width;
  });
  private readonly carrying = signal(false);
  /** Whether the tool is folded away to its head where it is docked. */
  private readonly headFolded = signal(false);
  /** Whether the tool is folded away to its head for room (see `foldForRoom`), and not by a hand. */
  private readonly headFoldedForRoom = signal(false);
  /**
   * What the tool is drawn as, which its size is measured for: where it is docked, as wide as it is
   * made there, drawn with a head or not, and folded or not.
   */
  private readonly drawnAs = computed(
    () =>
      `${this.side() ?? ''}|${this.drawnWidth() ?? ''}|${this.head() !== null}|${this.headFolded()}|${this.fold()?.folded() ?? ''}`
  );
  /** What the tool was drawn as when its size was last measured (see `drawnAs`). */
  private readonly measuredAs = signal<string | null>(null);
  /** How far along its edge the tool was laid out before it was last folded away for room. */
  private roomLength = 0;
  private headRef: ComponentRef<DockedToolHeadComponent> | null = null;
  /** What the tool's own style wrote inline of the padding the room for its head is made in, put back once it has none. */
  private keptPadding: { readonly property: 'padding-top' | 'padding-left'; readonly written: string } | null = null;
  private grip: { x: number; y: number } | null = null;
  private dragFrom: PanelBox | null = null;
  /** What the tool's own style said of its width before it was drawn docked, put back as it floats. */
  private keptWidth: string | null = null;

  constructor() {
    effect(() => this.dock.driver()?.follow(this));
    effect(() => {
      this.dock.allowed();
      this.docking();
      this.head();
      untracked(() => this.restack());
    });
    effect(() => {
      const side = this.side();
      const band = side && isDockBand(side) ? this.head()?.band : undefined;
      const [controls, foot] = [band?.controls() ?? [], band?.foot() ?? null];
      untracked(() => {
        this.headRef?.setInput('controls', controls);
        this.headRef?.setInput('foot', foot);
      });
    });
    effect(() => {
      const docking = this.docking();
      if (!docking || (this.enabled() && this.dock.allowed())) return;
      untracked(() => (this.enabled() ? this.floatAt(docking.before) : this.undock()));
    });
    effect(() => {
      const width = this.widthWritten();
      untracked(() => this.writeWidth(width));
    });
    effect(() => {
      this.drawnAs();
      afterNextRender(() => this.measure(), { injector: this.injector });
    });
    afterNextRender(() => {
      this.measure();
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => this.measure());
      observer.observe(this.element);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
    this.destroyRef.onDestroy(() => {
      if (untracked(this.carrying)) this.panelDrag.endTool();
      this.dropHead();
    });
    this.draggable.onstart.subscribe((event) => this.onDragStart(event));
    this.draggable.onmove.subscribe((event) => this.onDragMove(event));
    this.draggable.onend.subscribe(() => this.onDragEnd());
    this.draggable.oncancel.subscribe(() => this.onDragEnd(false));
    const menuAsked = (event: MouseEvent) => this.onContextMenu(event);
    this.element.addEventListener('contextmenu', menuAsked);
    this.destroyRef.onDestroy(() => this.element.removeEventListener('contextmenu', menuAsked));
  }

  /**
   * Joins the tools that may be docked once the name it is told by is at hand: a tool created in a
   * deferred block is seen by those following the tools before its inputs are written.
   */
  ngOnInit(): void {
    this.destroyRef.onDestroy(this.dock.register(this));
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
    const docking = this.docking();
    const hide = this.head()?.hide;
    return buildDockContextMenu(
      {
        dockedAt: docking?.spot.side ?? null,
        sides: driver && this.mayDock() ? driver.markedSides(this.drawnSize()) : [],
        dockAt: (side) => driver?.dock(this, side, this.restingBox()),
        undock: () => this.undock(),
        moveTo: (side) => docking && driver?.dock(this, side, docking.before),
        ...(hide ? { hide } : {}),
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

  /**
   * Whether the tool is folded away to its head as a hand folded it, which is remembered: never for one
   * folded for room, nor for one that comes unfolded anew.
   */
  isHeadFolded(): boolean {
    return this.headFolded() && !this.headFoldedForRoom() && !this.head()?.unfoldsAnew;
  }

  foldToHead(folded: boolean): void {
    const own = this.fold();
    if (own) {
      if (!folded && own.foldedForRoom()) own.foldForRoom(false);
      return;
    }
    if (!this.headRef) return;
    this.headFoldedForRoom.set(false);
    this.headFolded.set(folded);
    this.writeFolded();
  }

  mayFoldForRoom(): boolean {
    if (!this.docking()) return false;
    const own = this.fold();
    if (own) return !own.folded();
    return this.head() !== null && !this.headFolded();
  }

  foldForRoom(): void {
    const side = this.side();
    if (!side || !untracked(() => this.mayFoldForRoom())) return;
    this.roomLength = isDockBand(side) ? untracked(this.laidOutWidth) : untracked(this.laidOut);
    const own = untracked(this.fold);
    if (own) {
      own.foldForRoom(true);
      return;
    }
    if (!this.headRef) return;
    this.headFoldedForRoom.set(true);
    this.headFolded.set(true);
    this.writeFolded();
  }

  isFoldedForRoom(): boolean {
    const own = this.fold();
    return own ? own.foldedForRoom() : this.headFolded() && this.headFoldedForRoom();
  }

  saysInBrief(): boolean {
    return this.head()?.brief !== undefined;
  }

  lengthBeforeRoom(): number {
    return this.roomLength;
  }

  toolName(): string {
    return this.name();
  }

  toolTitle(): string {
    const key = this.head()?.label ?? this.title();
    return key ? this.t(key) : '';
  }

  toolHeight(): number {
    return this.laidOut();
  }

  isLaidOutAsDrawn(): boolean {
    return this.measuredAs() === this.drawnAs();
  }

  /**
   * How wide the tool is of itself, as its own style lays it out, not as wide as a column has made it,
   * so that a column of tools alone narrows again once its widest goes. One that spreads over a band is as
   * wide as it may be made there at the least, whatever it is drawn at: measured, the width it is given
   * would ask for itself.
   */
  toolWidth(): number {
    return this.spreading()?.least ?? this.laidOutWidth();
  }

  spreadsTo(): number | null {
    return this.spreading()?.most ?? null;
  }

  toggleMinimize(): void {}

  /**
   * Stands the tool at the box it is docked at, as high as it is laid out across it: as wide as the
   * box in a column or a band it spreads over (see `fillsWidth`), where it stands in the middle of a band
   * higher than itself, and as wide as it is of itself in a band otherwise.
   */
  applyPanelBox(_panel: HTMLElement, left: number, top: number, width: number, height = 0): void {
    this.drawnWidth.set(width);
    this.writeWidth(this.widthWritten());
    this.element.style.left = `${left}px`;
    const spare = this.spreading() ? Math.max(0, Math.floor((height - this.laidOut()) / 2)) : 0;
    this.element.style.top = `${top + spare}px`;
    const side = this.side();
    if (!this.headRef || !side) return;
    const edge = dockEdgeBox(side, this.dock.columns(), this.dock.screen());
    this.headRef.setInput('first', isDockBand(side) ? left <= edge.left + 0.5 : top <= edge.top + 0.5);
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
   * holds the focus: for one stacked with the panels (see `WINDOW_STACK_ATTRIBUTE`), whose own number
   * says only where it stood among them, the layer over every one of them (see `Z_DOCKED_TOOL_FORWARD`).
   * Takes the mark off once it floats, back on that layer, unfolded where it was folded for room. The
   * layers are the page's style sheet's to draw, so whatever the tool's own binds of its layer stays
   * its own.
   */
  restack(): void {
    const side = this.dock.allowed() ? this.docking()?.spot.side : undefined;
    if (!side) {
      this.element.removeAttribute(DOCKED_TOOL_ATTRIBUTE);
      this.element.style.removeProperty('--axe-tool-layer');
      this.dressHead(null);
      this.foldToHead(false);
      return;
    }
    if (!this.element.hasAttribute(DOCKED_TOOL_ATTRIBUTE)) {
      const layer = this.element.hasAttribute(WINDOW_STACK_ATTRIBUTE)
        ? `${Z_DOCKED_TOOL_FORWARD}`
        : getComputedStyle(this.element).zIndex;
      this.element.style.setProperty('--axe-tool-layer', layer);
    }
    this.element.setAttribute(DOCKED_TOOL_ATTRIBUTE, side);
    this.dressHead(side);
  }

  /**
   * Draws the tool with its head (see `DockToolHead`) where it stands docked at a side: the head is
   * put inside the tool, before what it shows, in room made for it there, over the tool in a column
   * and at its left in a band (see `DOCK_HEAD_ATTRIBUTE`), so that the tool is laid out as large as
   * it is with its head, and taken hold of by the head as by its own ground. A tool that floats, or
   * has no head, is drawn without one, unfolded.
   */
  private dressHead(side: DockSide | null): void {
    const head = side ? this.head() : null;
    this.undoHeadRoom();
    if (!side || !head) {
      this.dropHead();
      this.element.removeAttribute(DOCK_HEAD_ATTRIBUTE);
      this.headFolded.set(false);
      this.headFoldedForRoom.set(false);
      this.writeFolded();
      return;
    }
    const across = isDockBand(side);
    const ref = this.headRef ?? this.makeHead();
    ref.setInput('icon', head.icon);
    ref.setInput('label', head.label);
    ref.setInput('across', across);
    const band = across ? head.band : undefined;
    ref.setInput('controls', untracked(() => band?.controls()) ?? []);
    ref.setInput('foot', untracked(() => band?.foot()) ?? null);
    if (band) this.element.style.setProperty(BAND_HEAD_PROPERTY, `${band.width}px`);
    else this.element.style.removeProperty(BAND_HEAD_PROPERTY);
    this.element.setAttribute(DOCK_HEAD_ATTRIBUTE, across ? 'band' : 'column');
    this.makeHeadRoom(across ? (band?.width ?? DOCK_TOOL_HEAD_BAND_PX) : null);
    this.writeFolded();
  }

  private makeHead(): ComponentRef<DockedToolHeadComponent> {
    const ref = createComponent(DockedToolHeadComponent, {
      environmentInjector: this.environment,
      elementInjector: this.injector,
    });
    this.appRef.attachView(ref.hostView);
    ref.instance.fold.subscribe(() => this.foldToHead(!this.headFolded()));
    ref.instance.menu.subscribe((point) => this.openHeadMenu(point));
    this.element.prepend(ref.location.nativeElement);
    this.headRef = ref;
    return ref;
  }

  private dropHead(): void {
    const ref = this.headRef;
    if (!ref) return;
    this.headRef = null;
    ref.location.nativeElement.remove();
    ref.destroy();
  }

  /** Makes the room the head stands in: the tool's own padding before what it shows, with the head's added, this wide across a band. */
  private makeHeadRoom(across: number | null): void {
    const property = across !== null ? 'padding-left' : 'padding-top';
    const written = this.element.style.getPropertyValue(property);
    const own = parseFloat(getComputedStyle(this.element).getPropertyValue(property)) || 0;
    this.keptPadding = { property, written };
    this.element.style.setProperty(property, `${own + (across ?? DOCK_TOOL_HEAD_PX)}px`);
  }

  private undoHeadRoom(): void {
    const kept = this.keptPadding;
    if (!kept) return;
    this.keptPadding = null;
    if (kept.written) this.element.style.setProperty(kept.property, kept.written);
    else this.element.style.removeProperty(kept.property);
  }

  /** Marks the tool as folded away to its head (see `DOCK_FOLDED_ATTRIBUTE`), or unfolded, as it is. */
  private writeFolded(): void {
    const folded = untracked(this.headFolded);
    this.headRef?.setInput('folded', folded);
    this.headRef?.setInput('brief', untracked(() => this.head()?.brief?.()) ?? null);
    const look = this.element.getAttribute(DOCK_HEAD_ATTRIBUTE);
    if (folded && look) this.element.setAttribute(DOCK_FOLDED_ATTRIBUTE, look);
    else this.element.removeAttribute(DOCK_FOLDED_ATTRIBUTE);
  }

  /**
   * Opens what may be done with the docked tool from the button on its head, hung from the point
   * given: the tool's own menu where it has one, which offers its docking itself, opened as a right
   * click held still at that point opens it, and its docking otherwise (see `menuEntries`).
   */
  private openHeadMenu(point: { readonly x: number; readonly y: number }): void {
    if (this.ownMenu()) {
      this.pointers.primeForContextMenu(point.x, point.y);
      this.element.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: point.x, clientY: point.y })
      );
      return;
    }
    this.withMenuEntries((entries) => {
      if (entries.length > 0) this.contextMenu.open(point, entries, undefined, { forGuests: true });
    });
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
   * the moment. It is read as it is drawn after each time it is drawn anew (see `drawnAs`), as well as
   * whenever its size changes.
   */
  private measure(): void {
    this.measuredAs.set(untracked(this.drawnAs));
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
