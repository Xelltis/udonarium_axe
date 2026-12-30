import { NgClass, NgComponentOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ComponentRef,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  Type,
  viewChild,
  ViewContainerRef,
} from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { type ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { KeyboardInsetService } from '@axe/application/ui/keyboard-inset.service';
import { CARD_STACK_LIST_COMPONENT, CHAT_PORTRAIT_LOADER } from '@axe/application/ui/overlay-components';
import {
  PANEL_LEAST_HEIGHT_PX,
  PanelBox,
  PanelFrame,
  PanelHandoff,
  PanelPose,
  PanelRotationDegrees,
  PanelService,
  PanelSize,
} from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { type DockHost } from '@axe/application/ui/panel-dock-driver';
import { PanelDragService, PanelDropFrame } from '@axe/application/ui/panel-drag.service';
import { PanelDropZone } from '@axe/application/ui/panel-drag-helpers';
import { PanelTransparencyService } from '@axe/application/ui/panel-transparency.service';
import { ScreenPlacesService } from '@axe/application/ui/screen-places.service';
import { SkinService } from '@axe/application/ui/skin.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { isDomNode, viewSizeOf } from '@axe/core/util/dom-node';
import { panelCommandOf } from '@axe/domain/ui/menu-command';
import {
  DOCK_TOOL_HEAD_PX,
  type DockPlace,
  type DockSide,
  isDockBand,
  type PanelDocking,
} from '@axe/domain/ui/panel-dock';
import { DockedToolHeadComponent } from '@axe/ui/components/docked-tool-head/docked-tool-head.component';
import { holdLiveState } from '@axe/ui/components/ui-panel/live-state';
import { PanelBarButtonComponent } from '@axe/ui/components/ui-panel/panel-bar-button.component';
import { PanelContentFit } from '@axe/ui/components/ui-panel/panel-content-fit';
import { PanelFrameDrag } from '@axe/ui/components/ui-panel/panel-frame-drag';
import { fullScreenBox, viewportShift, type ViewSize } from '@axe/ui/components/ui-panel/panel-geometry';
import { PanelStacking } from '@axe/ui/components/ui-panel/panel-stacking';
import { PanelTabSlotComponent } from '@axe/ui/components/ui-panel/panel-tab-slot.component';
import { PanelTabStripComponent } from '@axe/ui/components/ui-panel/panel-tab-strip.component';
import { PanelTableFence } from '@axe/ui/components/ui-panel/panel-table-fence';
import {
  PanelTab,
  PanelTabHandle,
  PanelTabsFrame,
  PanelTabsHolder,
} from '@axe/ui/components/ui-panel/panel-tabs-holder';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { ResizableDirective } from '@axe/ui/directives/resizable.directive';
import { SliderFillDirective } from '@axe/ui/directives/slider-fill.directive';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { buildDockContextMenu } from '@axe/ui/dock-context-menu';

const PANEL_FLOOR_OPACITY = 0.25;

/** What a docked frame is taken hold of by: its title bar alone, which pulls it off its column. */
const DOCKED_HANDLE = '[data-testid="panel-titlebar"]';

/** The mark a docked panel's head wears where no command opens the panel, as a sheet: a window. */
const DOCKED_PANEL_ICON = 'web_asset';

/** How tall the row of names is, which the strip itself is drawn at (`h-7`). */
const TAB_STRIP_HEIGHT_PX = 28;

/** How wide a panel is when it is shrunk to its title. */
const SHRUNK_WIDTH_PX = 128;

/** Tells one frame from another while a panel is dragged between them. */
let framesOpened = 0;

export type { PanelTabHandle } from '@axe/ui/components/ui-panel/panel-tabs-holder';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'ui-panel',
  templateUrl: './ui-panel.component.html',
  host: { class: 'block' },
  providers: [PanelService],
  imports: [
    SliderFillDirective,
    DraggableDirective,
    ResizableDirective,
    NgClass,
    NgComponentOutlet,
    TextTooltipDirective,
    PanelTabStripComponent,
    PanelBarButtonComponent,
    DockedToolHeadComponent,
  ],
})
export class UIPanelComponent implements PanelFrame, PanelDropFrame, PanelTabsFrame, DockHost {
  panelService = inject(PanelService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly viewport = inject(ViewportService);
  private readonly tabletop = inject(TabletopService);
  private readonly panelTransparency = inject(PanelTransparencyService);
  private readonly panelDrag = inject(PanelDragService);
  private readonly dock = inject(PanelDockService);
  private readonly places = inject(ScreenPlacesService);
  private readonly contextMenu = inject(ContextMenuService);

  private readonly t = inject(TRANSLATE_FN);

  readonly isCompact = this.viewport.isCompact;
  readonly keyboardInset = inject(KeyboardInsetService).inset;
  /**
   * Whether the frame rises from the bottom of a phone's screen as high as the panel's content, with
   * the table left in sight above it (see `PanelOption.risesOnPhone`), rather than filling the screen.
   */
  protected readonly risen = computed(() => this.isCompact() && this.activePanel().risesOnPhone);

  /**
   * The translated title of the menu panel.
   *
   * A panel carrying this title is drawn without the title bar's buttons.
   */
  get menuTitle(): string {
    return this.t('ui.panel.menuTitle');
  }

  /** The translated tooltip for the title bar's transparency slider. */
  get transparencyLabel(): string {
    return this.t('ui.panel.transparency');
  }

  readonly transparency = computed(() => this.panelTransparency.valueOf(this.activePanel().panelKind()));

  /** The shelf this panel was opened on, where whatever opened it asked for one. */
  layer(): number {
    return this.panelService.layer;
  }

  readonly restingOpacity = computed(() => 1 - (this.transparency() / 100) * (1 - PANEL_FLOOR_OPACITY));

  private readonly hasFocus = signal(false);
  private readonly barHasFocus = signal(false);

  /** How see-through the frame is drawn: whole while it is docked or has the focus, as its kind is set otherwise. */
  readonly panelOpacity = computed(() =>
    this.docking() || (this.hasFocus() && !this.barHasFocus()) ? 1 : this.restingOpacity()
  );

  /**
   * Sets how see-through panels of the front panel's kind are when not focused, from 0 to 100.
   *
   * The value is kept per kind of panel, so every open panel of that kind fades with it.
   */
  setTransparency(value: number): void {
    this.panelTransparency.set(this.activePanel().panelKind(), value);
  }

  protected onTransparencyInput(event: Event): void {
    this.setTransparency(Number((event.target as HTMLInputElement).value));
  }

  protected onFocusIn(): void {
    this.hasFocus.set(true);
  }

  protected onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget;
    if (isDomNode(next) && this.draggablePanel().nativeElement.contains(next)) return;
    this.hasFocus.set(false);
  }

  protected onBarFocus(focused: boolean): void {
    this.barHasFocus.set(focused);
  }

  readonly draggablePanel = viewChild.required<ElementRef<HTMLElement>>('draggablePanel');
  private readonly draggable = viewChild.required(DraggableDirective);
  readonly titleBar = viewChild.required<ElementRef<HTMLDivElement>>('titleBar');
  private readonly slots = viewChild.required('slots', { read: ViewContainerRef });

  private readonly held = new PanelTabsHolder(this.panelService, this);
  /** The panels this frame holds, in the order their names are drawn. */
  readonly tabs = this.held.tabs;
  /** Which of the tabs is in front. */
  readonly activeIndex = this.held.activeIndex;

  /**
   * The panel this frame is wearing: its name, its buttons, the kind it is faded by.
   *
   * A frame nothing was ever built into answers with its own, which is what a frame put up
   * by hand is.
   */
  readonly activePanel = this.held.activePanel;

  /**
   * Whether the frame holds panels, every one of which may stand docked: the panels that may share a
   * frame, which a panel in a window of its own is not (`isTabbablePanel`), as the columns are the main
   * window's and narrow its table.
   */
  private readonly holdsDockable = computed(() => {
    const tabs = this.tabs();
    return tabs.length > 0 && tabs.every((tab) => tab.panel.isTabbable);
  });

  /**
   * Where the frame is docked at a side of the screen, and the box it stood at before; null while it
   * floats. It is let go of once the frame holds a panel that may not be docked, as one turned
   * see-through, and the frame then stands at that box again.
   */
  readonly docking = linkedSignal<boolean, PanelDocking | null>({
    source: this.holdsDockable,
    computation: (holds, previous) => (holds ? (previous?.value ?? null) : null),
  });

  /**
   * Whether the frame may be folded to its bar, or unfolded from it: floating, or docked in a column
   * it shares with a panel that is not folded, which then takes the rest of the column.
   */
  protected readonly foldable = computed(
    () => !this.docking() || this.isMinimized() || (this.dock.driver()?.mayFold(this) ?? false)
  );

  /**
   * Whether the frame stands docked alone in its column at a side, with no other panel and no tool
   * there, which it fills unfolded. Beside a tool, which keeps the column, it may be folded, and a
   * panel in a band at the top or the bottom may be folded there all the same.
   */
  private readonly dockedAlone = computed(() => {
    const side = this.docking()?.spot.side;
    if (side === undefined || isDockBand(side)) return false;
    return this.dock.dockedFrames().filter((held) => held.spot.side === side).length < 2;
  });

  /**
   * The head the frame is drawn with while it is docked, as a docked tool's (see
   * `DockedToolHeadComponent`): the mark and the name of the command opening the panel it shows, or a
   * window's mark and the panel's own title for one no command opens, as a sheet; one row over the
   * frame, with a line before it in a column unless it stands first there. A frame folded in a band
   * is drawn as a card of its head alone, in the band's row of tools (see `bandSlotBoxes`), and the
   * line between that row and the panels is drawn by the island. None while it floats, or fills a
   * small screen.
   */
  protected readonly dockHead = computed(() => {
    const side = this.docking()?.spot.side;
    if (side === undefined || this.isCompact()) return null;
    const command = panelCommandOf(this.activePanel().reopenName);
    const inBand = isDockBand(side);
    return {
      icon: command?.icon ?? DOCKED_PANEL_ICON,
      label: command?.labelKey ?? '',
      inBand,
      card: inBand && this.isMinimized(),
      first: inBand || (this.dock.driver()?.placeOf(this) ?? 0) === 0,
    };
  });

  /** What a press has to land on for the frame to be dragged: its title bar alone while it is docked. */
  protected readonly dragHandle = computed(() => (this.docking() ? DOCKED_HANDLE : ''));

  readonly frameKey = `panel-${(framesOpened += 1)}`;
  /** Whether a panel let go of now would join this frame. */
  protected readonly isDropTarget = computed(() => this.panelDrag.target()?.frameKey === this.frameKey);

  /** Where the frame stands among the panels, followed as its state changes. */
  private readonly stacking = new PanelStacking({
    filled: () => this.isFullScreen() || this.isCompact(),
    layer: () => this.layer(),
    docked: () => !!this.docking(),
    draggable: () => this.draggable(),
  });

  /** Keeps the frame, while it floats, to the table's part of the screen. */
  private readonly fence = new PanelTableFence({
    corner: () => ({ left: this.left, top: this.top }),
    setCorner: (left, top) => {
      this.left = left;
      this.top = top;
    },
    width: () => this.width,
    height: () => this.height,
    minWidth: () => this.minWidth,
    minHeight: () => this.minHeight,
    isSideways: () => this.isSideways,
    isShrunk: () => this.contentMinimized,
    standsApart: () => !!this.docking() || this.isFullScreen() || this.isCompact(),
    isHeld: () => this.drag.isHeld,
    keepsLeastSize: () => !!this.panelService.leastSize?.(),
    element: () => this.draggablePanel().nativeElement,
  });

  /** Grows the frame to fit its content where it asks, and keeps it at the least size its content names. */
  private readonly fit = new PanelContentFit({
    standsApart: () => this.isFullScreen() || this.isCompact() || !!this.docking(),
    isDocked: () => !!this.docking(),
    corner: () => ({ left: this.left, top: this.top }),
    setCorner: (left, top) => {
      this.left = left;
      this.top = top;
    },
    width: () => this.width,
    height: () => this.height,
    setSize: (width, height) => {
      this.width = width;
      this.height = height;
    },
    minWidth: () => this.minWidth,
    minHeight: () => this.minHeight,
    redraw: () => this.sizeVersion.update((version) => version + 1),
    rotation: () => this.drawnRotation(),
    panel: () => this.panelService,
    leastSize: () => this.panelService.leastSize?.(),
    keepToTable: () => this.fence.keepToTable(),
    element: () => this.draggablePanel().nativeElement,
  });

  /** Carries the frame by its bar, and a panel out of it by its name. */
  private readonly drag: PanelFrameDrag = new PanelFrameDrag({
    frame: this,
    titleBar: () => this.titleBar().nativeElement,
    mayLand: () => !this.isCompact() && this.activePanel().isTabbable,
    floatingBox: () => this.floatingBox(),
    rotation: () => this.rotationDegrees(),
    setCorner: (left, top) => {
      this.left = left;
      this.top = top;
    },
    keepToTable: () => this.fence.keepToTable(),
    tabAt: (index) => this.tabs()[index],
    releaseTab: (panel) => this.releaseTab(panel),
    panel: () => this.panelService,
  });

  /**
   * The title bar and tab strip boxes a dragged panel can be dropped on, or null while this
   * frame takes no panel in.
   *
   * A narrow screen, a front panel that cannot be grouped, a frame without a title bar, and one put
   * away out of sight with its column all refuse drops.
   */
  measureDropZone(): PanelDropZone | null {
    if (this.isCompact() || !this.activePanel().isTabbable || !this.showsTitleBar || this.stowedAway()) return null;
    const strip = this.draggablePanel().nativeElement.querySelector('[role="tablist"]');
    return {
      bar: this.titleBar().nativeElement.getBoundingClientRect(),
      strip: strip ? strip.getBoundingClientRect() : null,
      z: Number(this.draggablePanel().nativeElement.style.zIndex) || 0,
    };
  }

  /** Releases every panel this frame holds, ready to be taken in by another frame. */
  handOverAll(): PanelHandoff[] {
    return this.tabs()
      .map((tab) => this.releaseTab(tab.panel))
      .filter((handle): handle is PanelTabHandle => handle !== null);
  }

  /** Adds a panel handed over from another frame as a new tab, and brings it to the front. */
  takeIn(handoff: PanelHandoff): void {
    this.adoptTab(handoff as PanelTabHandle);
  }

  /** The frame's current width and height in pixels. */
  frameSize(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  /** The document the frame is drawn in, which is another window's once the panel is taken out. */
  frameDocument(): Document {
    return this.draggablePanel().nativeElement.ownerDocument;
  }

  /** How many panels this frame holds as tabs. */
  panelCount(): number {
    return this.tabCount();
  }

  /**
   * Has a panel this frame holds seen: its tab in front, the frame unfolded and over the other panels,
   * and the column or the band it is docked in brought out where it was put away. A panel the frame
   * does not hold changes nothing but where the frame stands among the panels.
   */
  bringForward(panel: PanelService): void {
    const tab = this.tabOf(panel);
    const index = tab ? this.tabs().indexOf(tab) : -1;
    if (index >= 0 && index !== this.activeIndex()) this.selectTab(index);
    if (this.isMinimized()) this.toggleMinimize();
    const side = this.docking()?.spot.side;
    if (side) this.dock.unstow(side);
    this.draggable().bringForward();
  }

  /** The panels this frame holds, in the order their tabs stand. */
  heldPanels(): readonly PanelService[] {
    return this.tabs().map((tab) => tab.panel);
  }

  /** The panel whose tab is in front, or null for a frame holding none. */
  frontPanel(): PanelService | null {
    return this.tabs()[this.activeIndex()]?.panel ?? null;
  }

  /** Hands one panel this frame holds out, ready to be taken in by another frame. */
  handOver(panel: PanelService): PanelHandoff | null {
    return this.releaseTab(panel);
  }

  /**
   * Puts the tabs in the order given, those not named after them in the order they stood, and
   * brings one of them to the front. The front stays with the panel it showed where none is named,
   * or the one named is not held here: moving tabs never changes which panel is looked at.
   */
  arrangeTabs(order: readonly PanelService[], front: PanelService | null): void {
    const before = this.frontPanel();
    // Counted among the panels held: one named and not held here takes no place in the row.
    order
      .filter((panel) => this.heldPanels().includes(panel))
      .forEach((panel, to) => {
        const from = this.heldPanels().indexOf(panel);
        if (from !== to) this.held.move(from, to);
      });
    const shown = front && this.heldPanels().includes(front) ? front : before;
    const index = shown ? this.heldPanels().indexOf(shown) : -1;
    if (index < 0) return;
    // The panel shown before is only pointed at again where the tabs moved under it; another one
    // brought to the front is told it is looked at.
    if (shown === before) this.held.select(index);
    else this.selectTab(index);
  }

  /**
   * Whether the frame stands as it was placed and sized, or folded from that: neither filling the
   * window, nor shrunk to its content, nor grown to fit its content, nor on a narrow screen where
   * every panel fills the window. A frame that is not shows its panel in a way of the panel's own,
   * which standing it elsewhere would undo.
   */
  isAtRest(): boolean {
    return !this.isCompact() && !this.isFullScreen() && !this.isShrunk() && this.fit.sizeBefore === null;
  }

  /**
   * Where the frame stands and how large it is with nothing done to it: at the size it unfolds to,
   * is let out of the shrink to its content to, comes out of full screen to, and goes back to once
   * its content no longer asks for room. A docked frame stands where its column has it, unfolded.
   */
  restingBox(): PanelBox {
    if (this.isFullScreen()) {
      return { left: this.preLeft, top: this.preTop, width: this.preWidth, height: this.preHeight };
    }
    if (this.docking()) {
      return {
        left: this.left,
        top: this.top,
        width: this.width,
        height: this.isMinimized() ? this.preHeight : this.height,
      };
    }
    // Read off the element: dragging writes the corner straight onto it, past the panel's own numbers.
    const panel = this.draggablePanel().nativeElement;
    const written = { left: Number.parseFloat(panel.style.left), top: Number.parseFloat(panel.style.top) };
    const corner = {
      left: Number.isFinite(written.left) ? written.left : panel.offsetLeft,
      top: Number.isFinite(written.top) ? written.top : panel.offsetTop,
    };
    const sizeBefore = this.fit.sizeBefore;
    if (sizeBefore) return { ...corner, ...sizeBefore };
    return {
      ...corner,
      width: this.isShrunk() ? this.preWidth : this.width,
      height: this.isMinimized() || this.isShrunk() ? this.preHeight : this.height,
    };
  }

  /** How much of a column the panel in front wants, read as a signal (see `PanelService.roomWanted`). */
  roomWanted(): number {
    return this.activePanel().roomWanted();
  }

  /** Whether the frame is folded to its bar, read as a signal. */
  isFolded(): boolean {
    return this.isMinimized();
  }

  /**
   * How the frame stands floating: at the box it floats at (see `floatingBox`), folded or not, and
   * turned as it keeps, which a frame drawn upright in its column or filling the screen keeps too.
   */
  pose(): PanelPose {
    return { box: this.floatingBox(), folded: this.isMinimized(), rotation: this.rotationDegrees() };
  }

  /**
   * Stands a frame at rest (see `isAtRest`) at a box, folded to its bar or not, in front of the
   * other panels: no smaller than any panel it holds allows, and pulled back inside the window. It
   * is a size given from code, so no panel is told the reader resized it (see `PanelService.resized$`). A frame that
   * is not at rest is left exactly as it is. A frame that may be neither folded nor unfolded just
   * now, as one whose content needs a least size, stays as it is: unfolded, or folded and unmoved.
   * A docked frame comes off its column to stand there.
   */
  standAt(box: PanelBox, folded: boolean): void {
    if (!this.isAtRest()) return;
    if (this.docking()) this.dock.driver()?.undock(this, box);
    if (this.isMinimized()) this.toggleMinimize();
    // Folded still, it may not be unfolded just now, and a box written onto it would not be its bar.
    if (this.isMinimized()) return;

    const panel = this.draggablePanel().nativeElement;
    const held = this.heldPanels();
    const width = Math.max(this.minWidth, box.width, ...held.map((tab) => tab.minWidth));
    const height = Math.max(this.minHeight, box.height, ...held.map((tab) => tab.minHeight));
    // Kept inside the window by the numbers written, not by what is drawn of the frame: one just
    // opened is still flying in, drawn smaller than it will stand.
    const place = PanelService.clampPanelOptionToViewport(
      { left: box.left, top: box.top, width, height, rotationDegrees: this.drawnRotation() },
      this.panelService
    );
    this.applyPanelBox(panel, place.left ?? box.left, place.top ?? box.top, width, height);
    this.sizeVersion.update((version) => version + 1);
    if (folded && !this.activePanel().minimizeToContent) this.toggleMinimize();
    // The box was written straight onto the element, so the height it folds to is written there
    // too: the template writes a height only where it differs from the one it last wrote, and a
    // frame folded before it was stood here folds to that very height again.
    panel.style.height = `${this.height}px`;
    this.raise();
  }

  /**
   * Brings the frame in front of the other panels as it is, neither unfolding it nor changing its tab:
   * as an edge or a corner of it is taken hold of to resize it, too, which a press anywhere else on
   * it does through its `DraggableDirective`.
   */
  raise(): void {
    this.draggable().bringForward();
  }

  /** Where the frame stands among the panels, the higher the nearer the front. */
  stackOrder(): number {
    return Number(this.draggablePanel().nativeElement.style.zIndex) || 0;
  }

  /**
   * Stands the frame on the shelf its state puts it on among the panels, where it is not on it
   * already (see {@link PanelStacking.restack}).
   */
  restack(): void {
    this.stacking.restack();
  }

  /**
   * Docks the frame at a place of a column at a side of the screen, or under the panel docked at a
   * side where only the side is given, behind every panel that floats: unfolded, or folded to its bar
   * where `folded` asks and the panel beside it is not. A column as wide as the frame floats is
   * opened there where none stands. `before` is the box it stands at once it comes away again: its
   * box at rest where that is left out. Answers whether it docked: a frame that may not be docked
   * just now (see `mayDock`), or in a column that is full, stays as it is, and so does every frame
   * until the docking code is at hand (see `PanelDockService.load`).
   */
  dockAt(at: DockSide | DockPlace, before: PanelBox = this.restingBox(), folded = false): boolean {
    return this.dock.driver()?.dock(this, at, before, folded) ?? false;
  }

  /** Takes the frame off the side it is docked at, back to the box it stood at before, in front of the other panels. */
  undock(): void {
    const docking = this.docking();
    if (docking) this.dock.driver()?.undock(this, docking.before);
  }

  /**
   * Offers the frame's docking from a right click on its bar (see `buildDockContextMenu`): the way off
   * its edge while it is docked, and the edges it may be docked at while it floats, so that it is
   * docked and taken off again without being carried. What the bar holds that opens a menu of its
   * own keeps it. A guest is offered it too, as docking lays out this screen alone.
   */
  protected onTitleBarContextMenu(event: MouseEvent): void {
    if (event.defaultPrevented || !this.pointerDeviceService.isAllowedToOpenContextMenu) return;
    if (!this.docking() && !this.mayDock()) return;
    event.preventDefault();
    event.stopPropagation();
    this.openDockMenu({ ...this.pointerDeviceService.pointers[0] });
  }

  /**
   * Opens what may be done with the frame at a point (see `buildDockContextMenu`): from a right click
   * on its bar, or from the button on the head it is docked with, hung from that button. Docked, it
   * offers first what its head does not draw of the bar's buttons: those of whoever opened the panel,
   * as taking it out to a window of its own, and filling the screen; then moving it to another edge,
   * and taking it off its own. Floating, it offers the edges it may be docked at.
   */
  protected openDockMenu(at: { readonly x: number; readonly y: number }): void {
    this.dock.withDriver((driver) => {
      const docking = this.docking();
      const entries = buildDockContextMenu(
        {
          dockedAt: docking?.spot.side ?? null,
          sides: driver && this.mayDock() ? driver.markedSides() : [],
          dockAt: (side) => this.dockAt(side),
          undock: () => this.undock(),
          moveTo: (side) => docking && this.dockAt(side, docking.before),
          own: this.dockedOwnEntries(),
        },
        this.t
      );
      if (entries.length > 0) this.contextMenu.open(at, entries, undefined, { forGuests: true });
    });
  }

  /** What a docked frame's menu offers of the bar's buttons its head does not draw (see `openDockMenu`). */
  private dockedOwnEntries(): ContextMenuAction[] {
    const panel = this.activePanel();
    const controls = panel.panelControls().filter((control) => control.shown?.(panel) ?? true);
    return [
      ...controls.map((control) => ({ name: control.label, action: () => control.press(panel) })),
      { name: this.fullScreenTitle, action: () => this.toggleFullScreen(), enabled: !this.isMinimized() },
    ];
  }

  /** The box the frame floats at: the one it stood at before, for a frame docked at a side, and its box at rest otherwise. */
  private floatingBox(): PanelBox {
    return this.docking()?.before ?? this.restingBox();
  }

  /**
   * Stands a frame that has come off its column at a box: shrunk to its content at that corner where
   * its content asked to be, folded to its bar there where it was folded, and kept for later where it
   * fills the screen, which it comes out of to there. It is turned as it was turned before it was
   * docked, and kept inside the window as it is drawn so.
   */
  floatAt(box: PanelBox): void {
    if (this.isFullScreen()) {
      [this.preLeft, this.preTop, this.preWidth, this.preHeight] = [box.left, box.top, box.width, box.height];
      return;
    }
    const panel = this.draggablePanel().nativeElement;
    if (this.isShrunk()) {
      this.preWidth = box.width;
      this.preHeight = box.height;
      this.applyPanelBox(panel, box.left, box.top, SHRUNK_WIDTH_PX, box.height);
    } else if (this.isMinimized()) {
      this.preHeight = box.height;
      this.applyPanelBox(panel, box.left, box.top, box.width, this.titleBar().nativeElement.offsetHeight);
    } else {
      this.applyPanelBox(panel, box.left, box.top, box.width, box.height);
    }
    this.clampPanelToViewport(panel);
  }

  /**
   * Stands the frame's corner here, its box having changed under the pointer, and has the drag under
   * way, if any, carry it on from there.
   */
  regrab(left: number, top: number): void {
    const panel = this.draggablePanel().nativeElement;
    this.left = left;
    this.top = top;
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    this.draggable().regrab(left, top);
  }

  /** How large the frame is laid out on the page as it is drawn now, before it is turned; nothing for a page not laid out. */
  drawnSize(): PanelSize {
    const panel = this.draggablePanel().nativeElement;
    return { width: panel.offsetWidth, height: panel.offsetHeight };
  }

  /** Takes the frame down, along with whatever panels it still holds. */
  dismissFrame(): void {
    this.self?.destroy();
  }

  /** Whether the panels this frame holds, or any one of them carried out of it, may be docked at a side just now. */
  mayDock(): boolean {
    return this.holdsDockable() && this.dock.allowed() && !this.isFullScreen();
  }

  /** Takes hold of the frame; see {@link PanelFrameDrag.start}. */
  protected onFrameDragStart(event: MouseEvent | TouchEvent): void {
    this.drag.start(event);
  }

  /** Carries the frame on; see {@link PanelFrameDrag.move}. */
  protected onFrameDragMove(event: MouseEvent | TouchEvent): void {
    this.drag.move(event);
  }

  /** Forgets a drag of this frame that was given up, which lands the panel nowhere. */
  protected onFrameDragCancel(): void {
    this.drag.cancel();
  }

  /** Lands the frame where it was let go of; see {@link PanelFrameDrag.end}. */
  protected onFrameDragEnd(): void {
    this.drag.end();
  }

  /**
   * Whether the frame is showing a row of names, which it does only when it holds several.
   *
   * A narrow screen is no reason to put the names away: nothing but the row reaches the panels
   * behind the one in front, and a group carried onto a narrow screen -- or a window a reader
   * drew in -- would leave every panel but one shut behind a frame with no way into it.
   */
  readonly showsTabs = computed(() => this.tabs().length > 1 && !this.isMinimized() && !this.isShrunk());
  readonly tabLabels = computed(() => this.tabs().map((tab) => tab.panel.title));

  /** The names of the panels the frame holds, as a column or a band put away lists them (see `DockableFrame.panelNames`). */
  panelNames(): readonly string[] {
    return this.tabLabels();
  }

  /** Whether the frame stands in a column or a band put away, out of sight (see `PanelDockService.stowed`). */
  private readonly stowedAway = computed(() => {
    const side = this.docking()?.spot.side;
    return side !== undefined && this.dock.isStowed(side);
  });

  /** Closes the panel in the tab at `index`, as the tab's close button does; nothing for a bad index. */
  closeTabAt(index: number): void {
    const panel = this.tabs()[index]?.panel;
    if (panel) this.closeOnceLet([panel], () => panel.close());
  }

  /** A name taken hold of; see {@link PanelFrameDrag.tabGrabbed}. */
  protected onTabGrabbed(index: number): void {
    this.drag.tabGrabbed(index);
  }

  /** A name taken hold of carried on. */
  protected onTabDragged(at: { x: number; y: number }): void {
    this.drag.tabDragged(at);
  }

  /** Whatever became of the name, the drag is over: nothing should go on wearing the ring. */
  protected onTabReleased(): void {
    this.drag.tabReleased();
  }

  protected onTabMoved(move: { from: number; to: number }): void {
    const at = this.held.move(move.from, move.to);
    if (at !== null) this.selectTab(at);
  }

  /** A panel pulled out of the row; see {@link PanelFrameDrag.tabTakenOut}. */
  protected onTabTakenOut(taken: { index: number; x: number; y: number }): void {
    this.drag.tabTakenOut(taken);
  }

  /** Builds a panel into a place of its own in this frame. */
  openTab<T>(childComponent: Type<T>, panel: PanelService): ComponentRef<T> {
    const slot = this.slots().createComponent(PanelTabSlotComponent);
    const body = slot.instance.content().createComponent(childComponent);
    panel.setDefaultScrollablePanel(slot.instance.scrollable().nativeElement);
    this.holdTab({ panel, slot, body, box: null });
    return body;
  }

  /**
   * Takes a panel in from another frame, the ground it stands on and all.
   *
   * The panel takes on this frame's state (see `PanelService.isMinimized` and `isShrunk`): folded if
   * the frame is, and never shrunk to its content, since a frame holding several shows their names at
   * its full size. A frame shrunk to its content is let out first.
   */
  adoptTab(handle: PanelTabHandle): void {
    this.setShrunk(false);
    const restore = holdLiveState(handle.slot.instance.scrollable().nativeElement);
    this.slots().insert(handle.slot.hostView);
    handle.panel.attachTo(this);
    this.holdTab(handle);
    restore();
    afterNextRender({ read: restore }, { injector: this.injector });
  }

  /** Hands a panel out without taking it down. The frame stays, emptied, for the caller to end. */
  releaseTab(panel: PanelService): PanelTabHandle | null {
    const tab = this.tabOf(panel);
    if (!tab) return null;
    // The size it wants back is the frame's floating at rest, not the bar a folded frame is drawn as.
    const resting = this.floatingBox();
    const box = tab.box ?? { width: resting.width, height: resting.height };
    this.dropTab(tab);
    return { panel: tab.panel, slot: tab.slot, body: tab.body, box };
  }

  /** Puts one panel away. The frame goes with the last of them. */
  closeTab(panel: PanelService): void {
    const tab = this.tabOf(panel);
    if (!tab) {
      this.self?.destroy();
      return;
    }
    this.dropTab(tab);
    tab.body.destroy();
    tab.slot.destroy();
    if (this.tabs().length === 0) this.self?.destroy();
  }

  /** How many panels this frame holds as tabs. */
  tabCount(): number {
    return this.held.count();
  }

  /**
   * Brings the tab at `index` to the front; an index out of range does nothing.
   *
   * The panel's `activated$` is emitted after the next render, once it is showing, and only where
   * it still is the one in front by then: several tabs brought to the front in one go, as when
   * panels are gathered into a frame one after another, leave one showing, and a panel behind
   * another has nothing drawn to measure itself by.
   */
  selectTab(index: number): void {
    const shown = this.held.select(index);
    if (!shown) return;
    afterNextRender(
      {
        read: () => {
          if (this.frontPanel() === shown.panel) shown.panel.activated$.emit();
        },
      },
      { injector: this.injector }
    );
  }

  private tabOf(panel: PanelService): PanelTab | null {
    return this.held.find(panel);
  }

  private holdTab(handle: PanelTabHandle): void {
    this.selectTab(this.held.hold(handle));
  }

  private dropTab(tab: PanelTab): void {
    const before = this.frontPanel();
    const front = this.held.drop(tab);
    // Only a panel that comes to the front by it is told it is looked at.
    if (this.frontPanel() !== before) this.selectTab(front);
  }

  private scrollablePanel(): ElementRef<HTMLDivElement> | null {
    return this.tabs()[this.activeIndex()]?.slot.instance.scrollable() ?? null;
  }

  readonly titleInput = input('', { alias: 'title' });
  readonly leftInput = input(0, { alias: 'left' });
  readonly topInput = input(0, { alias: 'top' });
  readonly widthInput = input(100, { alias: 'width' });
  readonly heightInput = input(100, { alias: 'height' });
  readonly minWidthInput = input(100, { alias: 'minWidth' });
  readonly minHeightInput = input(PANEL_LEAST_HEIGHT_PX, { alias: 'minHeight' });
  readonly showTitle = input(true);
  readonly overflowVisible = input(false);

  constructor() {
    effect(() => {
      this.panelService.title = this.titleInput();
      this.panelService.left = this.leftInput();
      this.panelService.top = this.topInput();
      this.panelService.width = this.widthInput();
      this.panelService.height = this.heightInput();
      this.panelService.minWidth = this.minWidthInput();
      this.panelService.minHeight = this.minHeightInput();
    });
    this.panelService.shrinkRequest$.subscribe((shrunk) => {
      if (this.activePanel() === this.panelService) this.setShrunk(shrunk);
    }, this.destroyRef);
    this.panelService.resizeRequest$.subscribe((size) => {
      if (this.activePanel() === this.panelService) this.resizeTo(size);
    }, this.destroyRef);
    this.panelService.widenRequest$.subscribe((width) => {
      if (this.activePanel() === this.panelService) this.widenTo(width);
    }, this.destroyRef);
    effect(() => {
      const active = this.activeIndex();
      for (const [at, tab] of this.tabs().entries()) {
        tab.slot.setInput('padding', this.padding_);
        tab.slot.setInput('top', this.bodyTop());
        tab.slot.setInput('inBand', this.dockHead()?.inBand ?? false);
        tab.slot.setInput('overflowVisible', this.overflowVisible());
        tab.slot.setInput('contentMinimized', this.contentMinimized);
        tab.slot.setInput('collapsed', this.bodyCollapsed());
        tab.slot.setInput('active', at === active);
        tab.slot.setInput('fillsScreen', this.isCompact());
        tab.slot.setInput('risenTo', this.risen() ? `calc(100dvh - ${this.keyboardInset()}px - 3rem - 2.75rem)` : null);
      }
    });
    afterNextRender({
      write: () => {
        const ground = this.scrollablePanel();
        if (ground) this.panelService.setDefaultScrollablePanel(ground.nativeElement);
        this.clampPanelToViewport(this.draggablePanel().nativeElement);
        if (this.panelService.leastSize) this.fit.watchLeastSize();
      },
    });
    afterNextRender({
      read: () => {
        this.destroyRef.onDestroy(this.panelDrag.register(this));
      },
    });
    this.destroyRef.onDestroy(this.dock.register(this));
    effect(() => {
      const load = this.loadChatPortrait;
      if (!load || !this.activePanel().chatTab || this.chatPortraitComponent()) return;
      load().then(
        (portrait) => this.chatPortraitComponent.set(portrait),
        () => undefined
      );
    });
    effect(() => this.dock.driver()?.follow(this));
    effect(() => this.restack());
    effect((onCleanup) => {
      this.dock.tableRange();
      if (this.docking() || this.isFullScreen() || this.isCompact()) return;
      const pending = afterNextRender({ write: () => this.fence.keepToTable() }, { injector: this.injector });
      onCleanup(() => pending.destroy());
    });
  }

  /**
   * The size the frame is drawn at while it floats, held to the room the table's part of the screen
   * leaves it; see {@link PanelTableFence.sizeInRoom}.
   */
  protected sizeInRoom(): ViewSize | null {
    return this.fence.sizeInRoom();
  }

  /** The title of the frame's own panel, shown in the title bar when it is the one in front. */
  get title(): string {
    return this.panelService.title;
  }
  set title(title: string) {
    this.panelService.title = title;
  }
  /** The panel's left position in pixels, as recorded on its panel service. */
  get left() {
    return this.panelService.left;
  }
  set left(left: number) {
    this.panelService.left = left;
  }
  /** The panel's top position in pixels, as recorded on its panel service. */
  get top() {
    return this.panelService.top;
  }
  set top(top: number) {
    this.panelService.top = top;
  }
  /** Bumped when the size is written from outside a template binding, so the panel redraws. */
  private readonly sizeVersion = signal(0);

  /** The panel's width in pixels; tracked, so the frame redraws when it is resized from code. */
  get width() {
    this.sizeVersion();
    return this.panelService.width;
  }
  set width(width: number) {
    this.panelService.width = width;
  }
  /** The panel's height in pixels; tracked, so the frame redraws when it is resized from code. */
  get height() {
    this.sizeVersion();
    return this.panelService.height;
  }
  set height(height: number) {
    this.panelService.height = height;
  }
  /** The narrowest the reader may resize the panel to, in pixels. */
  get minWidth() {
    return this.panelService.minWidth;
  }
  set minWidth(minWidth: number) {
    this.panelService.minWidth = minWidth;
  }
  /** The shortest the reader may resize the panel to, in pixels. */
  get minHeight() {
    return this.panelService.minHeight;
  }
  set minHeight(minHeight: number) {
    this.panelService.minHeight = minHeight;
  }

  private preLeft: number = 0;
  private preTop: number = 0;
  private preWidth: number = 100;
  private preHeight: number = 100;

  readonly isFullScreen = signal(false);
  /**
   * Whether the frame is folded to its bar, which every panel it holds reads as its own (see
   * `PanelService.isMinimized`). A frame docked alone in its column is never folded, so one folded
   * beside another unfolds as the other leaves, and fills the column; one docked in a band at the top
   * or the bottom may be folded alone, and leaves the table the rest.
   */
  readonly isMinimized = linkedSignal<boolean, boolean>({
    source: this.dockedAlone,
    computation: (alone, previous) => !alone && (previous?.value ?? false),
  });
  /** The turn button is part of the flat-screen work, so it waits to be asked for. */
  readonly showsRotation = computed(() => this.tabletop.display().panelRotationEnabled);

  readonly rotationDegrees = signal<PanelRotationDegrees>(0);

  /**
   * The quarter-turn the frame is drawn at: its own while it floats, and upright while it is docked,
   * where its column has it stand. The turn itself is kept, so the frame is drawn turned again
   * however it comes off its column.
   */
  readonly drawnRotation = computed<PanelRotationDegrees>(() => (this.docking() ? 0 : this.rotationDegrees()));

  /** Sets the quarter-turn the panel opens at, before the reader turns it. */
  setInitialRotation(degrees: PanelRotationDegrees): void {
    this.rotationDegrees.set(degrees);
  }

  /** The translated label for the button that turns the panel a quarter clockwise. */
  get rotate90Title(): string {
    return this.t('ui.panel.rotate90');
  }

  /** The translated label for the button that folds the panel down to its title bar. */
  get minimizeTitle(): string {
    return this.t('ui.panel.minimize');
  }

  /** The translated label for the button that opens a folded panel back out. */
  get restoreTitle(): string {
    return this.t('ui.panel.restore');
  }

  /** The translated label for the full-screen button, which says it brings the panel back once full screen. */
  get fullScreenTitle(): string {
    return this.t(this.isFullScreen() ? 'ui.panel.restore' : 'ui.panel.fullScreen');
  }

  /** The translated label for the button that closes the panel. */
  get closeTitle(): string {
    return this.t('ui.panel.close');
  }

  /** Whether the panel is drawn turned a quarter either way, so its width runs up the screen. */
  get isSideways(): boolean {
    return this.drawnRotation() === 90 || this.drawnRotation() === 270;
  }

  /**
   * Whether the panel is shrunk to its content: as narrow as what it holds, its box off, apart
   * from being folded to its bar. Every panel the frame holds reads it as its own (see
   * `PanelService.isShrunk`).
   */
  readonly isShrunk = signal(false);

  /**
   * Whether the frame is drawn shrunk to its content: shrunk, and floating. Docked, it fills the
   * place its column has for it, and its content shows itself shrunk within that.
   */
  private readonly drawnShrunk = computed(() => this.isShrunk() && !this.docking());

  /** Whether the panel is drawn shrunk to its content; the name the template and the tabs know it by. */
  get contentMinimized(): boolean {
    return this.drawnShrunk();
  }

  /** Folded away with the frame, whichever tab is in front of it. */
  private readonly bodyCollapsed = computed(() => this.isMinimized());

  /** Whether the panel was opened without a frame: no title bar, no resizing, no pointer hits. */
  get frameless(): boolean {
    return this.panelService.frameless;
  }

  /** The pictures the skin papers a panel with, underneath first. */
  protected readonly skinLayers = inject(SkinService).panelLayers;

  /** Wearing no box of its own: shrunk to its content, asked to play without a frame, or gone ghost. */
  get unboxed(): boolean {
    return this.contentMinimized || this.frameless || this.panelService.isGhost();
  }

  /** A ghost keeps its buttons: they are the only thing left to take hold of it by. */
  get isGhost(): boolean {
    return this.panelService.isGhost();
  }

  /** Whether the title bar is drawn: asked for, and the panel is not frameless. */
  get showsTitleBar(): boolean {
    return this.showTitle() && !this.frameless;
  }

  protected readonly portraitDispByMouse = signal(true);

  private readonly loadChatPortrait = inject(CHAT_PORTRAIT_LOADER);
  /** The portraits a chat panel shows over its log, once fetched; null until then. */
  protected readonly chatPortraitComponent = signal<Type<unknown> | null>(null);
  protected readonly cardStackListComponent = inject(CARD_STACK_LIST_COMPONENT);

  /** Whether something is being dragged anywhere, during which the panel lets the pointer through. */
  get isPointerDragging(): boolean {
    return this.pointerDeviceService.isDragging;
  }

  private self: { destroy: () => void } | null = null;

  /** Hands the frame its own component reference, which is what closing it destroys. */
  claimSelf(self: { destroy: () => void }): void {
    this.self = self;
  }

  /** Shows the chat portrait strip when the pointer enters the panel and hides it when it leaves. */
  showPortrait(flag: boolean) {
    this.portraitDispByMouse.set(flag);
  }

  /** Grows the panel to a size its content asked for, or gives back the one it had; see {@link PanelContentFit.resizeTo}. */
  resizeTo(size: { width: number; height: number } | null): void {
    this.fit.resizeTo(size);
  }

  /** Widens the panel to a width its content asked for; see {@link PanelContentFit.widenTo}. */
  widenTo(width: number | null): void {
    this.fit.widenTo(width);
  }

  /**
   * Minimizes the panel, or restores it, from the title bar button.
   *
   * It folds to its bar, as every panel does. A panel shrunk to its content is let out again
   * instead, and one that asked for it shrinks to its content rather than folding. Does nothing
   * in full screen, while the content needs a least size, or for an unfolded frame that may not be
   * folded where it is docked (see `foldable`).
   */
  toggleMinimize() {
    if (this.isFullScreen()) return;
    if (this.panelService.leastSize?.()) return;
    if (!this.isMinimized() && !this.foldable()) return;

    if (this.isShrunk()) {
      this.setShrunk(false);
      return;
    }
    if (!this.isMinimized() && this.activePanel().minimizeToContent) {
      this.setShrunk(true);
      return;
    }

    if (this.isMinimized()) {
      this.isMinimized.set(false);
      this.height = this.preHeight;
    } else {
      this.preHeight = this.fence.leftSize().height;
      this.isMinimized.set(true);
      this.height = this.titleBar().nativeElement.offsetHeight;
    }
  }

  /**
   * Shrinks the panel to its content, or lets it out to the size it had.
   *
   * The content asks for it with `shrinkRequest$`, as a way of showing itself; it is apart from
   * minimising. A folded panel is unfolded first. Does nothing in full screen. A docked panel keeps
   * the place its column gives it, and only its content is told it is shrunk or let out, to show
   * itself so there; it is drawn shrunk once it comes off its column.
   */
  setShrunk(shrunk: boolean): void {
    if (shrunk === this.isShrunk() || this.isFullScreen()) return;
    if (this.docking()) {
      this.isShrunk.set(shrunk);
      return;
    }
    const unfolded = shrunk && this.isMinimized();
    if (unfolded) this.toggleMinimize();

    if (shrunk) {
      const asLeft = this.fence.leftSize();
      this.preWidth = asLeft.width;
      this.preHeight = unfolded ? this.height : asLeft.height;
      this.width = SHRUNK_WIDTH_PX;
    } else {
      this.width = this.preWidth;
      this.height = this.preHeight;
    }
    this.isShrunk.set(shrunk);
  }

  /**
   * Fills the window with the panel, or returns it to the place and size it had: a docked panel to
   * where its column has it, which it keeps meanwhile.
   *
   * Does nothing while minimized. A sideways panel fills the window along its turned axes.
   */
  toggleFullScreen() {
    if (this.isMinimized() || this.drawnShrunk()) return;

    const panel = this.draggablePanel().nativeElement;
    const asLeft = this.fence.leftSize();
    this.isFullScreen.update((fullScreen) => !fullScreen);

    if (this.isFullScreen()) {
      this.preLeft = panel.offsetLeft;
      this.preTop = panel.offsetTop;
      this.preWidth = asLeft.width;
      this.preHeight = asLeft.height;

      this.applyFullScreenLayout(panel);
    } else if (this.docking()) {
      this.dock.driver()?.draw(this);
    } else {
      this.applyPanelBox(panel, this.preLeft, this.preTop, this.preWidth, this.preHeight);
      this.clampPanelToViewport(panel);
    }
  }

  /**
   * Turns the panel a quarter clockwise from the title bar button, keeping it inside the window.
   *
   * Does nothing on a narrow screen, nor for a docked panel, which stands upright in its column.
   */
  rotatePanelClockwise(): void {
    if (this.isCompact() || this.docking()) return;

    const next = ((this.rotationDegrees() + 90) % 360) as PanelRotationDegrees;
    const panel = this.draggablePanel().nativeElement;
    this.rotationDegrees.set(next);

    // Written straight onto the element so the measurement below reads the new orientation,
    // rather than the one Angular has yet to paint.
    panel.style.rotate = `${next}deg`;
    if (this.isFullScreen()) {
      this.applyFullScreenLayout(panel);
    } else {
      this.clampPanelToViewport(panel);
    }
  }

  /**
   * Records the place and size the reader resized the panel to, pulls it back inside the window and
   * in to the table's part of it, tells the panel in front its new size, and has where it stands
   * remembered for its panels (see `ScreenPlacesService.noteSettled`). A side the room the table
   * leaves it draws shorter (see `sizeInRoom`) and the reader did not drag keeps the size it was left.
   * The size is the reader's from then on: one the content had the panel grow from is not given back
   * over it.
   */
  onPanelResizeEnd(): void {
    const panel = this.draggablePanel().nativeElement;
    const held = this.fence.sizeInRoom();
    this.fit.forgetSizeBefore();
    this.left = panel.offsetLeft;
    this.top = panel.offsetTop;
    if (!held || panel.offsetWidth !== held.width) this.width = panel.offsetWidth;
    if (!held || panel.offsetHeight !== held.height) this.height = panel.offsetHeight;
    this.clampPanelToViewport(panel);
    this.fence.keepToTable();
    this.activePanel().resized$.emit({ width: this.width, height: this.height });
    this.places.noteSettled(this);
  }

  private applyFullScreenLayout(panel: HTMLElement): void {
    const box = fullScreenBox(viewSizeOf(panel), this.isSideways);
    this.applyPanelBox(panel, box.left, box.top, box.width, box.height);
  }

  /**
   * Writes a box straight onto the frame's element, turned as the frame is drawn (see
   * `drawnRotation`), and down as the frame's own numbers: what is measured of the frame next reads
   * it as it stands, before the template has drawn it again.
   */
  applyPanelBox(panel: HTMLElement, left: number, top: number, width: number, height: number): void {
    this.left = left;
    this.top = top;
    this.width = width;
    this.height = height;
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    panel.style.width = `${width}px`;
    panel.style.height = `${height}px`;
    panel.style.rotate = `${this.drawnRotation()}deg`;
  }

  /**
   * Pulls the panel back inside the window it stands in.
   *
   * That window is not always the main one: a panel opened from a panel in a window of its own
   * is put up there, at a place worked out from the pointer in the main window.
   */
  private clampPanelToViewport(panel: HTMLElement): void {
    const shift = viewportShift(panel.getBoundingClientRect(), viewSizeOf(panel));
    if (shift.x === 0 && shift.y === 0) return;
    this.left = panel.offsetLeft + shift.x;
    this.top = panel.offsetTop + shift.y;
    panel.style.left = `${this.left}px`;
    panel.style.top = `${this.top}px`;
  }

  /** Where the title bar leaves off, which is where a row of names goes: under the head of a docked frame. */
  protected barBottom(): string {
    if (!this.showsTitleBar) return '0';
    if (this.isCompact()) return this.risen() ? '2.75rem' : 'calc(2.75rem + env(safe-area-inset-top))';
    if (this.dockHead()) return `${DOCK_TOOL_HEAD_PX}px`;
    return '28px';
  }

  /**
   * How far down the body starts: under the bar, and under the names when there are any.
   *
   * Worked out from where the bar ends rather than written down as a number, since on a narrow
   * screen the bar is taller and stands clear of whatever the phone keeps at the top of it. A
   * number put the body over the names, and the names are the only way to the panels behind.
   */
  private bodyTop(): string {
    if (!this.showsTabs()) return this.barBottom();
    return `calc(${this.barBottom()} + ${TAB_STRIP_HEIGHT_PX}px)`;
  }

  /**
   * The padding around each tab's body: none for a cut-in, nor for a content that runs to the edges
   * (see `PanelService.flush` and `flushWhenDocked`), eight pixels otherwise.
   */
  get padding_(): string {
    if (this.panelService.isCutIn || this.activePanel().flush()) return '0px';
    if (this.dockHead() && this.activePanel().flushWhenDocked()) return '0px';
    return '8px';
  }

  /**
   * Closes the frame from its close button.
   *
   * A frame holding tabs goes with all of them; one with none closes its own panel.
   */
  close() {
    const tabs = this.tabs();
    if (tabs.length > 0) {
      this.closeOnceLet(
        tabs.map(({ panel }) => panel),
        () => this.self?.destroy()
      );
    } else {
      this.closeOnceLet([this.panelService], () => this.panelService.close());
    }
  }

  /** Closes panels at once, or, where any of them asks first (see `PanelService.mayClose`), once each has let it. */
  private closeOnceLet(panels: readonly PanelService[], close: () => void): void {
    const asking = panels.flatMap(({ mayClose }) => (mayClose ? [mayClose] : []));
    if (asking.length < 1) return close();
    void (async () => {
      for (const mayClose of asking) if (!(await mayClose())) return;
      close();
    })();
  }
}
