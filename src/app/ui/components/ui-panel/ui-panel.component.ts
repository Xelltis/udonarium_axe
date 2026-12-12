import { DOCUMENT, NgClass, NgComponentOutlet } from '@angular/common';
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
  untracked,
  viewChild,
  ViewContainerRef,
} from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { TabletopDisplayService } from '@axe/application/tabletop/tabletop-display.service';
import { type ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { KeyboardInsetService } from '@axe/application/ui/keyboard-inset.service';
import { CARD_STACK_LIST_COMPONENT, CHAT_PORTRAIT_COMPONENT } from '@axe/application/ui/overlay-components';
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
import { PanelDropZone, pointerOf, tearOffBox } from '@axe/application/ui/panel-drag-helpers';
import { PanelTransparencyService } from '@axe/application/ui/panel-transparency.service';
import { ScreenPlacesService } from '@axe/application/ui/screen-places.service';
import { SkinService } from '@axe/application/ui/skin.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { isDomNode, viewSizeOf } from '@axe/core/util/dom-node';
import { observeSize } from '@axe/core/util/observe-size';
import { panelCommandOf } from '@axe/domain/ui/menu-command';
import {
  DOCK_TOOL_HEAD_PX,
  type DockPlace,
  type DockSide,
  isDockBand,
  type PanelDocking,
} from '@axe/domain/ui/panel-dock';
import { samePanelPlace } from '@axe/domain/ui/panel-places';
import { DockedToolHeadComponent } from '@axe/ui/components/docked-tool-head/docked-tool-head.component';
import { holdLiveState } from '@axe/ui/components/ui-panel/live-state';
import { PanelBarButtonComponent } from '@axe/ui/components/ui-panel/panel-bar-button.component';
import {
  dockedFence,
  fenceBelowToolbars,
  fenceShift,
  fullScreenBox,
  grownCorner,
  leastSizeCorrection,
  sizeWithinRoom,
  viewportShift,
  type ViewSize,
} from '@axe/ui/components/ui-panel/panel-geometry';
import { PanelTabSlotComponent } from '@axe/ui/components/ui-panel/panel-tab-slot.component';
import { PanelTabStripComponent } from '@axe/ui/components/ui-panel/panel-tab-strip.component';
import {
  PanelTab,
  PanelTabHandle,
  PanelTabsFrame,
  PanelTabsHolder,
} from '@axe/ui/components/ui-panel/panel-tabs-holder';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { ResizableDirective } from '@axe/ui/directives/resizable.directive';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { buildDockContextMenu } from '@axe/ui/dock-context-menu';
import { TableToolSpread } from '@axe/ui/table-tool-spread';
import { Z_DOCKED_PANEL, Z_FILLED_PANEL } from '@axe/ui/z-layers';

const PANEL_FLOOR_OPACITY = 0.25;

/** What a docked frame is taken hold of by: its title bar alone, which pulls it off its column. */
const DOCKED_HANDLE = '[data-testid="panel-titlebar"]';

/** The mark a docked panel's head wears where no command opens the panel, as a sheet: a window. */
const DOCKED_PANEL_ICON = 'web_asset';

/** How tall the row of names is, which the strip itself is drawn at (`h-7`). */
const TAB_STRIP_HEIGHT_PX = 28;

/** How wide a panel is when it is shrunk to its title. */
const SHRUNK_WIDTH_PX = 128;

/** How far below a toolbar floating over its bar a frame is drawn, in px. */
const TOOLBAR_GAP_PX = 8;

/** Tells one frame from another while a panel is dragged between them. */
let framesOpened = 0;

/**
 * Where a frame is drawn among what stands over the table: among the panels that float, numbered as
 * they are brought forward; lifted among them over the toolbars, the bands and the menu while it
 * fills the screen, docked or not; or kept out of that numbering on a layer of its own, as one
 * whatever opened it asked for, or the layer of docked panels, at a number there.
 */
type PanelStand =
  { readonly shelf: 'stacked' | 'filled' } | { readonly shelf: 'kept'; readonly layer: number; readonly at: number };

/** Whether a frame stands the same in both. */
function sameStand(a: PanelStand, b: PanelStand): boolean {
  if (a.shelf !== 'kept' || b.shelf !== 'kept') return a.shelf === b.shelf;
  return a.layer === b.layer && a.at === b.at;
}

export type { PanelTabHandle } from '@axe/ui/components/ui-panel/panel-tabs-holder';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'ui-panel',
  templateUrl: './ui-panel.component.html',
  host: { class: 'block' },
  providers: [PanelService],
  imports: [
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
  private readonly tabletopDisplay = inject(TabletopDisplayService);
  private readonly panelTransparency = inject(PanelTransparencyService);
  private readonly panelDrag = inject(PanelDragService);
  private readonly dock = inject(PanelDockService);
  private readonly places = inject(ScreenPlacesService);
  private readonly contextMenu = inject(ContextMenuService);
  private readonly document = inject(DOCUMENT);
  private readonly toolSpread = inject(TableToolSpread);

  /**
   * Where the frame stood before it was drawn in to the table's part of the screen (see
   * `keepToTable`), to go back to once it may; null while it stands where it was put.
   */
  private stoodOffTable: { left: number; top: number } | null = null;
  /** Where the frame was last drawn in to, to tell it from where something has moved it since. */
  private drawnInAt: { left: number; top: number } | null = null;
  /**
   * How much room the table's part of the screen leaves the frame, below any toolbar over its bar, as
   * it was last drawn in to it (see `keepToTable`); null until it first is.
   */
  private readonly tableRoom = signal<ViewSize | null>(null);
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

  /** Where the bar was taken hold of for the drag under way, for a frame docked as it began; null otherwise. */
  private grip: { x: number; y: number } | null = null;

  /** The box the frame floated at as the drag under way began, which it comes back to once docked by it. */
  private dragFrom: PanelBox | null = null;

  /** The box the frame stood at as it was taken hold of, anywhere on it, to tell a move from a press. */
  private grabbedAt: PanelBox | null = null;

  readonly frameKey = `panel-${(framesOpened += 1)}`;
  /** Whether a panel let go of now would join this frame. */
  protected readonly isDropTarget = computed(() => this.panelDrag.target()?.frameKey === this.frameKey);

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
    return !this.isCompact() && !this.isFullScreen() && !this.isShrunk() && this.sizeBeforeFit === null;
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
    if (this.sizeBeforeFit) return { ...corner, ...this.sizeBeforeFit };
    return {
      ...corner,
      width: this.isShrunk() ? this.preWidth : this.width,
      height: this.isMinimized() || this.isShrunk() ? this.preHeight : this.height,
    };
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

  /** Where the frame is drawn among the panels, as its state puts it (see `restack`). */
  private readonly stand = computed<PanelStand>(
    () => {
      const filled = this.isFullScreen() || this.isCompact();
      const layer = this.layer();
      if (layer > 0) return { shelf: 'kept', layer, at: filled ? Math.max(layer, Z_FILLED_PANEL) : layer };
      if (filled) return { shelf: 'filled' };
      if (this.docking()) return { shelf: 'kept', layer: Z_DOCKED_PANEL, at: Z_DOCKED_PANEL };
      return { shelf: 'stacked' };
    },
    { equal: sameStand }
  );

  /** Where the frame was last stood (see `restack`); null before it first was. */
  private stackedOn: PanelStand | null = null;

  /**
   * Stands the frame on the shelf its state puts it on, where it is not on it already: the one place
   * that decides where the frame stands among the panels, followed as it fills the screen and stops,
   * is docked and comes off, and as the screen narrows and widens. The numbers are written by the
   * frame's `DraggableDirective`, which numbers the panels that float from one.
   *
   * A frame filling the screen, docked or not, is lifted among the panels that float to stand over the
   * toolbars and the menu, and a panel brought forward meanwhile stands in front of it. Once it stops,
   * one that floats goes back to where it stood among them, and one docked to the layer of docked
   * panels, the rest of them numbered from one again in the order they stand. One that comes off its
   * column is brought in front of them. A frame on a layer of its own is kept on it, filling the
   * screen or not, and left out of their numbering: filling the screen, it stands over the toolbars
   * and the menu as well, and never under the layer it was opened on, as over a modal.
   */
  restack(): void {
    const stand = this.stand();
    const from = this.stackedOn;
    if (from && sameStand(stand, from)) return;
    this.stackedOn = stand;
    untracked(() => this.standOn(stand, from));
  }

  private standOn(stand: PanelStand, from: PanelStand | null): void {
    const draggable = this.draggable();
    if (stand.shelf === 'kept') draggable.keepOn(stand.layer, stand.at);
    else if (stand.shelf === 'filled') draggable.lift(Z_FILLED_PANEL);
    else if (from !== null) draggable.standInStack();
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

  /**
   * A panel is folded into another, or docked at a side, by its bar; taking hold of its middle only
   * moves it. A docked frame is taken hold of by its bar alone, and stays where it is docked until
   * its bar is drawn far enough to pull it off.
   */
  protected onFrameDragStart(event: MouseEvent | TouchEvent): void {
    this.grabbedAt = this.docking() ? null : this.restingBox();
    const from = event.target;
    if (!isDomNode(from) || !this.titleBar().nativeElement.contains(from)) return;
    if (this.isCompact() || !this.activePanel().isTabbable) return;
    const docking = this.docking();
    this.grip = docking ? pointerOf(event) : null;
    this.dragFrom = docking?.before ?? this.restingBox();
    this.panelDrag.begin(this, () => this.floatingBox(), pointerOf(event) ?? undefined);
  }

  /**
   * Carries the frame on: a docked one is pulled off its column once its bar is drawn far enough from
   * where it was taken hold of (see `PanelDockDriver.pullOff`), and drawn back where it is docked
   * short of that; one that floats is told where it would land.
   */
  protected onFrameDragMove(event: MouseEvent | TouchEvent): void {
    const at = pointerOf(event);
    if (!at) return;
    if (this.docking()) this.dock.driver()?.pullOff(this, this.grip ?? at, at);
    if (!this.docking()) this.panelDrag.move(at.x, at.y);
  }

  /** Forgets a drag of this frame that was given up, which lands the panel nowhere. */
  protected onFrameDragCancel(): void {
    if (this.panelDrag.held()?.frameKey === this.frameKey) this.panelDrag.cancel();
    this.endDrag();
  }

  /**
   * Lands the frame where it was let go of: in the frame whose bar it was dropped on, or the panel
   * docked where it was let go of near an edge, or docked at the place of the column it was let go
   * of beside. A frame still docked stays where it is docked. One left floating takes the corner the
   * drag wrote onto it as its own and is drawn in to the table from there (see `keepToTable`), and
   * one left somewhere new has where it stands remembered for its panels (see
   * `ScreenPlacesService.noteSettled`).
   */
  protected onFrameDragEnd(): void {
    const landing = this.panelDrag.end();
    const from = this.dragFrom;
    const grabbed = this.grabbedAt;
    this.endDrag();
    if (this.docking()) return;
    if (landing.frame && landing.frame !== (this as PanelDropFrame)) {
      for (const handoff of this.handOverAll()) landing.frame.takeIn(handoff);
      this.dismissFrame();
      return;
    }
    if (landing.dock) {
      this.dockAt(landing.dock, from ?? undefined);
      return;
    }
    const dropped = this.restingBox();
    this.left = dropped.left;
    this.top = dropped.top;
    this.keepToTable();
    if (grabbed && !samePanelPlace(grabbed, this.restingBox())) this.places.noteSettled(this);
  }

  /** Forgets where the drag under way began, and draws a frame still docked back where it is docked. */
  private endDrag(): void {
    this.grip = null;
    this.dragFrom = null;
    this.grabbedAt = null;
    if (this.docking()) this.dock.driver()?.draw(this);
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
    this.tabs()[index]?.panel.close();
  }

  /**
   * A name taken hold of: from here it may land on another frame, docked at a side, or on nothing at
   * all, carried at the size it stands at once out of the row. The name of a panel in a window of its
   * own is only moved along the row (see `onTabTakenOut`), so nothing there is offered to land on.
   */
  protected onTabGrabbed(index: number): void {
    if (this.tabs()[index]?.panel.windowed()) return;
    this.panelDrag.begin(this, () => this.tabs()[index]?.box ?? this.floatingBox());
  }

  protected onTabDragged(at: { x: number; y: number }): void {
    this.panelDrag.move(at.x, at.y);
  }

  /** Whatever became of the name, the drag is over: nothing should go on wearing the ring. */
  protected onTabReleased(): void {
    this.panelDrag.cancel();
  }

  protected onTabMoved(move: { from: number; to: number }): void {
    const at = this.held.move(move.from, move.to);
    if (at !== null) this.selectTab(at);
  }

  /**
   * A panel pulled out of the row: into whatever frame it was dropped on, or into one of its own,
   * docked at the place of the column it was let go of beside.
   *
   * It stands at the size it had when it was folded in rather than at the size of the group,
   * or a panel pulled out of a large frame would come away enormous. Its frame is turned as the one
   * it was pulled out of keeps, as a panel always stands turned as its frame is, and holds its bar
   * under the pointer where the turn carries it; docked, it is drawn upright and keeps the turn.
   *
   * A panel in a window of its own stays in the frame it stands in there: that frame is its place in
   * the window, and the frames and sides it could land on are the table's, in another window. It goes
   * back to the table when the window is shut.
   */
  protected onTabTakenOut(taken: { index: number; x: number; y: number }): void {
    const landing = this.panelDrag.end();
    const tab = this.tabs()[taken.index];
    if (!tab || tab.panel.windowed()) return;
    const handle = this.releaseTab(tab.panel);
    if (!handle) return;

    if (landing.frame && landing.frame !== (this as PanelDropFrame)) {
      landing.frame.takeIn(handle);
    } else {
      const box = handle.box ?? { width: this.width, height: this.height };
      const rotationDegrees = this.rotationDegrees();
      const screen = viewSizeOf(this.draggablePanel().nativeElement);
      const at = tearOffBox(taken, box, screen, rotationDegrees);
      const own = { left: at.left, top: at.top, width: box.width, height: box.height };
      const frame = this.panelService.openFrame({ ...own, rotationDegrees });
      frame.takeIn(handle);
      if (landing.dock) frame.dockAt(landing.dock, own);
    }
    if (this.tabCount() === 0) this.dismissFrame();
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
        if (this.panelService.leastSize) this.watchLeastSize();
      },
    });
    afterNextRender({
      read: () => {
        this.destroyRef.onDestroy(this.panelDrag.register(this));
        this.destroyRef.onDestroy(this.toolSpread.watchPanel(this.draggablePanel().nativeElement));
      },
    });
    this.destroyRef.onDestroy(this.dock.register(this));
    effect(() => this.dock.driver()?.follow(this));
    effect(() => this.restack());
    effect((onCleanup) => {
      this.dock.tableRange();
      this.toolSpread.toolbars();
      if (this.docking() || this.isFullScreen() || this.isCompact()) return;
      const pending = afterNextRender({ write: () => this.keepToTable() }, { injector: this.injector });
      onCleanup(() => pending.destroy());
    });
  }

  /**
   * Draws a floating frame in to the table's part of the screen, off the columns and the bands
   * docked at its edges (see `dockedFence`), and down below a toolbar floating over its bar where it
   * is drawn in (see `fenceBelowToolbars`), as it opens, as it is let go of, and as what is docked
   * changes, and draws it back where it stood once they leave it room there, unless something has
   * moved it from where it was drawn in the meantime. A frame wider or taller than the room left it is
   * drawn as wide or as tall as the room, and as large as it was left once the room comes back (see
   * `sizeInRoom`). It is measured as it is laid out, by the numbers written for it where nothing is,
   * and not as it is drawn: one just opened is still flying in, drawn smaller than it will stand. A
   * frame docked, filling the screen or standing in a window of its own is left alone, and so is one
   * a hand holds, which is drawn where the hand carries it until it is let go of.
   */
  private keepToTable(): void {
    if (this.docking() || this.isFullScreen() || this.isCompact() || this.grabbedAt) return;
    const panel = this.draggablePanel().nativeElement;
    if (panel.ownerDocument !== this.document) return;
    const now = { left: this.left, top: this.top };
    const drawnIn = this.drawnInAt;
    if (!drawnIn || drawnIn.left !== now.left || drawnIn.top !== now.top) this.stoodOffTable = null;
    const from = this.stoodOffTable ?? now;
    const laidOut = () => {
      const laidWidth = panel.offsetWidth || this.width;
      const laidHeight = panel.offsetHeight || this.height;
      const width = this.isSideways ? laidHeight : laidWidth;
      const height = this.isSideways ? laidWidth : laidHeight;
      const left = from.left + (laidWidth - width) / 2;
      const top = from.top + (laidHeight - height) / 2;
      return { left, top, right: left + width, bottom: top + height, width, height };
    };
    const before = laidOut();
    const range = this.dock.tableRange();
    const fence = fenceBelowToolbars(
      before,
      dockedFence(range, this.dock.columns()),
      this.toolSpread.toolbars(),
      TOOLBAR_GAP_PX
    );
    this.tableRoom.set({ width: range.width, height: range.bottom - Math.max(range.top, fence.top) });
    const held = this.sizeInRoom();
    if (held && !this.contentMinimized) {
      panel.style.width = `${held.width}px`;
      panel.style.height = `${held.height}px`;
    }
    const shift = fenceShift(laidOut(), fence);
    const to = { left: from.left + shift.x, top: from.top + shift.y };
    const drawnBack = shift.x === 0 && shift.y === 0;
    this.stoodOffTable = drawnBack ? null : from;
    this.drawnInAt = drawnBack ? null : to;
    if (to.left === now.left && to.top === now.top) return;
    this.left = to.left;
    this.top = to.top;
    panel.style.left = `${to.left}px`;
    panel.style.top = `${to.top}px`;
  }

  /**
   * The size the frame is drawn at while it floats: the size it was left at, held to the room the
   * table's part of the screen leaves it (see `keepToTable`) without its own numbers being touched,
   * so that it stands as large again once the room comes back. Null where the room does not hold
   * it: docked, filling the screen, on a narrow screen, or kept to the least size its content names.
   */
  protected sizeInRoom(): ViewSize | null {
    const room = this.tableRoom();
    if (!room || this.docking() || this.isFullScreen() || this.isCompact() || this.panelService.leastSize?.()) {
      return null;
    }
    const least = { width: this.minWidth, height: this.minHeight };
    return sizeWithinRoom({ width: this.width, height: this.height }, least, room, this.isSideways);
  }

  /**
   * How large the frame was left, to come back to: as it is laid out, but by its own numbers on a side
   * the room the table leaves it draws it shorter on (see `sizeInRoom`).
   */
  private leftSize(): ViewSize {
    const panel = this.draggablePanel().nativeElement;
    const held = this.sizeInRoom();
    return {
      width: held && held.width < this.width ? this.width : panel.offsetWidth,
      height: held && held.height < this.height ? this.height : panel.offsetHeight,
    };
  }

  /**
   * Keeps a panel whose content names a least size at it, as the panel or the window it stands
   * in is resized, until the frame goes.
   */
  private watchLeastSize(): void {
    const panel = this.draggablePanel().nativeElement;
    const view = panel.ownerDocument.defaultView ?? window;
    const keep = () => this.keepLeastSize();
    const stopWatching = observeSize(panel, keep);
    view.addEventListener('resize', keep);
    this.destroyRef.onDestroy(() => {
      stopWatching();
      view.removeEventListener('resize', keep);
    });
    keep();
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
  readonly showsRotation = computed(() => this.tabletopDisplay.settings().panelRotationEnabled);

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

  /**
   * Whether the frame takes room on the screen that a panel opening keeps clear of: framed and shown,
   * as a cut-in, a panel drawn with no frame and one not drawn at all are not.
   */
  protected get takesRoom(): boolean {
    return !this.activePanel().invisible && !this.frameless && !this.isCutIn;
  }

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

  protected readonly chatPortraitComponent = inject(CHAT_PORTRAIT_COMPONENT);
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

  /**
   * Keeps the panel at least as large as its content needs, and pulls it back inside the window.
   *
   * Called as the panel or the window is resized for a panel whose content names a least size;
   * does nothing while it needs none.
   */
  private keepLeastSize() {
    const least = this.panelService.leastSize?.();
    if (!least || this.docking()) return;

    const panel = this.draggablePanel().nativeElement;
    const now = {
      left: panel.offsetLeft,
      top: panel.offsetTop,
      width: parseInt(panel.style.width),
      height: parseInt(panel.style.height),
    };
    const fix = leastSizeCorrection(now, least, viewSizeOf(panel));
    if (fix.width !== undefined) panel.style.width = `${fix.width}px`;
    if (fix.height !== undefined) panel.style.height = `${fix.height}px`;
    if (fix.left !== undefined) panel.style.left = `${fix.left}px`;
    if (fix.top !== undefined) panel.style.top = `${fix.top}px`;
  }

  /**
   * Grows the panel to a size its content asked for, or gives back the one it had.
   *
   * The size it had is put aside on the way out and given back on the way in, so a panel that
   * grew to show everything returns to whatever the reader had set it to. A docked panel keeps the
   * size its column gives it. It grows toward the side with more room (see `grownCorner`), and one the
   * new size still takes past the edge of the screen, or of the table's part of it (see `keepToTable`),
   * is drawn in; given its size back, it stands where it stood before, unless something has moved it
   * in between.
   */
  resizeTo(size: { width: number; height: number } | null): void {
    if (this.isFullScreen() || this.isCompact() || this.docking()) return;

    if (size) {
      if (!this.sizeBeforeFit) {
        this.sizeBeforeFit = { width: this.width, height: this.height };
        this.placeBeforeFit = { left: this.left, top: this.top };
      }
      const screen = viewSizeOf(this.draggablePanel().nativeElement);
      const grown = {
        width: Math.max(this.minWidth, Math.min(size.width, screen.width)),
        height: Math.max(this.minHeight, Math.min(size.height, screen.height)),
      };
      const corner = grownCorner(
        { left: this.left, top: this.top, width: this.width, height: this.height },
        grown,
        screen
      );
      this.width = grown.width;
      this.height = grown.height;
      this.standCornerAt(corner);
    } else {
      if (!this.sizeBeforeFit) return;
      this.width = this.sizeBeforeFit.width;
      this.height = this.sizeBeforeFit.height;
      this.sizeBeforeFit = null;
      const fitted = this.fittedAt;
      if (this.placeBeforeFit && fitted?.left === this.left && fitted.top === this.top) {
        this.standCornerAt(this.placeBeforeFit);
      }
    }
    this.sizeVersion.update((version) => version + 1);
    const onScreen = PanelService.clampPanelOptionToViewport(
      { left: this.left, top: this.top, width: this.width, height: this.height, rotationDegrees: this.drawnRotation() },
      this.panelService
    );
    this.standCornerAt({ left: onScreen.left ?? this.left, top: onScreen.top ?? this.top });
    afterNextRender(
      {
        write: () => {
          this.keepToTable();
          this.fittedAt = this.sizeBeforeFit ? { left: this.left, top: this.top } : null;
        },
      },
      { injector: this.injector }
    );
  }

  /** Stands the frame's corner here, by its own numbers and on its element alike. */
  private standCornerAt(corner: { left: number; top: number }): void {
    this.left = corner.left;
    this.top = corner.top;
    const panel = this.draggablePanel().nativeElement;
    panel.style.left = `${corner.left}px`;
    panel.style.top = `${corner.top}px`;
  }

  /**
   * Widens the panel to a width its content asked for, keeping its height, where it stands narrower;
   * given null, gives back the size it had before (see {@link resizeTo}).
   */
  widenTo(width: number | null): void {
    if (width === null) this.resizeTo(null);
    else if (this.width < width) this.resizeTo({ width, height: this.height });
  }

  private sizeBeforeFit: { width: number; height: number } | null = null;
  /** Where the frame stood before its content had it grow, to stand there again as it gives the size back. */
  private placeBeforeFit: { left: number; top: number } | null = null;
  /** Where the frame was left standing once it grew, so that one moved since is not stood back. */
  private fittedAt: { left: number; top: number } | null = null;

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
      this.preHeight = this.leftSize().height;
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
      const asLeft = this.leftSize();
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
    const asLeft = this.leftSize();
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
    const held = this.sizeInRoom();
    this.sizeBeforeFit = null;
    this.left = panel.offsetLeft;
    this.top = panel.offsetTop;
    if (!held || panel.offsetWidth !== held.width) this.width = panel.offsetWidth;
    if (!held || panel.offsetHeight !== held.height) this.height = panel.offsetHeight;
    this.clampPanelToViewport(panel);
    this.keepToTable();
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
   * The padding around each tab's body: none for a cut-in, nor for a docked content that runs to the
   * edges there (see `PanelService.flushWhenDocked`), eight pixels otherwise.
   */
  get padding_(): string {
    if (this.panelService.isCutIn) return '0px';
    if (this.dockHead() && this.activePanel().flushWhenDocked()) return '0px';
    return '8px';
  }

  /** Whether this panel shows a cut-in. */
  get isCutIn(): boolean {
    return this.panelService.isCutIn;
  }

  /**
   * Closes the frame from its close button.
   *
   * A frame holding tabs goes with all of them; one with none closes its own panel.
   */
  close() {
    if (this.tabs().length > 0) this.self?.destroy();
    else this.panelService.close();
  }
}
