import { computed, inject, Injectable } from '@angular/core';
import { CardFlipCutInService } from '@axe/application/card/card-flip-cut-in.service';
import { comesOutOfAnotherHand, keepsFaceUpOutOfAnotherHand } from '@axe/application/card/face-up-draw';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { HandheldDeskService } from '@axe/application/handheld/handheld-desk.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import type { ImageFile } from '@axe/core/storage/image-file';
import { ObjectStore } from '@axe/core/sync/object-store';
import { clamp } from '@axe/core/util/clamp';
import { Card, CardState } from '@axe/domain/card/card';
import { planDeal } from '@axe/domain/card/card-deal';
import { CardStack } from '@axe/domain/card/card-stack';
import {
  brokenCardOffset,
  drawnCardOffset,
  splitPileIndexes,
  splitPileOffset,
} from '@axe/domain/card/card-stack-spread';
import { selectHandCardsOf } from '@axe/domain/card/hand-cards';
import { isKeptBy } from '@axe/domain/card/hand-keeper';
import { isCharacterHolder } from '@axe/domain/card/hand-location';
import { DEFAULT_HAND_REVEAL, entersHandFaceUp, type HandReveal } from '@axe/domain/card/hand-reveal';
import { findTrumpPairs, selectExtraJokers, trumpRankOf } from '@axe/domain/card/trump-card';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { canRoleEdit } from '@axe/domain/peer/peer-role';

const DISCARD_STACK_OFFSET = 150;

export interface CardSeat {
  userId: string;
  name: string;
  /** Whether the seat is the game master's. */
  isGameMaster: boolean;
}

/**
 * The name a seat goes by where cards are given or dealt to it: the one it sits under, or the start
 * of its user id where it has none.
 */
export function seatLabelOf(seat: CardSeat): string {
  return seat.name.length > 0 ? seat.name : seat.userId.slice(0, 6);
}

export interface DealResult {
  dealt: number;
  participants: number;
}

/** The side of a card a place shows a seat, and the picture of that side, or null where it has none. */
export interface CardFaceShown {
  readonly side: 'front' | 'back';
  readonly image: ImageFile | null;
}

/**
 * Whom a place that shows the room's cards and hands shows them as: a user, by their id, and whether
 * they see what is kept back from the players.
 */
export interface CardReader {
  readonly userId: string;
  readonly seesHidden: boolean;
}

/** A hand a stack is dealt into, by whose it is, the name chat gives it, and whether chat may name it. */
export interface DealReceiver {
  readonly holder: string;
  readonly name: string;
  /** Whether the room may be told of the cards dealt into it; those of a hand it may not are left out of chat. */
  readonly told: boolean;
}

@Injectable({ providedIn: 'root' })
export class CardGameService {
  private readonly objectStore = inject(ObjectStore);
  private readonly desk = inject(HandheldDeskService);
  private readonly chatMessageService = inject(ChatMessageService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly disclosure = inject(DisclosureService);
  private readonly flipCutIn = inject(CardFlipCutInService);
  private readonly tabletop = inject(TabletopService);
  private readonly vision = inject(VisionService);

  /**
   * How the room shows the cards held in hands, followed so that whatever offers to show or hide a
   * card offers it again when the game master changes it. Read without making the room's config where
   * there is none yet: each holder chooses until there is.
   */
  readonly handReveal = computed<HandReveal>(() => {
    this.objectChange.collectionOf('config')();
    this.objectChange.versionOf('Config')();
    return this.handRevealNow();
  });

  /** Your own user id. Outside a room it is not on the cursor yet, so the peer context answers instead. */
  myUserId(): string {
    return PeerCursor.myUserId;
  }

  /**
   * Puts cards into a hand, in the order given after what the hand already holds, ending any peek at
   * them. This is the one way every card enters a hand, and the one place that decides its facing:
   * face up, shown to everyone, where the room shows every hand, unless it comes out of another's hand
   * (`comesOutOfAnotherHand`) where that may not stay face up; face down, shown to the one keeping the hand
   * alone, otherwise. `holder` is whose hand it is, a seat's or a character's. It asks nobody's leave:
   * whoever calls it has.
   */
  enterHand(cards: readonly Card[], holder: string): void {
    const reveal = this.handRevealNow();
    const keepsFaceUp = keepsFaceUpOutOfAnotherHand(PeerCursor.isMyselfGameMaster);
    const baseOrder = Date.now();
    cards.forEach((card, index) => {
      card.toHand(holder, baseOrder + index, entersHandFaceUp(reveal, comesOutOfAnotherHand(card), keepsFaceUp));
    });
  }

  /** The room's way of showing hands as it stands this moment, for a change made now. */
  handRevealNow(): HandReveal {
    return this.objectStore.get<Config>('Config')?.handReveal ?? DEFAULT_HAND_REVEAL;
  }

  /**
   * Who can hold cards, judged the same way the hand rail judges it: each seat linked now that may
   * play, once, though a seat that loaded the page again may still have the cursor it left behind. A
   * seat going by a user id that opens with the mark of a character's hand holds none, as its hand
   * would be read as a character's.
   */
  participants(): CardSeat[] {
    const seen = new Set<string>();
    const seats = PeerCursor.linkedCursors()
      .filter((cursor) => cursor.userId.length > 0 && !isCharacterHolder(cursor.userId) && canRoleEdit(cursor.role))
      .filter((cursor) => !seen.has(cursor.userId) && Boolean(seen.add(cursor.userId)))
      .map((cursor) => ({ userId: cursor.userId, name: cursor.name, isGameMaster: cursor.isGameMaster }));

    const myUserId = this.myUserId();
    if (
      myUserId.length > 0 &&
      !isCharacterHolder(myUserId) &&
      canRoleEdit(PeerCursor.myRole) &&
      !seats.some((seat) => seat.userId === myUserId)
    ) {
      seats.unshift({
        userId: myUserId,
        name: PeerCursor.myCursor?.name ?? '',
        isGameMaster: PeerCursor.isMyselfGameMaster,
      });
    }
    return seats;
  }

  /**
   * Whether this seat may see and change a card's front: its picture, its name, its words and its
   * data. The game master always may; any other seat as {@link Card.isFrontOpenTo} says, which is
   * never for a card inside a stack.
   */
  canReadFront(card: Card): boolean {
    return card.isFrontOpenTo(this.permission.canSeeHidden());
  }

  /**
   * Whether a place that shows a card on its own shows this seat its front rather than its back: the
   * seat may read the front, as {@link canReadFront} answers, and the front came, which a room server
   * keeps from a seat it is not for (`Card.isFaceWithheld`).
   */
  showsFront(card: Card): boolean {
    return !card.isFaceWithheld && this.canReadFront(card);
  }

  /**
   * Whom a place that shows the room's cards and hands to the reader shows them as: this seat, or, while
   * the game master looks at the table as another (`VisionService.previewAsUserId`), that one, a player
   * or a guest, who sees nothing kept back from the players. A preview only ever narrows what the game
   * master is shown, so a seat that does not see what is kept back is always read as itself. What this
   * seat may do with a card or a hand is never asked of it: that stays this seat's own whoever it looks
   * as. Read in a computed, it follows this seat's role and the preview.
   */
  cardReader(): CardReader {
    const seesHidden = this.permission.canSeeHidden();
    const preview = this.vision.previewAsUserId();
    if (seesHidden && preview) return { userId: preview, seesHidden: false };
    return { userId: this.myUserId(), seesHidden };
  }

  /**
   * The side of a card a place that shows it on its own shows the reader (`cardReader`): its front
   * where the reader may read it as `Card.isFrontOpenTo` answers and the front came, which a room server
   * keeps from a seat it is not for (`Card.isFaceWithheld`), and its back otherwise, with the picture of
   * that side, or null where the card has none. The words laid over it are those `Card.wordsShownOn`
   * picks for that side. Without a preview it answers as {@link showsFront} does. A card held face down in a hand shows
   * its back to everybody while hands are read on phones (`HandheldDeskService.keepsQuiet`).
   */
  shownFaceOf(card: Card): CardFaceShown {
    const reader = this.cardReader();
    const isQuiet = card.isInAnyHand && !card.isFront && this.desk.keepsQuiet();
    return !isQuiet && !card.isFaceWithheld && card.isFrontOpenTo(reader.seesHidden, reader.userId)
      ? { side: 'front', image: card.frontImage }
      : { side: 'back', image: card.backImage };
  }

  /**
   * Whether the reader (`cardReader`) keeps the hand a card is in, as `keeperOfHolder` answers: the one
   * shown its front while it lies face down there.
   */
  keepsHandOf(card: Card): boolean {
    return isKeptBy(card.location.name, this.cardReader().userId);
  }

  /** Whether this seat may open a card's sheet: its disclosure lets the seat see it, and so does its front. */
  canOpenSheet(card: Card): boolean {
    return this.disclosure.canView(card) && this.canReadFront(card);
  }

  /**
   * Whether this seat may turn a card over, peek at it or take it into a hand: a seat that may change
   * the table, for a card no other seat connected now is peeking at, the game master included.
   */
  canHandle(card: Card): boolean {
    return this.permission.canEditTabletop() && !card.isPeekedByAnother;
  }

  /**
   * Turns a card face up for everyone, ending any peek, and plays its sound and the cut-in tied to it.
   * False, with nothing done, where this seat may not handle the card.
   */
  faceUp(card: Card): boolean {
    if (!this.canHandle(card)) return false;
    card.faceUp();
    SoundEffect.play(PresetSound.cardDraw);
    this.flipCutIn.playFor(card);
    return true;
  }

  /**
   * Turns a card face down, ending any peek, and plays its sound. False, with nothing done, where this
   * seat may not handle the card.
   */
  faceDown(card: Card): boolean {
    if (!this.canHandle(card)) return false;
    card.faceDown();
    SoundEffect.play(PresetSound.cardDraw);
    return true;
  }

  /**
   * Turns a card over as a double tap does: face down when this seat sees its face without peeking at
   * it, and face up otherwise. False, with nothing done, where this seat may not handle the card.
   */
  flip(card: Card): boolean {
    return card.isVisible && !card.isPeeking ? this.faceDown(card) : this.faceUp(card);
  }

  /**
   * Lays a card face down with its face shown to this seat alone, and plays its sound. False, with
   * nothing done, where this seat may not handle the card or has no user id yet.
   */
  peek(card: Card): boolean {
    const myUserId = this.myUserId();
    if (myUserId.length < 1 || !this.canHandle(card)) return false;
    card.state = CardState.BACK;
    card.owner = myUserId;
    SoundEffect.play(PresetSound.cardDraw);
    return true;
  }

  /**
   * Takes cards into this seat's hand, leaving out any this seat may not handle, and plays one sound
   * when it took any. Gives back the cards it took; none while this seat has no user id yet.
   */
  takeToHand(cards: readonly Card[]): Card[] {
    const myUserId = this.myUserId();
    if (myUserId.length < 1) return [];
    const taken = cards.filter((card) => this.canHandle(card));
    this.enterHand(taken, myUserId);
    if (taken.length > 0) SoundEffect.play(PresetSound.cardDraw);
    return taken;
  }

  /**
   * Puts loose cards into a stack one after another, each on its top or at its bottom, leaving out any
   * this seat may not handle, as a card put into a stack is no longer anybody's to peek at. Gives back
   * the cards it put in.
   */
  putIntoStack(stack: CardStack, cards: readonly Card[], at: 'top' | 'bottom'): Card[] {
    const taken = cards.filter((card) => this.canHandle(card));
    for (const card of taken) {
      if (at === 'top') stack.putOnTop(card);
      else stack.putOnBottom(card);
    }
    return taken;
  }

  /**
   * Whether this seat may lay a new stack of cards on the table, as gathering loose cards, splitting a
   * stack and laying a hand down do: where it may make things (`RolePermissionService.canMake`), as a
   * stack laid is a thing made on the table, though its cards were there before. Each of those ways
   * asks it, and so do the menus and buttons that offer them. Merging a stack into another lays none
   * more than there were, and the discard stack is where discarded cards go, so neither asks it.
   */
  mayLayStack(): boolean {
    return this.permission.canMake('thing');
  }

  /**
   * Gathers loose cards into a new stack lying where `origin` lies and turned as it is, the first of
   * them on top, leaving out any this seat may not handle. Null, with no stack made, where this seat
   * may not handle `origin` itself or may not lay a stack (`mayLayStack`).
   */
  stackUp(origin: Card, cards: readonly Card[]): CardStack | null {
    if (!this.canHandle(origin) || !this.mayLayStack()) return null;
    const stack = CardStack.create(this.t('feature.cardStack.defaultName'));
    stack.location.x = origin.location.x;
    stack.location.y = origin.location.y;
    stack.posZ = origin.posZ;
    stack.location.name = origin.location.name;
    stack.rotate = origin.rotate;
    stack.zindex = origin.zindex;
    this.putIntoStack(stack, cards, 'bottom');
    return stack;
  }

  /**
   * Takes a card out of a stack, its top card unless another of its cards is given, and lays it beside
   * the stack: down and to the right, the `index`th card of one draw a step further along. Null where
   * the stack holds no such card.
   */
  drawCard(stack: CardStack, index = 0, chosen?: Card): Card | null {
    const card = stack.drawCard(chosen ?? stack.topCard);
    if (!card) return null;
    stack.update();
    const offset = drawnCardOffset(index, this.tabletop.gridSize());
    card.location.x += offset.x;
    card.location.y += offset.y;
    card.setLocation(stack.location.name);
    return card;
  }

  /**
   * Draws up to `count` cards off the top of a stack one after another, laid beside it, and gives
   * them back; as many as the stack holds where it asks for more, and none for a count that is no
   * whole number of cards.
   */
  drawCards(stack: CardStack, count: number): Card[] {
    const wanted = clamp(Number.isFinite(count) ? Math.floor(count) : 0, 0, stack.cards.length);
    const cards: Card[] = [];
    for (let index = 0; index < wanted; index++) {
      const card = this.drawCard(stack, index);
      if (!card) break;
      cards.push(card);
    }
    return cards;
  }

  /** Draws the top card of a stack into this seat's hand. Null, with nothing drawn, while this seat has no user id yet. */
  drawToHand(stack: CardStack): Card | null {
    const myUserId = this.myUserId();
    if (myUserId.length < 1) return null;
    const card = this.drawCard(stack);
    if (card) this.enterHand([card], myUserId);
    return card;
  }

  /**
   * Scatters a stack's cards loose where it lay, as they lie, takes the empty stack away and plays the
   * sound of it. Gives back the cards, the bottom one first.
   */
  breakUp(stack: CardStack): Card[] {
    const cards = stack.drawCardAll().reverse();
    const gridSize = this.tabletop.gridSize();
    for (const card of cards) {
      const offset = brokenCardOffset(gridSize);
      card.location.x += offset.x;
      card.location.y += offset.y;
      card.toTopmost();
      card.setLocation(stack.location.name);
    }
    stack.setLocation('graveyard');
    stack.destroy();
    SoundEffect.play(PresetSound.cardShuffle);
    return cards;
  }

  /** How many piles a stack is split into: one for each participant, each counted once. */
  splitSeats(): number {
    return this.participants().length;
  }

  /**
   * Deals a stack's cards in turn into one new stack for each participant, laid beside it, takes it
   * away and plays the sound of it. Gives back the new stacks; none, with nothing done, where fewer
   * than two seats play. The cards go into the new stacks before it goes, as a room server takes
   * away with a stack all it still holds. None, with nothing done, where this seat may not lay a stack
   * (`mayLayStack`).
   */
  split(stack: CardStack): CardStack[] {
    const count = this.splitSeats();
    if (count < 2 || !this.mayLayStack()) return [];
    const gridSize = this.tabletop.gridSize();
    const piles: CardStack[] = [];
    for (let i = 0; i < count; i++) {
      const pile = CardStack.create(stack.name);
      const offset = splitPileOffset(gridSize);
      pile.location.x = stack.location.x + offset.x;
      pile.location.y = stack.location.y + offset.y;
      pile.posZ = stack.posZ;
      pile.location.name = stack.location.name;
      pile.rotate = stack.rotate;
      pile.toTopmost();
      piles.push(pile);
    }
    const cards = stack.drawCardAll();
    splitPileIndexes(cards.length, count).forEach((pile, index) => piles[pile].putOnBottom(cards[index]));
    stack.setLocation('graveyard');
    stack.destroy();
    SoundEffect.play(PresetSound.cardDraw);
    return piles;
  }

  /** The cards in a hand, a seat's or a character's, in the order they were taken into it. */
  handCardsOf(holder: string): Card[] {
    return selectHandCardsOf(this.objectStore.getObjects<Card>(Card), holder);
  }

  /**
   * Shuffles a stack and deals all of it evenly into the participants' hands, one card at a time in
   * the order they sit, announcing the deal in chat, as {@link dealTo} does.
   *
   * Given `to`, the user ids of the participants picked, it deals only to those of them still here
   * and names them in chat; left out, it deals to every participant. Jokers beyond `keepJokerCount`
   * are put back on the bottom of the stack rather than dealt.
   */
  dealAll(cardStack: CardStack, to?: readonly string[], keepJokerCount = 1): DealResult {
    const seats = to ? this.participants().filter((seat) => to.includes(seat.userId)) : this.participants();
    const receivers = seats.map<DealReceiver>((seat) => ({ holder: seat.userId, name: seatLabelOf(seat), told: true }));
    return this.dealTo(cardStack, receivers, to !== undefined, keepJokerCount);
  }

  /**
   * Shuffles a stack and deals all of it evenly into the hands given, one card at a time in the order
   * given, and announces the deal in chat: naming the hands where `naming`, and only those the room may
   * be told of, counting only the cards dealt into those. It asks nobody's leave: whoever calls it has
   * picked the hands. Jokers beyond `keepJokerCount` are put back on the bottom of the stack rather than
   * dealt. With no hand to deal into, a system message says so and nothing moves.
   */
  dealTo(cardStack: CardStack, receivers: readonly DealReceiver[], naming: boolean, keepJokerCount = 1): DealResult {
    if (receivers.length < 1) {
      this.chatMessageService.sendSystemNotice('card', encodeI18nMessage('feature.cardStack.message.noSeats'));
      return { dealt: 0, participants: 0 };
    }

    cardStack.shuffle();
    const excluded = new Set(selectExtraJokers(cardStack.cards, keepJokerCount).map((card) => card.identifier));
    const drawn = cardStack.drawCardAll();
    const cards = drawn.filter((card) => !excluded.has(card.identifier));
    for (const card of drawn.filter((card) => excluded.has(card.identifier))) cardStack.putOnBottom(card);
    if (cards.length < 1) return { dealt: 0, participants: receivers.length };

    const plan = planDeal(cards.length, receivers.length);
    receivers.forEach((receiver, index) => {
      this.enterHand(
        plan.indexes[index].map((cardIndex) => cards[cardIndex]),
        receiver.holder
      );
    });

    SoundEffect.play(PresetSound.cardDraw);
    const told = receivers.flatMap((receiver, index) => (receiver.told ? [{ receiver, index }] : []));
    if (told.length > 0) {
      const dealt = {
        count: told.reduce((sum, { index }) => sum + plan.indexes[index].length, 0),
        players: told.length,
      };
      this.chatMessageService.sendSystemNotice(
        'card',
        naming
          ? encodeI18nMessage('feature.cardStack.message.dealtTo', {
              ...dealt,
              names: told.map(({ receiver }) => receiver.name).join('・'),
            })
          : encodeI18nMessage('feature.cardStack.message.dealt', dealt)
      );
    }
    return { dealt: cards.length, participants: receivers.length };
  }

  /**
   * Discards every pair of the same rank among the cards, face up, onto the discard stack on the
   * table, and announces it under the name `by` gives, this seat's unless another is given; nothing is
   * said where it is null.
   *
   * The discard stack is created if the table has none. Returns the pairs discarded, empty when
   * there were none.
   */
  discardPairs(cards: readonly Card[], by: string | null = PeerCursor.myCursor?.name ?? ''): Card[][] {
    const pairs = findTrumpPairs(cards);
    if (pairs.length < 1) return [];

    const stack = this.findOrCreateDiscardStack();
    for (const pair of pairs) {
      for (const card of pair) {
        card.faceUp();
        stack.putOnTop(card);
      }
    }

    SoundEffect.play(PresetSound.cardPut);
    if (by !== null) {
      this.chatMessageService.sendSystemNotice(
        'card',
        encodeI18nMessage('feature.card.message.discardedPairs', {
          name: by,
          ranks: pairs.map((pair) => this.rankLabel(pair[0])).join('・'),
        })
      );
    }
    return pairs;
  }

  /**
   * Lays cards on the table as one new stack, face down to everyone and held by nobody, in the order
   * given with the first on top, where a new discard stack is laid, beside it, saying nothing. It asks
   * only whether this seat may lay a stack (`mayLayStack`), and is null, with nothing done, where it
   * may not; leave to take the cards is the caller's to have.
   *
   * Each card is turned face down before it leaves where it was for the stack, so that it never lies
   * on the table face up.
   */
  layDown(cards: readonly Card[]): CardStack | null {
    if (!this.mayLayStack()) return null;
    const stack = this.stackAtDiscardSpot(this.t('feature.cardStack.defaultName'), 1);
    for (const card of cards) {
      card.faceDown();
      stack.putOnBottom(card);
    }
    return stack;
  }

  private rankLabel(card: Card): string {
    const rank = trumpRankOf(card);
    return typeof rank === 'number' ? String(rank) : '?';
  }

  private findOrCreateDiscardStack(): CardStack {
    const name = this.t('feature.card.discardStackName');
    const existing = this.objectStore
      .getObjects<CardStack>(CardStack)
      .find((stack) => stack.name === name && stack.location.name === 'table');
    return existing ?? this.stackAtDiscardSpot(name);
  }

  /**
   * A new, empty stack of the name, laid on the table above the other cards: where a discard stack is
   * first laid, or that many places to its right, so that it does not cover the discard stack.
   */
  private stackAtDiscardSpot(name: string, placesRight = 0): CardStack {
    const stack = CardStack.create(name);
    stack.location.name = 'table';
    stack.location.x = DISCARD_STACK_OFFSET * (1 + placesRight);
    stack.location.y = DISCARD_STACK_OFFSET;
    stack.toTopmost();
    return stack;
  }
}
