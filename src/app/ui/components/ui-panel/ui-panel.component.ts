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
  signal,
  Type,
  viewChild,
  ViewContainerRef,
} from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { TabletopDisplayService } from '@axe/application/tabletop/tabletop-display.service';
import { KeyboardInsetService } from '@axe/application/ui/keyboard-inset.service';
import { CARD_STACK_LIST_COMPONENT, CHAT_PORTRAIT_COMPONENT } from '@axe/application/ui/overlay-components';
import {
  PanelBox,
  PanelFrame,
  PanelHandoff,
  PanelRotationDegrees,
  PanelService,
} from '@axe/application/ui/panel.service';
import { PanelDragService, PanelDropFrame } from '@axe/application/ui/panel-drag.service';
import { PanelDropZone, pointerOf, tearOffBox } from '@axe/application/ui/panel-drag-helpers';
import { PanelTransparencyService } from '@axe/application/ui/panel-transparency.service';
import { SkinService } from '@axe/application/ui/skin.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { observeSize } from '@axe/core/util/observe-size';
import { holdLiveState } from '@axe/ui/components/ui-panel/live-state';
import { PanelBarButtonComponent } from '@axe/ui/components/ui-panel/panel-bar-button.component';
import { fullScreenBox, leastSizeCorrection, viewportShift } from '@axe/ui/components/ui-panel/panel-geometry';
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

const PANEL_FLOOR_OPACITY = 0.25;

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
    DraggableDirective,
    ResizableDirective,
    NgClass,
    NgComponentOutlet,
    TextTooltipDirective,
    PanelTabStripComponent,
    PanelBarButtonComponent,
  ],
})
export class UIPanelComponent implements PanelFrame, PanelDropFrame, PanelTabsFrame {
  panelService = inject(PanelService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly viewport = inject(ViewportService);
  private readonly tabletopDisplay = inject(TabletopDisplayService);
  private readonly panelTransparency = inject(PanelTransparencyService);
  private readonly panelDrag = inject(PanelDragService);
  private readonly t = inject(TRANSLATE_FN);

  readonly isCompact = this.viewport.isCompact;
  readonly keyboardInset = inject(KeyboardInsetService).inset;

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
  protected layer(): number {
    return this.panelService.layer;
  }

  readonly restingOpacity = computed(() => 1 - (this.transparency() / 100) * (1 - PANEL_FLOOR_OPACITY));

  private readonly hasFocus = signal(false);
  private readonly barHasFocus = signal(false);

  readonly panelOpacity = computed(() => (this.hasFocus() && !this.barHasFocus() ? 1 : this.restingOpacity()));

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
    if (next instanceof Node && this.draggablePanel().nativeElement.contains(next)) return;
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

  readonly frameKey = `panel-${(framesOpened += 1)}`;
  /** Whether a panel let go of now would join this frame. */
  protected readonly isDropTarget = computed(() => this.panelDrag.target()?.frameKey === this.frameKey);

  /**
   * The title bar and tab strip boxes a dragged panel can be dropped on, or null while this
   * frame takes no panel in.
   *
   * A narrow screen, a front panel that cannot be grouped, and a frame without a title bar all
   * refuse drops.
   */
  measureDropZone(): PanelDropZone | null {
    if (this.isCompact() || !this.activePanel().isTabbable || !this.showsTitleBar) return null;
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

  /** Where the frame's top-left corner stands on screen right now, rounded to whole pixels. */
  framePlace(): { left: number; top: number } {
    // Dragging writes the corner straight onto the element, so the panel's own numbers are
    // wherever it was first put up rather than where the reader left it.
    const box = this.draggablePanel().nativeElement.getBoundingClientRect();
    return { left: Math.round(box.left), top: Math.round(box.top) };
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
   * Has a panel this frame holds seen: its tab in front, the frame unfolded and over the other panels.
   * A panel the frame does not hold changes nothing but where the frame stands among the panels.
   */
  bringForward(panel: PanelService): void {
    const tab = this.tabOf(panel);
    const index = tab ? this.tabs().indexOf(tab) : -1;
    if (index >= 0 && index !== this.activeIndex()) this.selectTab(index);
    if (this.isMinimized()) this.toggleMinimize();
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
   * its content no longer asks for room.
   */
  restingBox(): PanelBox {
    if (this.isFullScreen()) {
      return { left: this.preLeft, top: this.preTop, width: this.preWidth, height: this.preHeight };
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

  /** Whether the frame is folded to its bar. */
  isFolded(): boolean {
    return this.isMinimized();
  }

  /**
   * Stands a frame at rest (see `isAtRest`) at a box, folded to its bar or not, in front of the
   * other panels: no smaller than any panel it holds allows, and pulled back inside the window. It
   * is a size given from code, so no panel is told the reader resized it (see `PanelService.resized$`). A frame that
   * is not at rest is left exactly as it is. A frame that may be neither folded nor unfolded just
   * now, as one whose content needs a least size, stays as it is: unfolded, or folded and unmoved.
   */
  standAt(box: PanelBox, folded: boolean): void {
    if (!this.isAtRest()) return;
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
      { left: box.left, top: box.top, width, height, rotationDegrees: this.rotationDegrees() },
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

  /** Brings the frame in front of the other panels as it is, neither unfolding it nor changing its tab. */
  raise(): void {
    this.draggable().bringForward();
  }

  /** Where the frame stands among the panels, the higher the nearer the front. */
  stackOrder(): number {
    return Number(this.draggablePanel().nativeElement.style.zIndex) || 0;
  }

  /** Takes the frame down, along with whatever panels it still holds. */
  dismissFrame(): void {
    this.self?.destroy();
  }

  /** A panel is folded into another by its bar; taking hold of its middle only moves it. */
  protected onFrameDragStart(event: MouseEvent | TouchEvent): void {
    const from = event.target;
    if (!(from instanceof Node) || !this.titleBar().nativeElement.contains(from)) return;
    if (this.isCompact() || !this.activePanel().isTabbable) return;
    this.panelDrag.begin(this);
  }

  protected onFrameDragMove(event: MouseEvent | TouchEvent): void {
    const at = pointerOf(event);
    if (at) this.panelDrag.move(at.x, at.y);
  }

  /** Forgets a drag of this frame that was given up, which lands the panel nowhere. */
  protected onFrameDragCancel(): void {
    if (this.panelDrag.held()?.frameKey === this.frameKey) this.panelDrag.cancel();
  }

  protected onFrameDragEnd(): void {
    const target = this.panelDrag.end();
    if (!target || target === (this as PanelDropFrame)) return;
    for (const handoff of this.handOverAll()) target.takeIn(handoff);
    this.dismissFrame();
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

  /** Closes the panel in the tab at `index`, as the tab's close button does; nothing for a bad index. */
  closeTabAt(index: number): void {
    this.tabs()[index]?.panel.close();
  }

  /** A name taken hold of: from here it may land on another frame, or on nothing at all. */
  protected onTabGrabbed(): void {
    this.panelDrag.begin(this);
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
   * A panel pulled out of the row: into whatever frame it was dropped on, or into one of its own.
   *
   * It stands at the size it had when it was folded in rather than at the size of the group,
   * or a panel pulled out of a large frame would come away enormous.
   */
  protected onTabTakenOut(taken: { index: number; x: number; y: number }): void {
    const target = this.panelDrag.end();
    const tab = this.tabs()[taken.index];
    if (!tab) return;
    const handle = this.releaseTab(tab.panel);
    if (!handle) return;

    if (target && target !== (this as PanelDropFrame)) {
      target.takeIn(handle);
    } else {
      const box = handle.box ?? { width: this.width, height: this.height };
      const at = tearOffBox(taken, box, { width: window.innerWidth, height: window.innerHeight });
      this.panelService.openFrame({ left: at.left, top: at.top, width: box.width, height: box.height }).takeIn(handle);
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
   * The panel takes on this frame's state: folded if the frame is, and never shrunk to its content,
   * since a frame holding several shows their names at its full size. A frame shrunk to its
   * content is let out first.
   */
  adoptTab(handle: PanelTabHandle): void {
    this.setShrunk(false);
    handle.panel.isShrunk.set(false);
    handle.panel.isMinimized.set(this.isMinimized());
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
    // The size it wants back is the frame's at rest, not the bar a folded frame is drawn as.
    const resting = this.restingBox();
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
  readonly minHeightInput = input(100, { alias: 'minHeight' });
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
    effect(() => {
      const active = this.activeIndex();
      for (const [at, tab] of this.tabs().entries()) {
        tab.slot.setInput('padding', this.padding_);
        tab.slot.setInput('top', this.bodyTop());
        tab.slot.setInput('overflowVisible', this.overflowVisible());
        tab.slot.setInput('contentMinimized', this.contentMinimized);
        tab.slot.setInput('collapsed', this.bodyCollapsed());
        tab.slot.setInput('active', at === active);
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
    afterNextRender({ read: () => this.destroyRef.onDestroy(this.panelDrag.register(this)) });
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
  readonly isMinimized = signal(false);
  /** The turn button is part of the flat-screen work, so it waits to be asked for. */
  readonly showsRotation = computed(() => this.tabletopDisplay.settings().panelRotationEnabled);

  readonly rotationDegrees = signal<PanelRotationDegrees>(0);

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

  /** Whether the panel is turned a quarter either way, so its width runs up the screen. */
  get isSideways(): boolean {
    return this.rotationDegrees() === 90 || this.rotationDegrees() === 270;
  }

  /**
   * Whether the panel is shrunk to its content: as narrow as what it holds, its box off, apart
   * from being folded to its bar.
   */
  readonly isShrunk = signal(false);

  /** Whether the panel is shrunk to its content; the name the template and the tabs know it by. */
  get contentMinimized(): boolean {
    return this.isShrunk();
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
    if (!least) return;

    const panel = this.draggablePanel().nativeElement;
    const now = {
      left: panel.offsetLeft,
      top: panel.offsetTop,
      width: parseInt(panel.style.width),
      height: parseInt(panel.style.height),
    };
    const fix = leastSizeCorrection(now, least, { width: window.innerWidth, height: window.innerHeight });
    if (fix.width !== undefined) panel.style.width = `${fix.width}px`;
    if (fix.height !== undefined) panel.style.height = `${fix.height}px`;
    if (fix.left !== undefined) panel.style.left = `${fix.left}px`;
    if (fix.top !== undefined) panel.style.top = `${fix.top}px`;
  }

  /**
   * Grows the panel to a size its content asked for, or gives back the one it had.
   *
   * The size it had is put aside on the way out and given back on the way in, so a panel that
   * grew to show everything returns to whatever the reader had set it to.
   */
  resizeTo(size: { width: number; height: number } | null): void {
    if (this.isFullScreen() || this.isCompact()) return;

    if (size) {
      if (!this.sizeBeforeFit) this.sizeBeforeFit = { width: this.width, height: this.height };
      this.width = Math.max(this.minWidth, Math.min(size.width, window.innerWidth));
      this.height = Math.max(this.minHeight, Math.min(size.height, window.innerHeight));
    } else {
      if (!this.sizeBeforeFit) return;
      this.width = this.sizeBeforeFit.width;
      this.height = this.sizeBeforeFit.height;
      this.sizeBeforeFit = null;
    }
    this.sizeVersion.update((version) => version + 1);
  }

  private sizeBeforeFit: { width: number; height: number } | null = null;

  /**
   * Minimizes the panel, or restores it, from the title bar button.
   *
   * It folds to its bar, as every panel does. A panel shrunk to its content is let out again
   * instead, and one that asked for it shrinks to its content rather than folding. Does nothing
   * in full screen or while the content needs a least size.
   */
  toggleMinimize() {
    if (this.isFullScreen()) return;
    if (this.panelService.leastSize?.()) return;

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
      this.markMinimized(false);
      this.height = this.preHeight;
    } else {
      this.preHeight = this.draggablePanel().nativeElement.offsetHeight;
      this.isMinimized.set(true);
      this.markMinimized(true);
      this.height = this.titleBar().nativeElement.offsetHeight;
    }
  }

  /**
   * Shrinks the panel to its content, or lets it out to the size it had.
   *
   * The content asks for it with `shrinkRequest$`, as a way of showing itself; it is apart from
   * minimising. A folded panel is unfolded first. Does nothing in full screen.
   */
  setShrunk(shrunk: boolean): void {
    if (shrunk === this.isShrunk() || this.isFullScreen()) return;
    const unfolded = shrunk && this.isMinimized();
    if (unfolded) this.toggleMinimize();

    const panel = this.draggablePanel().nativeElement;
    if (shrunk) {
      this.preWidth = panel.offsetWidth;
      this.preHeight = unfolded ? this.height : panel.offsetHeight;
      this.width = SHRUNK_WIDTH_PX;
    } else {
      this.width = this.preWidth;
      this.height = this.preHeight;
    }
    this.isShrunk.set(shrunk);
    this.markShrunk(shrunk);
  }

  /** Every panel the frame holds is folded with it, since what folds is the frame. */
  private markMinimized(minimized: boolean): void {
    this.panelService.isMinimized.set(minimized);
    for (const tab of this.tabs()) tab.panel.isMinimized.set(minimized);
  }

  /** Every panel the frame holds is shrunk with it, since what shrinks is the frame. */
  private markShrunk(shrunk: boolean): void {
    this.panelService.isShrunk.set(shrunk);
    for (const tab of this.tabs()) tab.panel.isShrunk.set(shrunk);
  }

  /**
   * Fills the window with the panel, or returns it to the place and size it had.
   *
   * Does nothing while minimized. A sideways panel fills the window along its turned axes.
   */
  toggleFullScreen() {
    if (this.isMinimized() || this.isShrunk()) return;

    const panel = this.draggablePanel().nativeElement;
    this.isFullScreen.update((fullScreen) => !fullScreen);

    if (this.isFullScreen()) {
      this.preLeft = panel.offsetLeft;
      this.preTop = panel.offsetTop;
      this.preWidth = panel.offsetWidth;
      this.preHeight = panel.offsetHeight;

      this.applyFullScreenLayout(panel);
    } else {
      this.applyPanelBox(panel, this.preLeft, this.preTop, this.preWidth, this.preHeight);
      this.clampPanelToViewport(panel);
    }
  }

  /**
   * Turns the panel a quarter clockwise from the title bar button, keeping it inside the window.
   *
   * Does nothing on a narrow screen.
   */
  rotatePanelClockwise(): void {
    if (this.isCompact()) return;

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
   * tells the panel in front its new size.
   */
  onPanelResizeEnd(): void {
    const panel = this.draggablePanel().nativeElement;
    this.left = panel.offsetLeft;
    this.top = panel.offsetTop;
    this.width = panel.offsetWidth;
    this.height = panel.offsetHeight;
    this.clampPanelToViewport(panel);
    this.activePanel().resized$.emit({ width: this.width, height: this.height });
  }

  private applyFullScreenLayout(panel: HTMLElement): void {
    const box = fullScreenBox({ width: window.innerWidth, height: window.innerHeight }, this.isSideways);
    this.applyPanelBox(panel, box.left, box.top, box.width, box.height);
  }

  private applyPanelBox(panel: HTMLElement, left: number, top: number, width: number, height: number): void {
    this.left = left;
    this.top = top;
    this.width = width;
    this.height = height;
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    panel.style.width = `${width}px`;
    panel.style.height = `${height}px`;
  }

  /**
   * Pulls the panel back inside the window it stands in.
   *
   * That window is not always the main one: a panel opened from a panel in a window of its own
   * is put up there, at a place worked out from the pointer in the main window.
   */
  private clampPanelToViewport(panel: HTMLElement): void {
    const view = panel.ownerDocument.defaultView ?? window;
    const shift = viewportShift(panel.getBoundingClientRect(), { width: view.innerWidth, height: view.innerHeight });
    if (shift.x === 0 && shift.y === 0) return;
    this.left = panel.offsetLeft + shift.x;
    this.top = panel.offsetTop + shift.y;
    panel.style.left = `${this.left}px`;
    panel.style.top = `${this.top}px`;
  }

  /** Where the title bar leaves off, which is where a row of names goes. */
  protected barBottom(): string {
    if (!this.showsTitleBar) return '0';
    return this.isCompact() ? 'calc(2.75rem + env(safe-area-inset-top))' : '28px';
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

  /** The padding around each tab's body: none for a cut-in, eight pixels otherwise. */
  get padding_(): string {
    if (this.panelService.isCutIn) return '0px';
    else return '8px';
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
