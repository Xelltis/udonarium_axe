import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, type Signal, untracked } from '@angular/core';
import { CardGameService } from '@axe/application/card/card-game.service';
import { type AbsentHand, CardHandsService, type HandHolder } from '@axe/application/card/card-hands.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ImageService } from '@axe/application/storage/image.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ProtocolMarksService } from '@axe/application/sync/protocol-marks.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { DRAG_THRESHOLD_PX } from '@axe/core/input/drag-threshold';
import { capturePointer, releasePointer } from '@axe/core/input/pointer-capture';
import { ObjectStore } from '@axe/core/sync/object-store';
import { documentOf, elementsAt, isElementNode } from '@axe/core/util/dom-node';
import { PERF_HAND_OVERVIEW, PERF_HAND_OVERVIEW_CARD, perfCounters } from '@axe/core/util/perf-counters';
import { sameList } from '@axe/core/util/same-list';
import { Card } from '@axe/domain/card/card';
import { characterOfHolder, handHolderOf } from '@axe/domain/card/hand-location';
import { mayHideHandCard, mayRevealHandCard } from '@axe/domain/card/hand-reveal';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole, roleBadgeClass } from '@axe/domain/peer/peer-role';
import {
  carryOutHandDrop,
  type HandDragSource,
  handDropMove,
  handDropTargetOf,
} from '@axe/features/card/hand-drop-target';
import {
  handOrderShown,
  type HandTile,
  handTileMarks,
  sameHandTile,
} from '@axe/features/card/hand-overview/hand-overview-tiles';
import { buildCardReceiverMenu } from '@axe/features/card/hand-rail/hand-card-context-menu';
import { HandDragService } from '@axe/features/card/hand-rail/hand-drag.service';
import { HandSortPreferenceService } from '@axe/features/card/hand-rail/hand-sort-preference.service';
import { CardFacePreviewComponent } from '@axe/ui/components/card-face-preview/card-face-preview.component';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { InHandCoverComponent } from '@axe/ui/components/in-hand-cover/in-hand-cover.component';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** One hand as the list draws it: whose it is, the picture it is shown with, and its cards. */
export interface HandSection {
  readonly hand: HandHolder;
  readonly faceUrl: string;
  readonly tiles: readonly HandTile[];
}

/** A hand left behind as the list draws it: whose it was and its cards as this seat is shown them. */
export interface AbsentHandSection {
  readonly hand: AbsentHand;
  readonly tiles: readonly HandTile[];
}

/** The width and height a card is drawn at in the list, in pixels. */
const TILE_WIDTH_PX = 44;
const TILE_HEIGHT_PX = 62;

/**
 * Everyone's hands at once, one part for each hand the room lists, empty ones too, the seats' and then
 * the characters', each with whose it is, its picture, how many cards it holds and the cards
 * themselves: those of a hand this seat works as it lays its hand out, and the others' in the order
 * their holders arranged them. Each card shows the side the reader is shown, as
 * `CardGameService.shownFaceOf` answers, marked where it lies face up to everyone, or where the reader
 * is shown the front of a card kept from the rest, as the game master is. While the game master looks
 * at the table as another (`CardGameService.cardReader`), the hands listed and the sides shown are
 * that one's, and what this seat may do with them stays its own.
 *
 * A seat that may hold cards carries a card from one hand to another by dragging it, as the rules of
 * `handDropMove` say: to give it, to draw it, or, for the game master, to move it between two others.
 * A press on a card of a hand this seat does not work draws it into the hand its rail works. A guest
 * reads it and does nothing in it, and a seat made a guest while it is open stops at once. The hands
 * of people who have left and of characters taken away are listed to the game master alone, to hand
 * over. Where a room server keeps characters' hands from their owners, or a seat of an older version
 * would not see them, it says so.
 *
 * Each card is read on its own, and a hand is gathered again only as which cards it holds or how one
 * of them shows changes: a card moved about the table elsewhere leaves the list as it was.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'hand-overview-panel',
  templateUrl: './hand-overview-panel.component.html',
  host: { class: 'text-ui-text block h-full overflow-y-auto p-3', 'data-hand-overview': '' },
  imports: [
    InHandCoverComponent,
    CardFacePreviewComponent,
    NgTemplateOutlet,
    UiEmptyStateComponent,
    TextTooltipDirective,
    SafePipe,
    TranslocoModule,
  ],
})
export class HandOverviewPanelComponent {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly protocolMarks = inject(ProtocolMarksService);
  private readonly imageService = inject(ImageService);
  private readonly cardGame = inject(CardGameService);
  private readonly cardHands = inject(CardHandsService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly confirm = inject(ConfirmService);
  private readonly handSort = inject(HandSortPreferenceService);
  protected readonly drag = inject(HandDragService);
  private readonly t = inject(TRANSLATE_FN);

  constructor() {
    effect(() => {
      if (this.drag.card() || !this.pressed?.dragging) return;
      untracked(() => (this.pressed = null));
    });
  }

  protected readonly tileWidthPx = TILE_WIDTH_PX;
  protected readonly tileHeightPx = TILE_HEIGHT_PX;

  /** The colours of the mark the game master's hand carries. */
  protected readonly gameMasterBadge = roleBadgeClass(PeerRole.GameMaster);

  /**
   * Who this seat is, as what it may do and which side of a card it is shown turn on: its user and its
   * role, and whom the cards are shown as (`CardGameService.cardReader`), another while the game master
   * looks at the table as them. Handed on only as one of these changes, not as its cursor moves about
   * the table.
   */
  private readonly seat = computed<string>(() => {
    this.objectChange.trackMyCursor();
    const reader = this.cardGame.cardReader();
    return `${PeerCursor.myCursor?.userId ?? ''}|${PeerCursor.myRole}|${reader.userId}|${reader.seesHidden}`;
  });

  /** Whether this seat may carry cards between the hands, show its own and draw from the others'. */
  protected readonly holdsCards = computed<boolean>(() => {
    this.seat();
    return this.cardHands.mayHoldCards();
  });

  /** Whether this seat may move a card between two hands neither of which is its own. */
  protected readonly movesBetweenHands = computed<boolean>(() => {
    this.seat();
    return this.cardHands.movesBetweenHands();
  });

  /** How the room shows the cards held in hands, which decides what this seat's own may show or hide. */
  private readonly handReveal = this.cardGame.handReveal;

  /** The tiles of each hand the list draws, gathered again only as the hand or one of its tiles changes. */
  private hands = new Map<string, Signal<readonly HandTile[]>>();

  /** Everyone's hands, this seat's own first, as they come and go and as their cards change. */
  readonly sections = computed<readonly HandSection[]>(() => {
    perfCounters.bump(PERF_HAND_OVERVIEW);
    this.objectChange.fileVersion();
    const keptHands = new Map<string, Signal<readonly HandTile[]>>();
    const sections = this.cardHands.holders().map((hand) => {
      const key = `${hand.holder}|${hand.worked}`;
      const tiles = this.hands.get(key) ?? this.tilesOfHand(hand.holder, hand.worked);
      keptHands.set(key, tiles);
      return { hand, faceUrl: this.imageService.getEmptyOr(hand.imageIdentifier).url, tiles: tiles() };
    });
    this.hands = keptHands;
    return sections;
  });

  /**
   * The hands still held for people who have left the room and for characters taken away, which only
   * the game master is shown, to hand them over to a hand still here; on a room server, those held for
   * a guest too. Followed as seats link and leave, as one is made a guest or comes back from being one.
   */
  readonly absentHands = computed<AbsentHand[]>(() => {
    this.objectChange.trackMyCursor();
    if (!this.rolePermission.canEditShared()) return [];
    this.objectChange.networkVersion();
    this.objectChange.collectionOf(Card.aliasName)();
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    for (const card of this.objectStore.getObjects<Card>(Card)) this.objectChange.versionOf(card.identifier)();
    for (const cursor of this.objectStore.getObjects<PeerCursor>(PeerCursor)) {
      this.objectChange.versionOf(cursor.identifier)();
    }
    return this.cardHands.absentHands();
  });

  /** The tiles of each hand left behind the list draws, kept as `hands` keeps those of the hands here. */
  private absentTiles = new Map<string, Signal<readonly HandTile[]>>();

  /**
   * The hands left behind with their cards, faced as the game master is shown every hand, for each to
   * be drawn or moved out of one card at a time as the cards of a hand here are, or handed over whole.
   * None takes a card: a hand left behind is no hand to put one into.
   */
  readonly absentSections = computed<readonly AbsentHandSection[]>(() => {
    const kept = new Map<string, Signal<readonly HandTile[]>>();
    const sections = this.absentHands().map((hand) => {
      const tiles = this.absentTiles.get(hand.holder) ?? this.tilesOfHand(hand.holder, false);
      kept.set(hand.holder, tiles);
      return { hand, tiles: tiles() };
    });
    this.absentTiles = kept;
    return sections;
  });

  /**
   * Whether characters' hands are listed here only to be seen: the room server this seat is in keeps
   * their fronts from their owners, so none may be worked, given to or dealt to.
   */
  protected readonly characterHandsKept = computed<boolean>(() => !this.cardHands.characterHandsOffered());

  /**
   * Whether a seat linked now runs a version that knows nothing of characters' hands, while one is
   * listed, counted as every such notice counts them (`ProtocolMarksService.seatsWithout`): such a seat
   * does not show its owner the cards in a hand of its own piece, and shows its game master that hand
   * as one of somebody who has left.
   */
  protected readonly olderSeats = computed<boolean>(() => {
    if (!this.sections().some((section) => section.hand.kind === 'character')) return false;
    return this.protocolMarks.seatsWithout('handProtocol').length > 0;
  });

  /**
   * Whether a hand would take the card being carried now, lighting it up as a place to let it go: a
   * card from a hand or off the table, as `handDropMove` says it would move.
   */
  protected takesCarried(hand: HandHolder): boolean {
    const source = this.carriedFrom();
    if (!source) return false;
    const move = handDropMove(source, { kind: 'hand', holder: hand.holder }, this.cardHands.carrier());
    return move.kind !== 'none';
  }

  /** Where the card carried now was taken up from, or null while none is carried. */
  private readonly carriedFrom = computed<HandDragSource | null>(() => {
    if (this.drag.card()) return { kind: 'hand', holder: this.drag.from() };
    if (this.drag.tableCard()) return { kind: 'table' };
    return null;
  });

  /** Whether this card of a hand this seat works could be shown to everyone just now. */
  protected mayReveal(tile: HandTile): boolean {
    return this.holdsCards() && mayRevealHandCard(this.handReveal(), { isFront: tile.revealed });
  }

  /** Whether this card of a hand this seat works, shown to everyone, could be laid face down again just now. */
  protected mayHide(tile: HandTile): boolean {
    return this.holdsCards() && mayHideHandCard(this.handReveal(), { isFront: tile.revealed });
  }

  /** Shows a card of a hand this seat works to everyone, where it stays in the hand. */
  protected reveal(tile: HandTile): void {
    this.cardHands.revealInHand(tile.card);
  }

  /** Lays a card of a hand this seat works shown to everyone face down again. */
  protected hide(tile: HandTile): void {
    this.cardHands.hideInHand(tile.card);
  }

  /**
   * Opens the choice of which hand an absent hand goes to, under the button that asked, and hands it
   * over once the game master confirms.
   */
  protected openHandOverMenu(event: MouseEvent, hand: AbsentHand): void {
    event.stopPropagation();
    const box = isElementNode(event.currentTarget) ? event.currentTarget.getBoundingClientRect() : null;
    const at = box ? { x: box.left, y: box.bottom + 2 } : { x: event.clientX, y: event.clientY };
    const menu = buildCardReceiverMenu(
      this.cardHands.receivers(hand.holder),
      (holder) => void this.handOver(hand, holder)
    );
    this.contextMenuService.open(at, menu, this.t('feature.card.overview.handOverTo'));
  }

  private async handOver(hand: AbsentHand, to: string): Promise<void> {
    const receiver = this.cardHands.receivers(hand.holder).find((held) => held.holder === to);
    if (!receiver) return;
    const question = this.t('feature.card.overview.handOverConfirm', {
      from: hand.name,
      to: receiver.name,
      count: hand.count,
    });
    if (!(await this.confirm.ask(question))) return;
    this.cardHands.handOverAbsentHand(hand.holder, to);
  }

  /**
   * The card a tile was pressed on, carried once the pointer moves past the threshold; null while none
   * is. Forgotten once `HandDragService` stops carrying it as it left its hand, its tile gone with it and
   * told of no letting go.
   */
  private pressed: {
    tile: HandTile;
    from: string;
    pointerId: number;
    startX: number;
    startY: number;
    dragging: boolean;
  } | null = null;

  /** Takes hold of a card of a hand, which a move past the threshold then carries. */
  protected onTilePointerDown(event: PointerEvent, tile: HandTile, from: string): void {
    if (!this.holdsCards()) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if ((event.target as Element | null)?.closest('[data-tile-action]')) return;
    event.preventDefault();
    this.pressed = {
      tile,
      from,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
    };
    capturePointer(event.currentTarget, event.pointerId);
  }

  /**
   * Carries the card held once the pointer has moved far enough, the ghost following it over the page
   * the list stands in, a window's own where it was moved out into one.
   */
  protected onTilePointerMove(event: PointerEvent): void {
    const pressed = this.pressed;
    if (!pressed || pressed.pointerId !== event.pointerId) return;
    if (!pressed.dragging) {
      if (Math.hypot(event.clientX - pressed.startX, event.clientY - pressed.startY) < DRAG_THRESHOLD_PX) return;
      pressed.dragging = true;
      this.drag.begin(pressed.tile.card, pressed.from, event.clientX, event.clientY, documentOf(event.currentTarget));
      return;
    }
    this.drag.move(event.clientX, event.clientY);
  }

  /**
   * Lets go of a card carried from a hand where the pointer is, which moves it as `handDropMove` says.
   * A press that carried it nowhere draws a card of another's hand into this seat's own, as the list
   * of one other hand did. Every move is checked again as it is made, so a card or a hand gone
   * meanwhile moves nothing.
   */
  protected onTilePointerUp(event: PointerEvent): void {
    const pressed = this.pressed;
    if (!pressed || pressed.pointerId !== event.pointerId) return;
    this.pressed = null;
    releasePointer(event.currentTarget, event.pointerId);
    if (!pressed.dragging) {
      this.drawFrom(pressed.tile, pressed.from);
      return;
    }
    this.drag.end();
    const target = handDropTargetOf(elementsAt(event.clientX, event.clientY, documentOf(event.currentTarget)));
    const move = handDropMove({ kind: 'hand', holder: pressed.from }, target, this.cardHands.carrier());
    carryOutHandDrop(move, pressed.tile.card, this.cardHands);
  }

  /** Lets go of a card the browser stopped carrying, moving nothing. */
  protected onTilePointerCancel(event: PointerEvent): void {
    const pressed = this.pressed;
    if (!pressed || pressed.pointerId !== event.pointerId) return;
    this.pressed = null;
    releasePointer(event.currentTarget, event.pointerId);
    if (pressed.dragging) this.drag.end();
  }

  /**
   * Draws a card of a hand this seat does not work into the hand its rail works, from the keys, the
   * button over the card being pressed with them; a press of the pointer draws it as it is let go of
   * (see `onTilePointerUp`).
   */
  protected drawByKey(event: MouseEvent, tile: HandTile, from: string): void {
    if (event.detail !== 0) return;
    this.drawFrom(tile, from);
  }

  /** Draws a card of a hand this seat does not work into the hand its rail works; nothing from one it works. */
  private drawFrom(tile: HandTile, from: string): void {
    if (!this.holdsCards() || this.cardHands.canHoldFor(from)) return;
    this.cardHands.draw(tile.card, from);
  }

  /**
   * The tiles of one hand in the order the list lays it out, gathered again only as which cards it
   * holds, their order, how this seat lays out the hands it works, or how one of them shows changes.
   * The tile of each card is kept, read again only as that card, the files or this seat changes, for
   * as long as the card stays in the hand, and let go of once it leaves.
   */
  private tilesOfHand(holder: string, worked: boolean): Signal<readonly HandTile[]> {
    const cards = this.cardHands.handOf(holder);
    let shown = new Map<Card, Signal<HandTile>>();
    return computed<readonly HandTile[]>(
      () => {
        const sort = worked ? this.handSort.sort() : 'manual';
        const kept = new Map<Card, Signal<HandTile>>();
        const tiles = handOrderShown(cards(), worked, sort).map((card) => {
          const tile = shown.get(card) ?? this.tileOf(card);
          kept.set(card, tile);
          return tile();
        });
        shown = kept;
        return tiles;
      },
      { equal: (a, b) => sameList(a, b) }
    );
  }

  /**
   * How one card shows in the list, read again only as the card, the files, this seat or the character
   * holding the hand it is in changes. Which side the reader is shown turns on this seat's role and
   * whom it looks at the table as, which `seat` follows, so it is not read again each time this seat's
   * cursor changes for anything else, and on who owns the character, whose piece is followed for it.
   */
  private tileOf(card: Card): Signal<HandTile> {
    return computed<HandTile>(
      () => {
        perfCounters.bump(PERF_HAND_OVERVIEW_CARD);
        this.objectChange.versionOf(card.identifier)();
        this.objectChange.fileVersion();
        this.seat();
        const piece = characterOfHolder(handHolderOf(card.location.name) ?? '');
        if (piece !== null) this.objectChange.versionOf(piece)();
        const face = untracked(() => this.cardGame.shownFaceOf(card));
        const kept = untracked(() => this.cardGame.keepsHandOf(card));
        return {
          card,
          side: face.side,
          imageUrl: this.imageService.getEmptyOr(face.image).url,
          ...handTileMarks(card, face.side, kept),
          name: face.side === 'front' ? card.name : '',
        };
      },
      { equal: sameHandTile }
    );
  }
}
