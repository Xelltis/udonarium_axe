import { NgClass } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  type TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { ActiveCharacterService } from '@axe/application/character/active-character.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { ChatOfferSendRefusal } from '@axe/application/chat/chat-offer.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { type HotbarCarried, HotbarCarryService } from '@axe/application/hotbar/hotbar-carry.service';
import { HotbarOfferService } from '@axe/application/hotbar/hotbar-offer.service';
import { hotbarDeedName, hotbarDeedNote } from '@axe/application/hotbar/hotbar-slot-name';
import { HotbarStoreService } from '@axe/application/hotbar/hotbar-store.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { HotbarPreferenceService } from '@axe/application/ui/hotbar-preference.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { type PanelHeaderControl, PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { transientSignal } from '@axe/application/ui/transient-signal';
import { VisualNovelModeService } from '@axe/application/ui/visual-novel-mode.service';
import { WidgetLayoutService } from '@axe/application/ui/widget-layout.service';
import { WIDGET_HOTBAR } from '@axe/application/ui/widget-place';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { capturePointer } from '@axe/core/input/pointer-capture';
import { Network } from '@axe/core/network/network';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { mayHandRound } from '@axe/domain/chat/chat-offer';
import { Hotbar } from '@axe/domain/hotbar/hotbar';
import { hotbarSlotColor, hotbarSlotIcon } from '@axe/domain/hotbar/hotbar-appearance';
import { draftOfSlot, emptyHotbarSlotDraft, HotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';
import { findByReference } from '@axe/domain/hotbar/hotbar-reference';
import { HotbarSet } from '@axe/domain/hotbar/hotbar-set';
import { HOTBAR_PAGES, HOTBAR_SLOTS_PER_PAGE } from '@axe/domain/hotbar/hotbar-size';
import { HotbarSlot } from '@axe/domain/hotbar/hotbar-slot';
import { CutIn } from '@axe/domain/media/cut-in';
import { presetSoundLabelKey, soundFileName } from '@axe/domain/media/preset-sound-labels';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { MenuCommand, menuCommandOf, menuMarkOf } from '@axe/domain/ui/menu-command';
import { isDockBand } from '@axe/domain/ui/panel-dock';
import { HotbarService } from '@axe/features/hotbar/hotbar.service';
import { findSlotActorAmong } from '@axe/features/hotbar/hotbar-actor';
import { HotbarBandComponent, type HotbarRefusal } from '@axe/features/hotbar/hotbar-bar/hotbar-band.component';
import { bindsCharacter, HotbarCellView, hotbarCellView } from '@axe/features/hotbar/hotbar-cell-view';
import { buildHotbarBarContextMenu, buildHotbarSlotContextMenu } from '@axe/features/hotbar/hotbar-context-menu';
import { HotbarSlotDrag } from '@axe/features/hotbar/hotbar-drag';
import { HotbarFailure, HotbarRunnerService } from '@axe/features/hotbar/hotbar-runner.service';
import { hotbarKeyDown, isApplePlatform, isTypingTarget, pressEmptiesSlot } from '@axe/features/hotbar/hotbar-shortcut';
import { HotbarWheel } from '@axe/features/hotbar/hotbar-wheel';
import { MenuCommandService } from '@axe/features/menu/menu-command.service';
import { CommandMarkComponent } from '@axe/ui/components/command-mark/command-mark.component';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import {
  type DockToolHead,
  type DockToolSpread,
  ToolDockDirective,
  withDockEntries,
} from '@axe/ui/directives/tool-dock.directive';
import { bottomMiddleFallback, WidgetPlaceDirective } from '@axe/ui/directives/widget-place.directive';
import { spotBeside } from '@axe/ui/panel-spot';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { hotbarPanelLayer, Z_CONTEXT_MENU_PINNED, Z_HOTBAR_MOBILE, Z_HOTBAR_PINNED } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

const FLASH_MS = 600;
/** How long a slot that has run is lit, for a press by key to be seen to have landed. */
const FIRED_MS = 320;
/** How long something carried rests on the number of a page before the bar turns to it. */
const TURN_AFTER_MS = 450;
/** How wide the head of the bar is in a band, with the pages under its name, in px. */
const BAND_HEAD_PX = 160;
/** How wide the bar is made in a band: its slots wide enough to be pressed at the least, and to be read at a glance at the most. */
const BAND_SPREAD: DockToolSpread = { least: BAND_HEAD_PX + 500, most: BAND_HEAD_PX + 2052 };
/** How wide it is there with its slots drawn as their pictures alone. */
const BAND_PICTURES: DockToolSpread = { least: BAND_HEAD_PX + 492, most: BAND_HEAD_PX + 492 };
/** How high something else in its band stands for the slots to stand in two rows at no cost to the table, in px. */
const BAND_TWO_ROWS_PX = 100;
/** Long enough to read the reason a slot would not run, short enough not to nag. */
const REASON_MS = 4000;
const EDITOR_WIDTH = 380;
const EDITOR_HEIGHT = 520;
const EDITOR = { width: EDITOR_WIDTH, height: EDITOR_HEIGHT };
/** How a slot that presses no menu entry is marked: not at all. */
const UNMARKED: Pick<HotbarCellView, 'mark' | 'markOn'> = { mark: 'none', markOn: false };

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'hotbar',
  templateUrl: './hotbar-bar.component.html',
  host: { '(document:keydown)': 'onKeydown($event)' },
  imports: [
    NgClass,
    DraggableDirective,
    TableToolDirective,
    WidgetPlaceDirective,
    ToolDockDirective,
    TranslocoModule,
    CommandMarkComponent,
    HotbarBandComponent,
    SafePipe,
  ],
})
export class HotbarBarComponent {
  private readonly objectStore = inject(ObjectStore);
  private readonly names = inject(PieceNameService);
  private readonly audioStorage = inject(AudioStorage);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly activeCharacter = inject(ActiveCharacterService);
  private readonly runner = inject(HotbarRunnerService);
  private readonly layout = inject(WidgetLayoutService);
  protected readonly widgetName = WIDGET_HOTBAR;
  protected readonly fallback = bottomMiddleFallback(16);
  private readonly dock = inject(PanelDockService);
  private readonly panelService = inject(PanelService);
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly hotbarService = inject(HotbarService);
  private readonly hotbarStore = inject(HotbarStoreService);
  private readonly hotbarOffers = inject(HotbarOfferService);
  private readonly saveDataService = inject(SaveDataService);
  private readonly fileArchiver = inject(FileArchiver);
  private readonly chatSpeaker = inject(ChatSpeakerService);
  private readonly permissions = inject(RolePermissionService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly menuCommands = inject(MenuCommandService);
  private readonly carry = inject(HotbarCarryService);
  private readonly language = inject(LanguageService);

  protected readonly widgets = inject(WidgetVisibilityService);
  /** The buttons of the bar itself, which stand in its head in a band. */
  private readonly headControls = computed<readonly PanelHeaderControl[]>(() => {
    this.language.currentLang();
    return [
      { icon: 'save', label: this.t('feature.hotbar.menu.save'), active: false, press: () => void this.saveToFile() },
      {
        icon: this.preference.locked() ? 'lock' : 'lock_open',
        label: this.t('feature.hotbar.lock'),
        active: this.preference.locked(),
        press: () => this.preference.setLocked(!this.preference.locked()),
      },
    ];
  });
  private readonly pagesRow = viewChild<TemplateRef<unknown>>('pagesRow');
  /** The head it is drawn with docked, whose menu is the bar's own, which hides it itself. */
  protected readonly dockHead: DockToolHead = {
    icon: 'apps',
    label: 'feature.hotbar.toggle',
    band: { width: BAND_HEAD_PX, controls: () => this.headControls(), foot: () => this.pagesRow() },
  };
  protected readonly preference = inject(HotbarPreferenceService);
  protected readonly mobile = inject(MobileLayoutService);
  private readonly visualNovel = inject(VisualNovelModeService);

  private readonly barRef = viewChild<ElementRef<HTMLElement>>('bar');
  private readonly place = viewChild(WidgetPlaceDirective);
  private readonly toolDock = viewChild(ToolDockDirective);
  private readonly draggable = viewChild(DraggableDirective);
  private readonly fileRef = viewChild<ElementRef<HTMLInputElement>>('file');
  private readonly failing = transientSignal<number | null>(null, FLASH_MS);
  private readonly drag = new HotbarSlotDrag();
  /** The slot being carried to another place, which is drawn as though lifted, and the page it was taken from. */
  private readonly carrying = signal<number | null>(null);
  private carriedFrom = 0;
  /** The slot that has just run. */
  protected readonly fired = transientSignal<number | null>(null, FIRED_MS);
  /** What is on its way to a slot under the pointer, a slot of the bar or a line of a palette, and where it is drawn. */
  protected readonly ghost = signal<Ghost | null>(null);
  /** The slot what is carried would land in. */
  protected readonly landing = signal<number | null>(null);
  private readonly ghostRef = viewChild<ElementRef<HTMLElement>>('ghostBox');
  private pageUnder: number | null = null;
  private turning: ReturnType<typeof setTimeout> | null = null;
  private readonly wheel = new HotbarWheel();
  /** Why the last slot pressed would not run, said in the strip above the bar. */
  protected readonly failure = transientSignal<HotbarFailure | null>(null, REASON_MS);
  /** Why the page in view was not handed round the chat, said in the same strip. */
  protected readonly shareRefusal = transientSignal<ChatOfferSendRefusal | null>(null, REASON_MS);

  /** Why something asked of the bar was not done, and over which slot a band says so: the one pressed, or the first. */
  protected readonly refusal = computed<HotbarRefusal | null>(() => {
    const failure = this.failure();
    if (failure) return { slotIndex: this.failedAt(), text: this.t(`feature.hotbar.failure.${failure}`) };
    const refused = this.shareRefusal();
    return refused ? { slotIndex: 0, text: this.t(`feature.chatOffer.sendRefused.${refused}`) } : null;
  });
  private readonly failedAt = signal(0);

  readonly pages = Array.from({ length: HOTBAR_PAGES }, (_, page) => page);

  /** Whether the bar stands in a band at the top or the foot of the screen, where its slots are drawn as cards. */
  protected readonly inBand = computed(() => {
    const side = this.toolDock()?.markedSide() ?? null;
    return side !== null && isDockBand(side);
  });
  /** How far the bar spreads over its band: not at all while its slots are pictures alone. */
  protected readonly spread = computed(() => (this.preference.showsLabel() ? BAND_SPREAD : BAND_PICTURES));
  /** Whether the band is as high as two rows of slots already, for something else that stands in it. */
  protected readonly bandIsHigh = computed(() => {
    const own = this.toolDock();
    const side = own?.markedSide();
    return this.dock
      .tools()
      .some((tool) => tool !== own && tool.docking()?.spot.side === side && tool.toolHeight() >= BAND_TWO_ROWS_PX);
  });

  /** How many slots each page holds, for its number to tell. */
  protected readonly pageCounts = computed(() => {
    this.objectChange.collectionOf(HotbarSlot.aliasName)();
    const hotbar = this.hotbar();
    return this.pages.map((page) => hotbar?.slotsOn(page).length ?? 0);
  });
  protected readonly isEmpty = computed(() => this.pageCounts().every((count) => count === 0));

  readonly shows = computed(() => {
    if (!this.widgets.hotbar()) return false;
    if (this.visualNovel.active()) return false;
    this.objectChange.versionOf(PeerCursor.myCursor?.identifier ?? '')();
    return PeerCursor.myRole !== PeerRole.Guest;
  });

  /** The bar is the reader's own, and the same one whichever piece they are working. */
  readonly hotbar = computed<Hotbar | null>(() => {
    this.objectChange.collectionOf(Hotbar.aliasName)();
    this.objectChange.trackMyCursor();
    const held = this.hotbarStore.own();
    if (held) this.objectChange.versionOf(held.identifier)();
    return held;
  });

  readonly cells = computed<HotbarCellView[]>(() => {
    // What a slot does is said in the reader's language, which may be switched as the bar stands.
    this.language.currentLang();
    const page = this.preference.page();
    const hotbar = this.hotbar();
    // A slot put anywhere on the bar is a slot added to the room, and that is what says so.
    this.objectChange.collectionOf(HotbarSlot.aliasName)();

    const controllable = this.workable().pieces;
    return Array.from({ length: HOTBAR_SLOTS_PER_PAGE }, (_, slotIndex) => {
      const slot = hotbar?.slotAt(page, slotIndex) ?? null;
      if (slot) {
        this.objectChange.versionOf(slot.identifier)();
        // A rename bumps the piece's own version and nothing else, and the cell draws its name.
        if (slot.characterIdentifier) this.objectChange.versionOf(slot.characterIdentifier)();
      }
      return hotbarCellView(slot, slotIndex, {
        controllable,
        speaker: this.speaker(),
        referencedName: (named) => this.referencedName(named),
        referencedIcon: (named) => this.referencedIcon(named),
        keyOf: (index) => this.keyOf(index),
        nameOf: (piece) => this.names.shown(piece),
        deedOf: (done) => this.deedOf(done),
        pictureOf: (piece) => this.pictureOf(piece),
        markOf: (marked) => this.markOf(marked),
      });
    });
  });

  /**
   * Whether the bar is stacked with the panels and the other tools (see `WINDOW_STACK_ATTRIBUTE`), in
   * front of them once it is pressed or opened: on a wide screen while it is not pinned. Pinned, it
   * stands over everything, a modal too; on a narrow screen, with the shell at the foot of it.
   */
  readonly stacked = computed(() => !this.preference.pinned() && !this.mobile.isActive());

  /** The layer the bar stands on where it is not stacked with the panels (see `stacked`). */
  readonly zIndex = computed(() => {
    if (this.preference.pinned()) return Z_HOTBAR_PINNED;
    return this.mobile.isActive() ? Z_HOTBAR_MOBILE : null;
  });

  constructor() {
    effect((onCleanup) => {
      if (!this.shows()) return;
      onCleanup(
        this.carry.standBy({
          over: (carried, x, y) => this.showCarried(ghostOf(carried), x, y),
          drop: (carried, x, y) => this.takeCarried(carried, x, y),
          done: () => this.letCarriedGo(),
        })
      );
    });
    // Why a slot of one page would not run says nothing of the next.
    effect(() => {
      this.preference.page();
      untracked(() => {
        this.failure.clear();
        this.failing.clear();
      });
    });
    afterRenderEffect(() => {
      this.ghostRef()?.nativeElement.showPopover?.();
    });
    inject(DestroyRef).onDestroy(() => this.stopTurning());
    afterRenderEffect(() => {
      if (this.stacked()) untracked(() => this.draggable()?.bringForward());
    });
    effect(() => {
      if (!this.shows() || !this.mobile.isActive()) return;
      const element = this.barRef()?.nativeElement;
      if (!element) return;
      element.style.left = '0px';
      element.style.top = `${Math.max(0, window.innerHeight * this.mobile.tableRatio() - element.offsetHeight - 8)}px`;
    });
  }

  protected isFailing(slotIndex: number): boolean {
    return this.failing() === slotIndex;
  }

  /** Dragging one slot onto another trades their places. */
  protected onSlotDown(cell: HotbarCellView, event: PointerEvent): void {
    if (event.button !== 0) return;

    // An empty slot carries nothing, but the press still forgets whatever the last drag left.
    this.drag.press(cell.slot ? cell.slotIndex : null, { x: event.clientX, y: event.clientY });
    this.carriedFrom = this.preference.page();
    this.letCarriedGo();
    if (cell.slot) capturePointer(event.target, event.pointerId);
  }

  /** The browser took the gesture away, so nothing is carried and nothing was dropped. */
  protected onSlotCancel(): void {
    this.drag.cancel();
    this.letCarriedGo();
  }

  protected onSlotMove(event: PointerEvent): void {
    if (!this.drag.move({ x: event.clientX, y: event.clientY })) return;
    const from = this.drag.carrying;
    this.carrying.set(from);
    const cell = this.ghost() === null && from !== null ? this.cells()[from] : null;
    const { clientX: x, clientY: y } = event;
    if (cell) this.showCarried({ name: cell.label, picture: cell.picture, icon: cell.icon, color: cell.color }, x, y);
    else if (this.ghost()) this.showCarried(this.ghost()!, x, y);
  }

  protected onSlotUp(event: PointerEvent): void {
    const from = this.drag.release();
    this.letCarriedGo();
    if (from === null) return;

    const to = this.slotUnder(event.clientX, event.clientY);
    const page = this.preference.page();
    if (to === null || (to === from && page === this.carriedFrom)) return;

    this.ownHotbar()?.move({ page: this.carriedFrom, slotIndex: from }, { page, slotIndex: to });
  }

  /** The slot of the page in view being carried away. */
  protected readonly lifted = computed(() =>
    this.carrying() !== null && this.preference.page() === this.carriedFrom ? this.carrying() : null
  );

  protected isDragging(slotIndex: number): boolean {
    return this.lifted() === slotIndex;
  }

  /**
   * Draws what is carried under the pointer, marks the slot it would land in, and turns to a page whose
   * number the pointer rests on, for it to be put down there.
   */
  private showCarried(carried: Omit<Ghost, 'x' | 'y'>, x: number, y: number): void {
    this.ghost.set({ ...carried, x, y });
    this.landing.set(this.slotUnder(x, y));
    const page = this.pageAt(x, y);
    if (page === this.pageUnder) return;
    this.stopTurning();
    this.pageUnder = page;
    if (page === null || page === this.preference.page()) return;
    this.turning = setTimeout(() => this.preference.gotoPage(page), TURN_AFTER_MS);
  }

  private letCarriedGo(): void {
    this.carrying.set(null);
    this.ghost.set(null);
    this.landing.set(null);
    this.stopTurning();
  }

  private stopTurning(): void {
    if (this.turning) clearTimeout(this.turning);
    this.turning = null;
    this.pageUnder = null;
  }

  /** Puts what was carried here into the slot under the pointer; what stood there may be brought back, as one emptied may. */
  private takeCarried({ draft }: HotbarCarried, x: number, y: number): boolean {
    const slotIndex = this.slotUnder(x, y);
    if (slotIndex === null) return false;
    const page = this.preference.page();
    const standing = this.hotbar()?.slotAt(page, slotIndex);
    if (standing) this.hotbarService.rememberRemoved({ page, slotIndex }, draftOfSlot(standing));
    if (!this.ownHotbar()?.put(page, slotIndex, draft)) return false;
    this.fired.show(slotIndex);
    return true;
  }

  /** Turns the pages with the wheel over the bar, unless the edge it is docked at is scrolled by it. */
  protected onWheel(event: WheelEvent): void {
    if (event.defaultPrevented || event.ctrlKey || this.mobile.isActive()) return;
    const pages = this.wheel.pagesOf(event);
    event.preventDefault();
    if (pages !== 0) this.preference.turnPage(pages);
  }

  /** The number of a page of this bar under the pointer. */
  private pageAt(x: number, y: number): number | null {
    const page = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-testid="hotbar-page"]')?.dataset['page'];
    return page ? Number(page) : null;
  }

  /** Which slot the pointer let go over, where that was a slot of this bar. */
  private slotUnder(x: number, y: number): number | null {
    const held = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-testid="hotbar-slot"]');
    const slot = held?.dataset['slot'];
    return slot ? Number(slot) : null;
  }

  protected press(cell: HotbarCellView, event: MouseEvent): void {
    if (this.drag.takeDrop()) return;
    if (!cell.slot) {
      this.edit(cell);
      return;
    }
    if (pressEmptiesSlot(event, isApplePlatform())) {
      this.clear(cell);
      return;
    }
    this.fire(cell);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (!this.shows()) return;

    const action = hotbarKeyDown(
      event.code,
      {
        typing: isTypingTarget(event.target),
        composing: event.isComposing,
        chord: event.ctrlKey || event.metaKey || event.altKey,
        shift: event.shiftKey,
        slotCount: HOTBAR_SLOTS_PER_PAGE,
        pageCount: HOTBAR_PAGES,
      },
      event.key
    );
    if (!action) return;
    if (action.preventDefault) event.preventDefault();

    if (action.command === 'gotoPage') {
      this.preference.gotoPage(action.index);
      return;
    }
    if (action.command === 'turnPage') {
      this.preference.turnPage(action.index);
      return;
    }
    this.fire(this.cells()[action.index]);
  }

  /** A key asks for what is there, and says nothing about an empty slot. */
  private fire(cell: HotbarCellView | undefined): void {
    if (!cell?.slot) return;

    if (cell.needsCharacter && !cell.actor) {
      this.flash(cell.slotIndex, 'noCharacter');
      return;
    }
    this.settleActor(cell.slot);
    const result = this.runner.run(cell.slot, cell.actor, { page: this.preference.page(), slotIndex: cell.slotIndex });
    if (result.ok) this.fired.show(cell.slotIndex);
    else this.flash(cell.slotIndex, result.reason);
  }

  protected openSlotMenu(cell: HotbarCellView, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const held = this.hotbarService.clipboard();
    this.contextMenuService.open(
      { x: event.clientX, y: event.clientY },
      buildHotbarSlotContextMenu(
        cell.slot != null,
        {
          onEdit: () => this.edit(cell),
          onCopy: cell.slot ? () => this.hotbarService.copy(draftOfSlot(cell.slot!)) : undefined,
          onPaste: held ? () => this.paste(cell, held) : undefined,
          onClear: cell.slot ? () => this.clear(cell) : undefined,
        },
        this.t
      ),
      this.t('feature.hotbar.toggle'),
      this.menuLayer()
    );
  }

  protected openBarMenu(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const removed = this.hotbarService.lastRemoved();
    withDockEntries(this.toolDock(), (docking) =>
      this.contextMenuService.open(
        { x: event.clientX, y: event.clientY },
        buildHotbarBarContextMenu(
          {
            showsLabel: this.preference.showsLabel(),
            showsHint: this.preference.showsHint(),
            pinned: this.preference.pinned(),
          },
          {
            onToggleLabel: () => this.preference.setShowsLabel(!this.preference.showsLabel()),
            onToggleHint: () => this.preference.setShowsHint(!this.preference.showsHint()),
            onTogglePin: () => this.preference.setPinned(!this.preference.pinned()),
            onResetPlace: () => this.resetPlace(),
            onLoad: () => this.pickFile(),
            onShare: this.maySharePage() ? () => this.sharePage() : undefined,
            onUndo: removed ? () => this.undoRemoved() : undefined,
            onUndoRead: this.hotbar()?.hasDisplaced ? () => this.undoRead() : undefined,
            onHide: () => this.widgets.hotbar.set(false),
          },
          this.t
        ).concat(docking),
        this.t('feature.hotbar.toggle'),
        this.menuLayer()
      )
    );
  }

  /** Whether the page in view may be handed round the chat: it holds a slot, and the reader's role may hand one round. */
  private maySharePage(): boolean {
    const filled = (this.hotbar()?.slotsOn(this.preference.page()).length ?? 0) > 0;
    return filled && mayHandRound('hotbarPage', PeerCursor.myRole);
  }

  /** Hands the page in view round the chat, saying in the strip why where it went nowhere. */
  private sharePage(): void {
    const result = this.hotbarOffers.sharePage(this.preference.page());
    if ('refused' in result) this.shareRefusal.show(result.refused);
  }

  private edit(cell: HotbarCellView): void {
    const spot = this.editorSpot(cell.slotIndex);
    const at = { page: this.preference.page(), slotIndex: cell.slotIndex };
    const draft = cell.slot ? draftOfSlot(cell.slot) : emptyHotbarSlotDraft();
    this.panelService.openLazy(
      () =>
        import('@axe/features/hotbar/hotbar-editor/hotbar-slot-editor.component').then(
          (m) => m.HotbarSlotEditorComponent
        ),
      {
        width: EDITOR_WIDTH,
        height: EDITOR_HEIGHT,
        left: spot.left,
        top: spot.top,
        layer: this.stacked() ? undefined : hotbarPanelLayer(this.preference.pinned()),
        title: this.t('feature.hotbar.editor.title'),
        single: 'hotbar-slot-editor',
      },
      (editor) => editor.setFrom(at, draft)
    );
  }

  private editorSpot(slotIndex: number): { left: number; top: number } {
    const slot = this.barRef()?.nativeElement.querySelector<HTMLElement>(`[data-slot="${slotIndex}"]`);
    const anchor = slot?.getBoundingClientRect();
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    if (!anchor)
      return spotBeside({ left: 0, top: viewport.height, right: 0, bottom: viewport.height }, EDITOR, viewport);
    return spotBeside(anchor, EDITOR, viewport);
  }

  private paste(cell: HotbarCellView, draft: HotbarSlotDraft): void {
    this.ownHotbar()?.put(this.preference.page(), cell.slotIndex, draft);
  }

  private clear(cell: HotbarCellView): void {
    if (!cell.slot) return;

    const page = this.preference.page();
    this.hotbarService.rememberRemoved({ page, slotIndex: cell.slotIndex }, draftOfSlot(cell.slot));
    this.hotbar()?.clear(page, cell.slotIndex);
  }

  /** Puts back the bar a file read replaced, for a file dropped by mistake. */
  private undoRead(): void {
    this.ownHotbar()?.restoreDisplaced();
  }

  private undoRemoved(): void {
    const removed = this.hotbarService.takeRemoved();
    if (!removed) return;
    this.ownHotbar()?.put(removed.cell.page, removed.cell.slotIndex, removed.draft);
  }

  private ownHotbar(): Hotbar | null {
    return this.hotbarStore.ensureOwn();
  }

  /** The bar as a file, so a reader keeps one per game and reads in the one they want. */
  protected async saveToFile(): Promise<void> {
    const hotbar = this.ownHotbar();
    if (!hotbar) return;

    const room = Network.peerContext?.roomName?.trim() ?? '';
    await this.saveDataService.saveGameObjectAsync(HotbarSet.of(hotbar), room ? `hotbar_${room}` : 'hotbar');
  }

  private pickFile(): void {
    this.fileRef()?.nativeElement.click();
  }

  /**
   * Loads the file chosen, as a fresh load: what was answered to an earlier one, such as declining a
   * save withheld in part, holds nothing back here, and a room within is asked about as any is.
   */
  protected async loadFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = input.files;
    try {
      if (files && files.length > 0) await this.fileArchiver.load(files);
    } finally {
      // Emptied either way: a box still holding the file it choked on sends no second change.
      input.value = '';
    }
  }

  private resetPlace(): void {
    this.toolDock()?.undock();
    this.layout.forget(WIDGET_HOTBAR);
    const element = this.barRef()?.nativeElement;
    if (!element) return;
    const { left, top } = this.fallback(element, this.dock.tableRange());
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
    this.place()?.remember();
  }

  protected keyOf(slotIndex: number): string {
    return `${(slotIndex + 1) % 10}`;
  }

  /**
   * The pieces this reader may work (`RolePermissionService.canTakeUp`), sifted once for the whole bar,
   * with the names a slot finds them by. Sifting follows every piece, as anything about one may change
   * who may work it, but what reads it is told only once the pieces or their names change, so a piece
   * crossing the table leaves the cells as they are.
   */
  private readonly workable = computed(
    () => {
      this.objectChange.collectionOf(GameCharacter.aliasName)();
      const pieces = this.objectStore
        .getObjects<GameCharacter>(GameCharacter)
        .filter((character) => this.permissions.canTakeUp(character));
      return { pieces, names: pieces.map((piece) => piece.name) };
    },
    { equal: (a, b) => sameItems(a.pieces, b.pieces) && sameItems(a.names, b.names) }
  );

  /**
   * Who a slot naming nobody acts as: the piece the chat is set to speak as, where the room still lets
   * the reader speak as it (`ChatSpeakerService.current`).
   */
  private speaker(): GameCharacter | null {
    const identifier = this.chatSpeaker.identifier();
    if (!identifier) return null;

    this.objectChange.versionOf(identifier)();
    return this.chatSpeaker.current();
  }

  /**
   * A slot that found its piece by name writes down what it found, so it settles.
   *
   * A bar read into another room, or one whose pieces were made again, points at identifiers
   * that mean nothing there. Firing such a slot once puts it right.
   */
  private settleActor(slot: HotbarSlot): void {
    if (!bindsCharacter(slot)) return;
    // A piece still in the room keeps the slot pointing at it, whether or not the reader may
    // work it today. Only a piece that is gone lets the name find another one in its place.
    if (this.objectStore.get(slot.characterIdentifier) instanceof GameCharacter) return;

    const found = findSlotActorAmong(slot, this.workable().pieces);
    if (!found?.renamed) return;

    slot.characterIdentifier = found.character.identifier;
    slot.characterName = found.character.name;
    slot.update();
  }

  /** What a slot does, for one that points at nothing with a name, and what is said of it beside its name. */
  private deedOf(slot: HotbarSlot): { name: string; note: string } {
    const deed = { kind: slot.slotKind, argument: slot.argument, label: slot.label, payload: slot.options };
    return { name: hotbarDeedName(deed, this.t), note: hotbarDeedNote(deed, this.t) };
  }

  private pictureOf(piece: GameCharacter): string {
    this.objectChange.versionOf(piece.identifier)();
    this.objectChange.fileVersion();
    return piece.imageFile?.url ?? '';
  }

  /** What a slot points at by identifier, named as it is drawn, so a rename shows through. */
  private referencedName(slot: HotbarSlot): string {
    if (slot.slotKind === 'menu') {
      const command = this.menuCommandOfSlot(slot);
      return command ? this.menuCommands.markedLabel(command, this.t(this.menuCommands.labelKeyOf(command))) : '';
    }
    if (slot.slotKind === 'scene') {
      const options = slot.options;
      if (options.kind !== 'scene') return '';
      this.objectChange.collectionOf(BoardScene.aliasName)();
      const found = findByReference(BoardScene.all(), options.scene, options.sceneName);
      return found?.thing.name ?? options.sceneName;
    }
    const identifier = slot.argument.trim();
    if (!identifier) return '';

    if (slot.slotKind === 'cutIn') {
      this.objectChange.collectionOf('cut-in')();
      const found = findByReference(this.objectStore.getObjects<CutIn>(CutIn), identifier, slot.valueName);
      return found?.thing.name ?? slot.valueName;
    }
    if (slot.slotKind !== 'sound') return '';

    this.objectChange.fileVersion();
    const audio = this.audioStorage.get(identifier);
    if (!audio) return '';
    const labelKey = presetSoundLabelKey(identifier);
    return labelKey ? this.t(labelKey) : soundFileName(audio.name);
  }

  /** How a slot marks the menu entry it presses, as the menus mark it just now; unmarked for any other slot. */
  private markOf(slot: HotbarSlot): Pick<HotbarCellView, 'mark' | 'markOn'> {
    const command = slot.slotKind === 'menu' ? this.menuCommandOfSlot(slot) : null;
    return command ? { mark: menuMarkOf(command), markOn: this.menuCommands.markOnOf(command) } : UNMARKED;
  }

  /** The icon of the menu entry a menu slot presses, as the menu draws it just now. */
  private referencedIcon(slot: HotbarSlot): string {
    const command = this.menuCommandOfSlot(slot);
    return command ? this.menuCommands.iconOf(command) : '';
  }

  private menuCommandOfSlot(slot: HotbarSlot): MenuCommand | null {
    const options = slot.options;
    return options.kind === 'menu' ? menuCommandOf(options.command.trim()) : null;
  }

  /** A pinned bar stands above where menus go, so the menus it opens ride above it in turn. */
  private menuLayer(): { layer: number } | undefined {
    return this.preference.pinned() ? { layer: Z_CONTEXT_MENU_PINNED } : undefined;
  }

  /**
   * A slot that would not run says so twice over: the slot itself flashes, and the reason
   * stands in the strip for a moment, where the keys are otherwise explained.
   */
  private flash(slotIndex: number, reason: HotbarFailure): void {
    this.failedAt.set(slotIndex);
    this.failing.show(slotIndex);
    this.failure.show(reason);
  }
}

/** What is drawn under the pointer as it is carried to a slot. */
interface Ghost {
  readonly name: string;
  readonly picture: string;
  readonly icon: string;
  readonly color: string;
  readonly x: number;
  readonly y: number;
}

function ghostOf({ draft, name, picture }: HotbarCarried): Omit<Ghost, 'x' | 'y'> {
  return {
    name,
    picture,
    icon: hotbarSlotIcon(draft.kind, draft.value, draft.icon),
    color: hotbarSlotColor(draft.kind, draft.color),
  };
}

function sameItems(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}
