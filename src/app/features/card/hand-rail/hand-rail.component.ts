import { NgClass } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { CardGameService } from '@axe/application/card/card-game.service';
import { CardHandsService, type HandHolder } from '@axe/application/card/card-hands.service';
import { HandRailService } from '@axe/application/card/hand-rail.service';
import { HandheldDeskService } from '@axe/application/handheld/handheld-desk.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { PointerCoordinate } from '@axe/application/input/pointer-device.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { WidgetLayoutService } from '@axe/application/ui/widget-layout.service';
import { WIDGET_HAND_RAIL } from '@axe/application/ui/widget-place';
import { capturePointer, releasePointer } from '@axe/core/input/pointer-capture';
import { ObjectStore } from '@axe/core/sync/object-store';
import { clamp } from '@axe/core/util/clamp';
import { documentOf, elementsAt, isElementNode } from '@axe/core/util/dom-node';
import { Card } from '@axe/domain/card/card';
import { isHandCardOf } from '@axe/domain/card/hand-cards';
import { mayHideHandCard, mayRevealHandCard } from '@axe/domain/card/hand-reveal';
import { sortHandCards } from '@axe/domain/card/hand-sort';
import { findTrumpPairs } from '@axe/domain/card/trump-card';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { DOCK_TOOL_COLUMN_MOST_PX, dockInsetsOf, isDockBand } from '@axe/domain/ui/panel-dock';
import {
  carryOutHandDrop,
  handDropMove,
  type HandDropTarget,
  handDropTargetOf,
} from '@axe/features/card/hand-drop-target';
import {
  buildCardReceiverMenu,
  buildHandSortMenu,
  buildPlayDroppedCardMenu,
  buildRailHolderMenu,
} from '@axe/features/card/hand-rail/hand-card-context-menu';
import { reorderHandCards, selectHandCards } from '@axe/features/card/hand-rail/hand-cards';
import { HandDragService } from '@axe/features/card/hand-rail/hand-drag.service';
import {
  fitHandFanOptions,
  HAND_CARD_HEIGHT_PX,
  HAND_CARD_WIDTH_PX,
  HAND_FAN_ARC_PX,
  HandCardLayout,
  handFanDropIndex,
  HandFanOptions,
  handFanWidthPx,
  layoutHandFan,
} from '@axe/features/card/hand-rail/hand-fan';
import { HandSortPreferenceService } from '@axe/features/card/hand-rail/hand-sort-preference.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { CardFacePreviewComponent } from '@axe/ui/components/card-face-preview/card-face-preview.component';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { InHandCoverComponent } from '@axe/ui/components/in-hand-cover/in-hand-cover.component';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { TableBoundDirective } from '@axe/ui/directives/table-bound.directive';
import { type DockToolHead, ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';
import { TranslocoModule } from '@jsverse/transloco';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'hand-rail',
  templateUrl: './hand-rail.component.html',
  imports: [
    InHandCoverComponent,
    DraggableDirective,
    TableBoundDirective,
    ToolDockDirective,
    NgClass,
    TranslocoModule,
    CardFacePreviewComponent,
    UiEmptyStateComponent,
  ],
})
export class HandRailComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly dock = inject(PanelDockService);
  private readonly layout = inject(WidgetLayoutService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly viewport = inject(ViewportService);
  private readonly mobileLayout = inject(MobileLayoutService);
  protected readonly isCompact = this.viewport.isCompact;
  protected readonly isTouch = this.viewport.isTouch;
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly selectionSignalService = inject(SelectionSignalService);
  private readonly tableFocus = inject(TableFocusService);
  private readonly tablePick = inject(TablePickService);
  private readonly tabletopService = inject(TabletopService);
  protected readonly rail = inject(HandRailService);
  /** The head it is drawn with docked, over its own bar of buttons, which closes it as that bar does. */
  protected readonly dockHead: DockToolHead = { icon: 'style', label: 'app.fab.hand', hide: () => this.close() };
  protected readonly drag = inject(HandDragService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly roomPanels = inject(RoomPanelService);
  private readonly cardGame = inject(CardGameService);
  private readonly cardHands = inject(CardHandsService);
  protected readonly desk = inject(HandheldDeskService);
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly confirm = inject(ConfirmService);
  private readonly handSort = inject(HandSortPreferenceService);

  private dragPending: { card: Card; startX: number; startY: number; dragging: boolean } | null = null;
  private activePointerId: number | null = null;

  private readonly railRef = viewChild<ElementRef<HTMLElement>>('rail');
  private readonly toolDock = viewChild(ToolDockDirective);
  private readonly fanRef = viewChild<ElementRef<HTMLElement>>('fan');
  private savedLeft: string | null = null;
  private savedTop: string | null = null;

  constructor() {
    effect(() => {
      if (this.drag.card() || !this.dragPending?.dragging) return;
      untracked(() => this.forgetDragEndedElsewhere());
    });
    effect((onCleanup) => {
      const el = this.railRef()?.nativeElement;
      if (!el) return;
      const toolDock = this.toolDock();
      const { height: viewportHeight } = this.viewportSize();
      const isMobile = this.mobileLayout.isActive();

      const place = () => {
        if (untracked(() => toolDock?.docking())) return;
        if (!isMobile && this.savedLeft !== null && this.savedTop !== null) {
          el.style.left = this.savedLeft;
          el.style.top = this.savedTop;
          return;
        }
        const kept = isMobile ? null : this.layout.spotOf(WIDGET_HAND_RAIL);
        if (kept) {
          const spot = untracked(() => this.layout.keepInView(kept, el.offsetWidth, el.offsetHeight));
          el.style.left = `${spot.left}px`;
          el.style.top = `${spot.top}px`;
          return;
        }
        const range = untracked(() => this.dock.tableRange());
        const bottom = isMobile ? viewportHeight * this.mobileLayout.tableRatio() : range.bottom;
        const centered = range.left + (range.width - el.offsetWidth) / 2;
        el.style.left = `${clamp(centered, range.left, Math.max(range.left, range.right - el.offsetWidth))}px`;
        el.style.top = `${Math.max(range.top + 8, bottom - el.offsetHeight - 8)}px`;
      };

      place();
      const settle = requestAnimationFrame(place);

      onCleanup(() => {
        cancelAnimationFrame(settle);
        const before = untracked(() => toolDock?.docking()?.before);
        this.savedLeft = before ? `${before.left}px` : el.style.left;
        this.savedTop = before ? `${before.top}px` : el.style.top;
      });
    });

    const clearTouchSelection = (event: Event) => {
      if (!this.isTouch() || this.hovered() === null) return;
      const rail = this.railRef()?.nativeElement;
      if (rail && rail.contains(event.target as Node)) return;
      this.hovered.set(null);
    };
    document.addEventListener('pointerdown', clearTouchSelection, true);

    const onResize = () => this.viewportSize.set({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener('pointerdown', clearTouchSelection, true);
      window.removeEventListener('resize', onResize);
    });
  }

  readonly canHoldCards = computed(() => this.rolePermission.canEditTabletop());

  /** The hand the rail works: this seat's own, or another it may work that was picked on the rail. */
  protected readonly holder = this.cardHands.railHolder;

  /** The cards of the hand the rail works, read again as any card changes, so a card shown is marked at once. */
  readonly cards = computed<Card[]>(() => {
    this.objectChange.collectionOf(Card.aliasName)();
    this.objectChange.trackMyCursor();
    const holder = this.holder();
    const all = this.objectStore.getObjects<Card>(Card);
    for (const card of all) this.objectChange.versionOf(card.identifier)();
    return selectHandCards(all, holder);
  });

  /**
   * The hands the rail may be turned to, by name, the one it works ticked: shown only where this seat
   * works more than its own, as the owner of a character holding a hand, or the game master.
   */
  protected readonly railChoices = computed<readonly HandHolder[]>(() => {
    const holders = this.cardHands.holders().filter((held) => held.worked);
    return holders.length > 1 ? holders : [];
  });

  /** The name of the hand the rail works where it is a character's, and empty for this seat's own. */
  protected readonly workedName = computed<string>(() => {
    const holder = this.holder();
    const held = this.cardHands.holders().find((each) => each.holder === holder);
    return held && held.kind === 'character' ? held.name : '';
  });

  /** Opens the choice of which hand the rail works, under the button that asked for it. */
  protected openRailChoice(event: MouseEvent): void {
    event.stopPropagation();
    const box = isElementNode(event.currentTarget) ? event.currentTarget.getBoundingClientRect() : null;
    const at = box ? { x: box.left, y: box.bottom + 2 } : { x: event.clientX, y: event.clientY };
    const menu = buildRailHolderMenu(this.railChoices(), this.holder(), (holder) =>
      this.cardHands.chooseRailHolder(holder)
    );
    this.contextMenuService.open(at, menu, this.t('feature.card.hand.whose'));
  }

  /** The way this browser lays the hand out. */
  protected readonly sort = this.handSort.sort;

  /**
   * The hand as the rail lays it out: in the order arranged by hand, or sorted the way this browser
   * picked, which leaves that order as it is.
   */
  protected readonly shownCards = computed<Card[]>(() => sortHandCards(this.cards(), this.sort()));

  /**
   * Whether dragging a card along the rail rearranges the hand, which it does only while the hand is
   * laid out as arranged by hand.
   */
  protected readonly reordersByHand = computed(() => this.sort() === 'manual');

  protected readonly cardWidthPx = HAND_CARD_WIDTH_PX;
  protected readonly cardHeightPx = HAND_CARD_HEIGHT_PX;
  protected readonly fanHeightPx = HAND_CARD_HEIGHT_PX + HAND_FAN_ARC_PX;

  private readonly viewportSize = signal({ width: window.innerWidth, height: window.innerHeight });

  /**
   * How the hand is fanned out: fitted to the table's part of the screen, or, docked in a column at
   * the left or the right, to the column: as it is drawn beside a panel, and as wide as a column of tools
   * alone may be otherwise, since that takes its width from the rail.
   */
  private readonly fanOptions = computed<HandFanOptions>(() => {
    const columns = this.dock.columns();
    const side = this.toolDock()?.side() ?? null;
    if (side !== null && !isDockBand(side)) {
      return fitHandFanOptions(this.dock.holdsPanel(side) ? columns[side] : DOCK_TOOL_COLUMN_MOST_PX);
    }
    const insets = dockInsetsOf(columns);
    return fitHandFanOptions(this.viewportSize().width - insets.left - insets.right);
  });
  protected readonly fanWidthPx = computed(() => handFanWidthPx(this.fanOptions()));

  protected readonly hovered = signal<string | null>(null);
  protected readonly draggingId = signal<string | null>(null);
  private readonly insertAt = signal<number | null>(null);

  private readonly fanLayout = computed(() => layoutHandFan(this.shownCards().length, this.fanOptions()));

  private readonly previewIndex = computed(() => {
    const cards = this.shownCards();
    const dragging = this.draggingId();
    const insertAt = this.insertAt();
    const from = dragging ? cards.findIndex((card) => card.identifier === dragging) : -1;
    const order = insertAt === null || from < 0 ? cards : reorderHandCards(cards, from, insertAt);
    return new Map(order.map((card, index) => [card.identifier, index]));
  });

  private layoutOf(card: Card): HandCardLayout | undefined {
    return this.fanLayout()[this.previewIndex().get(card.identifier) ?? -1];
  }

  protected cardTransform(card: Card): string {
    const layout = this.layoutOf(card);
    if (!layout) return '';
    if (this.draggingId() === card.identifier) {
      return `translate(${layout.leftPx}px, ${layout.topPx}px) rotate(${layout.rotateDeg}deg) scale(0.94)`;
    }
    if (this.hovered() === card.identifier) {
      return `translate(${layout.leftPx}px, -10px) scale(1.35)`;
    }
    return `translate(${layout.leftPx}px, ${layout.topPx}px) rotate(${layout.rotateDeg}deg)`;
  }

  protected cardZIndex(card: Card): number {
    if (this.hovered() === card.identifier) return this.cards().length + 1;
    return this.layoutOf(card)?.zIndex ?? 0;
  }

  protected isDragging(card: Card): boolean {
    return this.draggingId() === card.identifier;
  }

  protected imageUrl(card: Card): string {
    return card.frontImage?.url ?? '';
  }

  protected displayName(card: Card): string {
    return card.name.length ? card.name : this.t('feature.card.hand.unnamed');
  }

  protected playFaceUp(card: Card, focus = true): void {
    card.playFaceUp();
    SoundEffect.play(PresetSound.cardDraw);
    this.afterPlay(card, focus);
  }

  protected playFaceDown(card: Card, focus = true): void {
    card.playFaceDown();
    SoundEffect.play(PresetSound.cardPut);
    this.afterPlay(card, focus);
  }

  private afterPlay(card: Card, focus: boolean): void {
    card.toTopmost();
    card.update();
    this.objectChange.notifyChanged(card.identifier);
    this.selectionSignalService.selectObject(card.identifier, card.aliasName);
    if (focus) this.tableFocus.focusOn(card);
  }

  protected readonly pairCount = computed(() => findTrumpPairs(this.cards()).length);

  /** How the room shows the cards held in hands, which decides what this hand may show or hide. */
  private readonly handReveal = this.cardGame.handReveal;

  /** Whether the room lets anybody show a card from their hand at all. */
  protected readonly revealOffered = computed(() => this.handReveal() !== 'none');

  /** Whether the room lets a card shown from a hand be laid face down again. */
  protected readonly hideOffered = computed(() => this.handReveal() === 'each');

  /** Whether this seat may lay the whole hand on the table, as a new stack (`CardGameService.mayLayStack`). */
  protected readonly layDownOffered = computed(() => this.cardGame.mayLayStack());

  /** How many cards in this hand could be shown just now. */
  protected readonly revealableCount = computed(
    () => this.cards().filter((card) => mayRevealHandCard(this.handReveal(), card)).length
  );

  /** How many cards shown from this hand could be laid face down again just now. */
  protected readonly hideableCount = computed(
    () => this.cards().filter((card) => mayHideHandCard(this.handReveal(), card)).length
  );

  /** Whether this card could be shown to everyone just now. */
  protected mayReveal(card: Card): boolean {
    return mayRevealHandCard(this.handReveal(), card);
  }

  /** Whether this card, shown to everyone, could be laid face down again just now. */
  protected mayHide(card: Card): boolean {
    return mayHideHandCard(this.handReveal(), card);
  }

  /** Shows one card to everyone, where it stays in the hand. */
  protected revealCard(card: Card): void {
    this.cardHands.revealInHand(card);
  }

  /** Lays one card shown from the hand face down again. */
  protected hideCard(card: Card): void {
    this.cardHands.hideInHand(card);
  }

  /** Shows every card in the hand the rail works to everyone, once the reader confirms it. */
  protected async revealHand(): Promise<void> {
    const count = this.cards().length;
    const holder = this.holder();
    if (this.revealableCount() < 1) return;
    if (!(await this.confirm.ask(this.t('feature.card.hand.revealHandConfirm', { count })))) return;
    this.cardHands.revealHand(holder);
  }

  /** Lays every card shown from the hand the rail works face down again. */
  protected hideHand(): void {
    this.cardHands.hideHand(this.holder());
  }

  /** The other hands a card from the hand the rail works can be given to, as they come and go from the room. */
  protected readonly giveTargets = computed<HandHolder[]>(() => this.cardHands.receivers(this.holder()));

  /** Opens the choice of who to give the card to, under the button that asked for it. */
  protected openGiveMenu(event: MouseEvent, card: Card): void {
    event.stopPropagation();
    const box = isElementNode(event.currentTarget) ? event.currentTarget.getBoundingClientRect() : null;
    const at = box ? { x: box.left, y: box.bottom + 2 } : { x: event.clientX, y: event.clientY };
    const menu = buildCardReceiverMenu(this.giveTargets(), (holder) => this.cardHands.give(card, holder));
    this.contextMenuService.open(at, menu, this.t('feature.card.hand.giveTo'));
  }

  /** Opens the choice of how the hand is laid out, under the button that asked for it. */
  protected openSortMenu(event: MouseEvent): void {
    event.stopPropagation();
    const box = isElementNode(event.currentTarget) ? event.currentTarget.getBoundingClientRect() : null;
    const at = box ? { x: box.left, y: box.bottom + 2 } : { x: event.clientX, y: event.clientY };
    const menu = buildHandSortMenu(this.sort(), (sort) => this.handSort.setSort(sort), this.t);
    this.contextMenuService.open(at, menu, this.t('feature.card.hand.sortBy'));
  }

  /** Opens the list of everyone's hands, where cards are drawn from the other hands and given to them. */
  protected openHandOverview(): void {
    this.roomPanels.open('handOverview');
  }

  protected discardPairs(): void {
    this.cardHands.discardPairs(this.holder());
  }

  /** Lays the whole hand the rail works on the table as one face-down stack, once the reader confirms it. */
  protected async discardHand(): Promise<void> {
    const count = this.cards().length;
    const holder = this.holder();
    if (count < 1) return;
    if (!(await this.confirm.ask(this.t('feature.card.hand.discardHandConfirm', { count })))) return;
    this.cardHands.discardHand(holder);
  }

  protected close(): void {
    this.rail.close();
  }

  protected onCardPointerDown(event: PointerEvent, card: Card): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button')) return;
    event.preventDefault();
    this.activePointerId = event.pointerId;
    this.dragPending = { card, startX: event.clientX, startY: event.clientY, dragging: false };
    capturePointer(event.currentTarget, event.pointerId);
  }

  protected onCardPointerMove(event: PointerEvent): void {
    const pending = this.dragPending;
    if (!pending || this.activePointerId !== event.pointerId) return;
    if (!pending.dragging) {
      if (Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY) < 6) return;
      pending.dragging = true;
      this.hovered.set(null);
      this.draggingId.set(pending.card.identifier);
      this.drag.begin(pending.card, this.holder(), event.clientX, event.clientY, documentOf(event.currentTarget));
    } else {
      this.drag.move(event.clientX, event.clientY);
    }
    this.insertAt.set(this.insertIndexAt(event.clientX, event.clientY));
  }

  private insertIndexAt(clientX: number, clientY: number): number | null {
    const fan = this.fanRef()?.nativeElement;
    if (!fan || !this.reordersByHand()) return null;
    if (!elementsAt(clientX, clientY).some((element) => element.closest('.hand-rail'))) return null;
    return handFanDropIndex(clientX - fan.getBoundingClientRect().left, this.cards().length, this.fanOptions());
  }

  protected setHovered(card: Card | null): void {
    if (this.isTouch()) return;
    this.hovered.set(card?.identifier ?? null);
  }

  protected onCardPointerUp(event: PointerEvent): void {
    const pending = this.dragPending;
    if (!pending || this.activePointerId !== event.pointerId) return;
    this.dragPending = null;
    this.activePointerId = null;
    this.releaseCapture(event);
    const insertAt = this.insertAt();
    const wasDragging = pending.dragging;
    const previousSelection = this.hovered();
    this.endDragState();
    if (!wasDragging) {
      if (this.isTouch() && previousSelection !== pending.card.identifier) {
        this.hovered.set(pending.card.identifier);
      }
      return;
    }

    const target = handDropTargetOf(elementsAt(event.clientX, event.clientY));
    if (target.kind === 'rail') {
      if (insertAt !== null) this.reorderTo(pending.card, insertAt);
      return;
    }
    if (target.kind !== 'none') {
      this.dropOnHands(pending.card, target);
      return;
    }

    if (!this.tablePick.faceAt(event.clientX, event.clientY)) return;

    const local = this.tablePick.landingAt(event.clientX, event.clientY);
    const card = pending.card;
    const menu = buildPlayDroppedCardMenu((faceUp) => this.playAt(card, local, faceUp), this.t);
    this.contextMenuService.open({ x: event.clientX, y: event.clientY }, menu, this.displayName(card));
  }

  /**
   * Lets a card dragged out of the hand the rail works go over the list of everyone's hands: given to
   * the hand it was let go of over where that is another, and nothing otherwise. Checked again as it is
   * given, so a card or a hand gone meanwhile moves nothing.
   */
  private dropOnHands(card: Card, target: HandDropTarget): void {
    const move = handDropMove({ kind: 'hand', holder: this.holder() }, target, this.cardHands.carrier());
    carryOutHandDrop(move, card, this.cardHands);
  }

  /**
   * Lays a card dragged out of the hand where it was dropped, face up or face down as was picked.
   *
   * Nothing is laid once the card has left the hand the rail works while the choice was open, as when
   * somebody drew it.
   */
  private playAt(card: Card, at: PointerCoordinate, faceUp: boolean): void {
    if (!isHandCardOf(card, this.holder())) return;
    card.location.x = at.x - (card.size * this.gridSize) / 2;
    card.location.y = at.y - (card.size * this.gridSize) / 2;
    card.posZ = at.z;
    if (faceUp) this.playFaceUp(card, false);
    else this.playFaceDown(card, false);
  }

  protected onCardPointerCancel(event: PointerEvent): void {
    if (this.activePointerId !== event.pointerId) return;
    this.dragPending = null;
    this.activePointerId = null;
    this.releaseCapture(event);
    this.endDragState();
  }

  /**
   * Forgets a card carried out of the rail whose carrying `HandDragService` ended as the card left the
   * hand: the card of the rail it was pressed on is gone, and is told of no letting go.
   */
  private forgetDragEndedElsewhere(): void {
    this.dragPending = null;
    this.activePointerId = null;
    this.endDragState();
  }

  private endDragState(): void {
    this.drag.end();
    this.draggingId.set(null);
    this.insertAt.set(null);
    this.hovered.set(null);
  }

  private releaseCapture(event: PointerEvent): void {
    releasePointer(event.currentTarget, event.pointerId);
  }

  /** Moves a card of the hand the rail works into the gap it was let go of in, as `CardHandsService.arrange` arranges it. */
  private reorderTo(card: Card, insertAt: number): void {
    const cards = this.cards();
    const from = cards.findIndex((entry) => entry.identifier === card.identifier);
    if (from < 0) return;
    this.cardHands.arrange(this.holder(), reorderHandCards(cards, from, insertAt));
  }

  private get gridSize(): number {
    return this.tabletopService.gridSize();
  }
}
