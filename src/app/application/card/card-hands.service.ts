import { computed, inject, Injectable, type Signal, signal, untracked } from '@angular/core';
import {
  CardGameService,
  type DealReceiver,
  type DealResult,
  seatLabelOf,
} from '@axe/application/card/card-game.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import { sameList } from '@axe/core/util/same-list';
import { Card } from '@axe/domain/card/card';
import type { CardStack } from '@axe/domain/card/card-stack';
import { characterHolding } from '@axe/domain/card/hand-keeper';
import { characterHolderOf, handHolderOf, isCharacterHolder, isHeldBy } from '@axe/domain/card/hand-location';
import { mayHideHandCard, mayRevealHandCard } from '@axe/domain/card/hand-reveal';
import { GameCharacter } from '@axe/domain/character/game-character';
import { shownImageIdentifier } from '@axe/domain/character/shown-image';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { canRoleEdit, canRoleEditShared } from '@axe/domain/peer/peer-role';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';

/** One hand of the room, as the list of everyone's hands and the choices of whom a card goes to name it. */
export interface HandHolder {
  /**
   * Whose hand it is, as a card's place in it names it after `hand:`: for a seat, its user id; for a
   * character, `@` and the character's identifier.
   */
  readonly holder: string;
  /** What holds the hand: a seat in the room, or a character. */
  readonly kind: 'seat' | 'character';
  /**
   * The name it goes by on this seat's screen: the seat's, or the start of its user id where it sits
   * under none; the character's as `PieceNameService.shown` names it.
   */
  readonly name: string;
  /** The identifier of the picture it is shown with, the seat's own or the character's; empty for none. */
  readonly imageIdentifier: string;
  /** Whether it is the game master's seat. */
  readonly isGameMaster: boolean;
  /** Whether it is this seat's own hand. */
  readonly isMine: boolean;
  /** Whether this seat may work it as the one holding it, as {@link CardHandsService.canHoldFor} answers. */
  readonly worked: boolean;
  /**
   * Whether it may be named to this seat as a hand for a card to go to: every seat's, and a character's
   * that holds a hand where what holds the room takes such hands and its name is not kept from this seat.
   */
  readonly offered: boolean;
}

/** A hand still holding cards for somebody who has left the room, or for a character taken away. */
export interface AbsentHand {
  /** Whose hand it is, as a card's place in it names it after `hand:`. */
  readonly holder: string;
  /** Whether it was a seat's or a character's. */
  readonly kind: 'seat' | 'character';
  /**
   * The name a seat goes by: that of its cursor while one is in the room, a guest's or one a room
   * server keeps after they leave, else the name it last spoke under in chat, else the words for
   * somebody who has left with the start of its user id; for a character, the words for one taken away.
   */
  readonly name: string;
  readonly count: number;
  /**
   * Whether a seat's hand is held for somebody still here as a guest, who holds no cards on a room
   * server, rather than for somebody who has left.
   */
  readonly watching: boolean;
}

function sameHolder(a: HandHolder, b: HandHolder): boolean {
  return (
    a.holder === b.holder &&
    a.kind === b.kind &&
    a.name === b.name &&
    a.imageIdentifier === b.imageIdentifier &&
    a.isGameMaster === b.isGameMaster &&
    a.isMine === b.isMine &&
    a.worked === b.worked &&
    a.offered === b.offered
  );
}

/**
 * The hands of the room, told apart by who holds each (`holder`, what a card's place names after
 * `hand:`), a seat or a character, rather than taken for the seats alone: which hands there are and
 * what each is called, the cards in each, who a card may go to, what this seat may do with each and
 * which it works on its rail, and every move of a card from one hand to another, into one off the
 * table or out of one onto it, each checked again as it is made. Every place that lists the hands or
 * carries a card between them asks here, so they all list and allow the same; and whether what holds
 * the room takes characters' hands at all is answered here alone (`characterHandsOffered`).
 */
@Injectable({ providedIn: 'root' })
export class CardHandsService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly cardGame = inject(CardGameService);
  private readonly chatMessageService = inject(ChatMessageService);
  private readonly serverFeatures = inject(ServerFeaturesService);
  private readonly vision = inject(VisionService);
  private readonly names = inject(PieceNameService);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * Whether characters' hands may be worked and offered in this room: always among peers and outside
   * a room server, and on a room server only once it has let this seat in at a version that takes
   * them, an older one keeping their fronts from their owners. While it does not, a character's hand
   * already in the room is listed for its cards to be seen and drawn, and nothing more. Read in a
   * computed, it follows the version.
   */
  characterHandsOffered(): boolean {
    return this.serverFeatures.supports('characterHands');
  }

  /** The cards held in each hand of the room, each hand in the order its holder arranged it. */
  private readonly held = computed<ReadonlyMap<string, readonly Card[]>>(() => {
    this.objectChange.collectionOf(Card.aliasName)();
    const hands = new Map<string, Card[]>();
    for (const card of this.objectStore.getObjects<Card>(Card)) {
      this.objectChange.versionOf(card.identifier)();
      const holder = handHolderOf(card.location.name);
      if (holder === null) continue;
      const hand = hands.get(holder);
      if (hand) hand.push(card);
      else hands.set(holder, [card]);
    }
    for (const hand of hands.values()) hand.sort((a, b) => a.handOrder - b.handOrder);
    return hands;
  });

  /** The holders of the hands held for characters, the ones with cards in them whatever the piece says. */
  private readonly characterHolders = computed<ReadonlySet<string>>(
    () => new Set([...this.held().keys()].filter((holder) => isCharacterHolder(holder))),
    { equal: (a, b) => a.size === b.size && [...a].every((holder) => b.has(holder)) }
  );

  /**
   * The hands of the seats the room lists, this seat's own first and the rest in the order their
   * seats sit: one for each seat linked now that may hold cards, with none or many, as they come and go
   * and as their names, pictures and roles change.
   */
  private readonly seatHolders = computed<readonly HandHolder[]>(
    () => {
      this.objectChange.networkVersion();
      this.objectChange.collectionOf(PeerCursor.aliasName)();
      this.objectChange.trackMyCursor();
      for (const cursor of this.objectStore.getObjects<PeerCursor>(PeerCursor)) {
        this.objectChange.versionOf(cursor.identifier)();
      }
      const me = this.myHolder();
      const holders = this.cardGame.participants().map<HandHolder>((seat) => {
        const cursor = seat.userId === me ? PeerCursor.myCursor : PeerCursor.findByUserId(seat.userId);
        return {
          holder: seat.userId,
          kind: 'seat',
          name: seatLabelOf(seat),
          imageIdentifier: cursor?.imageIdentifier ?? '',
          isGameMaster: seat.isGameMaster,
          isMine: seat.userId === me,
          worked: this.canHoldFor(seat.userId),
          offered: true,
        };
      });
      return [...holders.filter((held) => held.isMine), ...holders.filter((held) => !held.isMine)];
    },
    { equal: (a, b) => sameList(a, b, sameHolder) }
  );

  /**
   * The hands of the characters the room lists to this seat, in the order the pieces were made: each
   * piece that holds a hand, or has cards in one, that may be listed to this seat (see
   * {@link mayListPiece}), as pieces come and go, are put out of sight or in the graveyard, change
   * hands and are renamed.
   */
  private readonly pieceHolders = computed<readonly HandHolder[]>(
    () => {
      this.objectChange.collectionOf(GameCharacter.aliasName)();
      this.objectChange.trackMyCursor();
      this.serverFeatures.protocolVersion();
      const withCards = this.characterHolders();
      const listed: HandHolder[] = [];
      for (const piece of this.objectStore.getObjects<GameCharacter>(GameCharacter)) {
        this.objectChange.versionOf(piece.identifier)();
        const holder = characterHolderOf(piece.identifier);
        if (!piece.holdsHand && !withCards.has(holder)) continue;
        if (!this.mayListPiece(piece)) continue;
        listed.push({
          holder,
          kind: 'character',
          name: this.names.shown(piece),
          imageIdentifier: shownImageIdentifier(piece.imageDataElement, piece.detailDataElement),
          isGameMaster: false,
          isMine: false,
          worked: this.canHoldFor(holder),
          offered: piece.holdsHand && this.characterHandsOffered() && this.vision.mayBeNamed(piece),
        });
      }
      return listed;
    },
    { equal: (a, b) => sameList(a, b, sameHolder) }
  );

  /**
   * The hands the room lists to this seat: the seats', this seat's own first, then the characters'.
   * Handed on only as one of them changes, not each time a cursor or a piece moves about the table.
   */
  readonly holders = computed<readonly HandHolder[]>(() => [...this.seatHolders(), ...this.pieceHolders()], {
    equal: (a, b) => sameList(a, b, sameHolder),
  });

  /** The holders of the hands this seat may work, its own first, as they change. */
  readonly workedHolders = computed<readonly string[]>(
    () => this.holders().flatMap((held) => (held.worked ? [held.holder] : [])),
    { equal: (a, b) => sameList(a, b) }
  );

  private readonly chosenRailHolder = signal('');

  /**
   * The hand this seat's rail works: the one picked on it, while this seat may still work it, and this
   * seat's own otherwise. Playing, giving, arranging, discarding and showing from the rail, and drawing
   * from another hand, all go to it.
   */
  readonly railHolder = computed<string>(() => {
    const worked = this.workedHolders();
    const chosen = this.chosenRailHolder();
    return chosen.length > 0 && worked.includes(chosen) ? chosen : this.myHolder();
  });

  /** Has the rail work another hand this seat may work, or its own again. */
  chooseRailHolder(holder: string): void {
    this.chosenRailHolder.set(holder);
  }

  private readonly hands = new Map<string, Signal<readonly Card[]>>();

  /**
   * The cards in a hand, in the order its holder arranged them, handed on only as which cards it
   * holds or their order changes: a card that turns over or a card moved about the table elsewhere
   * leaves it as it was.
   *
   * The one handed out is kept for those who ask again while the hand holds cards. One kept for a hand
   * that holds none is let go of as the next new one is made, so that the hands asked for once, as each
   * character's whose menu was opened, do not pile up over a session; who still holds it still follows
   * the hand.
   */
  handOf(holder: string): Signal<readonly Card[]> {
    let hand = this.hands.get(holder);
    if (!hand) {
      const held = untracked(this.held);
      for (const kept of this.hands.keys()) if (!held.has(kept)) this.hands.delete(kept);
      hand = computed(() => this.held().get(holder) ?? [], { equal: (a, b) => sameList(a, b) });
      this.hands.set(holder, hand);
    }
    return hand;
  }

  /** Whose hand this seat holds its own cards in: its user id, empty until it has one. */
  myHolder(): string {
    return this.cardGame.myUserId();
  }

  /** Whether this seat may hold cards and carry them about at all, which every role but a guest may. */
  mayHoldCards(): boolean {
    return this.permission.canEditTabletop();
  }

  /**
   * Whether this seat may work a hand as the one who holds it: play from it, give from it, show or
   * hide its cards, arrange it and draw into it. Only while it may hold cards: its own hand, and the
   * hand of a character here, where characters' hands are offered, that it owns or, as the game
   * master, any.
   */
  canHoldFor(holder: string): boolean {
    if (holder.length < 1 || !this.mayHoldCards()) return false;
    if (!isCharacterHolder(holder)) return holder === this.myHolder();
    const piece = characterHolding(holder);
    if (!piece || !this.characterHandsOffered()) return false;
    return this.permission.isGameMaster() || (piece.owner.length > 0 && piece.owner === this.myHolder());
  }

  /**
   * Whether this seat may have a character hold a hand, or let go of one: the game master for any
   * piece and a player for one it owns, where characters' hands are offered. A guest may not.
   */
  mayHoldHandFor(piece: GameCharacter): boolean {
    if (!this.mayHoldCards() || !this.characterHandsOffered()) return false;
    return this.permission.isGameMaster() || (piece.owner.length > 0 && piece.owner === this.myHolder());
  }

  /** Has a character hold a hand of its own. False, with nothing done, where this seat may not. */
  holdHand(piece: GameCharacter): boolean {
    if (!this.mayHoldHandFor(piece) || piece.holdsHand) return false;
    piece.handHeld = '1';
    return true;
  }

  /**
   * Has a character let go of its hand, which it may only while the hand is empty. False, with nothing
   * done, where this seat may not or cards are still held in it.
   */
  releaseHand(piece: GameCharacter): boolean {
    if (!this.mayHoldHandFor(piece) || !piece.holdsHand) return false;
    if (this.cardGame.handCardsOf(characterHolderOf(piece.identifier)).length > 0) return false;
    piece.handHeld = '';
    return true;
  }

  /** Whether this seat may move a card from any hand to any other, which the game master alone may. */
  movesBetweenHands(): boolean {
    return this.mayHoldCards() && this.permission.isGameMaster();
  }

  /**
   * Who this seat is as far as carrying a card between hands turns on it: the hand its rail works,
   * every hand it may work, whether it may hold cards, whether it may move one between any two, and
   * every hand offered to it for a card to go to.
   */
  carrier(): {
    readonly mine: string;
    readonly worked: readonly string[];
    readonly holdsCards: boolean;
    readonly movesBetweenHands: boolean;
    readonly offered: readonly string[];
  } {
    return {
      mine: this.railHolder(),
      worked: this.workedHolders(),
      holdsCards: this.mayHoldCards(),
      movesBetweenHands: this.movesBetweenHands(),
      offered: this.holders().flatMap((held) => (held.offered ? [held.holder] : [])),
    };
  }

  /**
   * The name a hand goes by: as the room lists it, else as a seat's hand left behind is named (see
   * `absentHands`), else the start of whose it is for a character's hand the room does not list.
   */
  nameOf(holder: string): string {
    const listed = this.listed(holder);
    if (listed) return listed.name;
    return isCharacterHolder(holder) ? holder.slice(0, 6) : this.absentSeatName(holder);
  }

  /**
   * The hands whose cards this seat comes across, to draw them from or, as the game master, to move
   * them out of: every hand the room lists to it, and for the game master the hands left behind by
   * those gone and by characters taken away (`absentHands`), whose cards it is shown as it is shown
   * those of every hand.
   */
  handsReached(): Set<string> {
    const reached = new Set(this.holders().map((held) => held.holder));
    if (canRoleEditShared(PeerCursor.myRole)) for (const hand of this.absentHands()) reached.add(hand.holder);
    return reached;
  }

  /** The hands a card held in `from` may go to: every hand offered to this seat but that one. */
  receivers(from: string): HandHolder[] {
    return this.holders().filter((held) => held.offered && held.holder !== from);
  }

  /**
   * Gives a card from a hand this seat works to another hand offered to it, face down so only the one
   * keeping it sees its face, even one that had been shown, unless the room shows every hand, and says
   * in chat whose hand gave a card to whose without saying which. False, with nothing moved, where the
   * card has left that hand, this seat may no longer work it, or the hand it is for is no longer one
   * offered to it.
   */
  give(card: Card, to: string): boolean {
    const from = handHolderOf(card.location.name);
    if (from === null || from === to || !this.canHoldFor(from) || !this.isHeldIn(card, from)) return false;
    const receiver = this.offered(to);
    if (!receiver) return false;
    this.cardGame.enterHand([card], receiver.holder);
    SoundEffect.play(PresetSound.cardPut);
    this.tell([from, to], 'feature.card.message.gaveFromHand', { from: this.saidName(from), to: this.saidName(to) });
    return true;
  }

  /**
   * Draws a card from another hand into one this seat works, the rail's unless another is named, and
   * says so in chat. False, with nothing moved, where this seat may not work that hand, the card has
   * left the hand it was in or is gone, or that hand is the same or no longer one this seat reaches
   * (`handsReached`).
   */
  draw(card: Card, from: string, into: string = this.railHolder()): boolean {
    if (from === into || !this.canHoldFor(into) || !this.isHeldIn(card, from) || !this.handsReached().has(from)) {
      return false;
    }
    this.cardGame.enterHand([card], into);
    SoundEffect.play(PresetSound.cardDraw);
    this.tell([from, into], 'feature.card.message.drewFromHand', {
      from: this.saidName(from),
      to: this.saidName(into),
    });
    return true;
  }

  /**
   * Moves a card from one hand to another that are neither this seat's to give from nor to draw into,
   * as the game master may, and says in chat who moved a card from whose hand to whose without saying
   * which. False, with nothing moved, where this seat is not the game master, the card has left that
   * hand or is gone, that hand is no longer one this seat reaches (`handsReached`), or the other no
   * longer one offered.
   */
  move(card: Card, from: string, to: string): boolean {
    if (!this.movesBetweenHands() || from === to || !this.isHeldIn(card, from) || !this.handsReached().has(from)) {
      return false;
    }
    const receiver = this.offered(to);
    if (!receiver) return false;
    this.cardGame.enterHand([card], receiver.holder);
    SoundEffect.play(PresetSound.cardPut);
    this.tell([from, to], 'feature.card.message.movedBetweenHands', {
      name: this.myName(),
      from: this.saidName(from),
      to: this.saidName(to),
    });
    return true;
  }

  /**
   * Takes a card lying loose on the table into a hand: this seat's own as `CardGameService.takeToHand`
   * does, and another this seat works in the same way, without a word; or another offered to it,
   * saying in chat whose without saying which card. False, with nothing moved, where the card is gone
   * or in a hand already, this seat may not handle it, as while another seat peeks at it, or the hand
   * is no longer one this seat works or is offered.
   */
  takeFromTable(card: Card, to: string): boolean {
    if (!this.isStored(card) || card.isInAnyHand || !this.cardGame.canHandle(card)) return false;
    if (to === this.myHolder()) return this.cardGame.takeToHand([card]).length > 0;
    if (this.canHoldFor(to)) {
      this.cardGame.enterHand([card], to);
      SoundEffect.play(PresetSound.cardDraw);
      return true;
    }
    const receiver = this.offered(to);
    if (!receiver) return false;
    this.cardGame.enterHand([card], receiver.holder);
    SoundEffect.play(PresetSound.cardPut);
    this.tell([to], 'feature.card.message.putIntoHand', { name: this.myName(), to: this.saidName(to) });
    return true;
  }

  /**
   * Shows a card of a hand this seat works to everyone, face up where it stays in the hand, and plays
   * its sound, saying nothing in chat. False, with nothing done, where this seat may not work the hand
   * it is in, or the room's way of showing hands does not let it.
   */
  revealInHand(card: Card): boolean {
    if (!this.worksHandOf(card) || !mayRevealHandCard(this.cardGame.handRevealNow(), card)) return false;
    card.faceUp();
    SoundEffect.play(PresetSound.cardDraw);
    return true;
  }

  /**
   * Lays a card shown in a hand this seat works face down again, so only the one keeping the hand sees
   * its face, and plays its sound, saying nothing in chat. False, with nothing done, where this seat
   * may not work the hand it is in, or the room's way of showing hands does not let it.
   */
  hideInHand(card: Card): boolean {
    if (!this.worksHandOf(card) || !mayHideHandCard(this.cardGame.handRevealNow(), card)) return false;
    card.faceDown();
    SoundEffect.play(PresetSound.cardDraw);
    return true;
  }

  /**
   * Shows every card of a hand this seat works to everyone, as the room's way of showing hands lets it,
   * and says in chat whose hand and how many cards it holds, naming none of them. Gives back how many it
   * turned; none, with nothing said, where it turned none or this seat may not work the hand.
   */
  revealHand(holder: string): number {
    if (!this.canHoldFor(holder)) return 0;
    const reveal = this.cardGame.handRevealNow();
    const cards = this.cardGame.handCardsOf(holder);
    const turned = cards.filter((card) => mayRevealHandCard(reveal, card));
    if (turned.length < 1) return 0;
    for (const card of turned) card.faceUp();
    SoundEffect.play(PresetSound.cardDraw);
    this.tell([holder], 'feature.card.message.revealedHand', { name: this.saidName(holder), count: cards.length });
    return turned.length;
  }

  /**
   * Lays every card shown in a hand this seat works face down again, as the room's way of showing
   * hands lets it, and says in chat whose hand, and nothing more. Gives back how many it turned; none,
   * with nothing said, where it turned none or this seat may not work the hand.
   */
  hideHand(holder: string): number {
    if (!this.canHoldFor(holder)) return 0;
    const reveal = this.cardGame.handRevealNow();
    const turned = this.cardGame.handCardsOf(holder).filter((card) => mayHideHandCard(reveal, card));
    if (turned.length < 1) return 0;
    for (const card of turned) card.faceDown();
    SoundEffect.play(PresetSound.cardDraw);
    this.tell([holder], 'feature.card.message.hidHand', { name: this.saidName(holder) });
    return turned.length;
  }

  /**
   * Arranges a hand this seat works by hand, as the rail's drag does: the cards given first, in the
   * order given, and the rest of the hand after them in the order they were arranged, which every seat
   * is shown and lays out by unless it sorts its own hand otherwise. Plays the sound of it and says
   * nothing in chat. False, with nothing done, where this seat may not work the hand, a card given is
   * not held in it, or one is given twice.
   */
  arrange(holder: string, order: readonly Card[]): boolean {
    if (!this.canHoldFor(holder)) return false;
    const held = this.cardGame.handCardsOf(holder);
    const named = new Set(order);
    if (named.size !== order.length || order.some((card) => !held.includes(card))) return false;
    const arranged = [...order, ...held.filter((card) => !named.has(card))];
    arranged.forEach((card, index) => {
      if (card.handOrder === index) return;
      card.handOrder = index;
      card.update();
      this.objectChange.notifyChanged(card.identifier);
    });
    SoundEffect.play(PresetSound.cardPick);
    return true;
  }

  /**
   * Lays every card of a hand this seat works on the table as one new stack, face down to everyone and
   * held by nobody, as `CardGameService.layDown` does, and says how many and whose. Null, with nothing
   * done, where this seat may not work the hand, it holds no cards, or this seat may not lay a stack
   * (`CardGameService.mayLayStack`).
   */
  discardHand(holder: string): CardStack | null {
    if (!this.canHoldFor(holder)) return null;
    const cards = this.cardGame.handCardsOf(holder);
    if (cards.length < 1) return null;
    const stack = this.cardGame.layDown(cards);
    if (!stack) return null;
    SoundEffect.play(PresetSound.cardPut);
    this.tell([holder], 'feature.card.message.discardedHand', { name: this.saidName(holder), count: cards.length });
    return stack;
  }

  /**
   * Discards every pair of the same rank in a hand this seat works, face up, onto the discard stack, as
   * `CardGameService.discardPairs` does, naming whose hand in chat where the room may be told it.
   */
  discardPairs(holder: string): Card[][] {
    if (!this.canHoldFor(holder)) return [];
    const by = this.mayTellOf([holder]) ? this.saidName(holder) : null;
    return this.cardGame.discardPairs(this.cardGame.handCardsOf(holder), by);
  }

  /**
   * The name each user last spoke under in chat, for the hands of those who have left. It is looked
   * for again only as lines are said or taken away, not each time a card moves.
   */
  private readonly lastSpokenNames = computed(() => {
    this.objectChange.collectionOf(ChatMessage.aliasName)();
    const latest = new Map<string, ChatMessage>();
    for (const message of this.objectStore.getObjects<ChatMessage>(ChatMessage)) {
      if (message.isSystem || !message.isDisplayable || (message.name ?? '').length < 1) continue;
      const before = latest.get(message.from);
      if (!before || message.timestamp > before.timestamp) latest.set(message.from, message);
    }
    return new Map([...latest].map(([userId, message]) => [userId, message.name]));
  });

  /**
   * The hands still holding cards for those no longer here, found from the cards in them, the longest
   * first: of users who have left the room, and of characters taken away. A character's hand is not
   * counted while the character is here, wherever it is and whoever owns it.
   *
   * Somebody connected is not absent whatever their role, and nor is this seat, except on a room
   * server for a guest, who holds no cards there: a hand held for a guest's user id, as one left in a
   * SkyWay table loaded into the room and claimed by a guest, may be handed over. A cursor left behind
   * by somebody no longer linked, as a room server may keep one, does not keep their hand from it.
   */
  absentHands(): AbsentHand[] {
    const mayHold = Network.transport === 'server' ? (cursor: PeerCursor) => canRoleEdit(cursor.role) : () => true;
    const cursors = PeerCursor.linkedCursors();
    const present = new Set(cursors.filter(mayHold).map((cursor) => cursor.userId));
    const here = new Set(cursors.map((cursor) => cursor.userId));
    present.add(this.myHolder());
    const counts = new Map<string, number>();
    for (const card of this.objectStore.getObjects<Card>(Card)) {
      const holder = handHolderOf(card.location.name);
      if (holder === null) continue;
      if (isCharacterHolder(holder) ? characterHolding(holder) !== null : present.has(holder)) continue;
      counts.set(holder, (counts.get(holder) ?? 0) + 1);
    }
    return [...counts]
      .map(([holder, count]): AbsentHand => {
        if (isCharacterHolder(holder)) {
          return {
            holder,
            kind: 'character',
            name: this.t('feature.card.overview.goneCharacter'),
            count,
            watching: false,
          };
        }
        return { holder, kind: 'seat', name: this.absentSeatName(holder), count, watching: here.has(holder) };
      })
      .sort((a, b) => b.count - a.count);
  }

  /**
   * The name a seat's hand no longer listed goes by: that of their cursor while one is in the room, a
   * guest's or one a room server keeps after they leave, else the name they last spoke under in chat,
   * else the words for somebody who has left, with the start of their user id to tell one such hand
   * from another.
   */
  private absentSeatName(holder: string): string {
    const guest = this.objectStore.getObjects<PeerCursor>(PeerCursor).find((cursor) => cursor.userId === holder);
    const named = guest?.name || this.lastSpokenNames().get(holder);
    return named || this.t('feature.card.overview.leftSeat', { id: holder.slice(0, 6) });
  }

  /**
   * Hands every card of an absent hand to a hand offered to this seat, in the order they were held and
   * faced as a card entering a hand is, and says so in chat without saying which cards. Only the game
   * master may.
   *
   * Checked again as it is done: nothing moves, and 0 comes back, when the one the hand was held for
   * has come back, or the hand it is for is no longer one offered. Otherwise it is the number of cards
   * handed over.
   */
  handOverAbsentHand(from: string, to: string): number {
    if (!canRoleEditShared(PeerCursor.myRole)) return 0;
    const absent = this.absentHands().find((hand) => hand.holder === from);
    const receiver = this.offered(to);
    if (!absent || !receiver) return 0;

    const cards = this.cardGame.handCardsOf(from);
    this.cardGame.enterHand(cards, receiver.holder);
    SoundEffect.play(PresetSound.cardDraw);
    this.tell([to], 'feature.card.message.handedOver', {
      name: this.myName(),
      from: absent.name,
      to: this.saidName(to),
      count: cards.length,
    });
    return cards.length;
  }

  /**
   * The hands a stack may be dealt out into when whom it goes to is picked: every participant's, and
   * every character's offered to this seat, which a deal to everyone leaves out.
   */
  dealReceivers(): HandHolder[] {
    return this.holders().filter((held) => held.offered);
  }

  /**
   * Shuffles a stack and deals all of it into the hands picked of those `dealReceivers` offers, one
   * card at a time, the participants in the order they sit and the characters after them, through
   * `CardGameService.dealTo`. Characters whose hands the room may not be told of are dealt to, and left
   * out of what chat says.
   */
  dealTo(stack: CardStack, to: readonly string[]): DealResult {
    const picked = new Set(to);
    const offered = new Map(this.dealReceivers().map((held) => [held.holder, held]));
    const seats = this.cardGame
      .participants()
      .filter((seat) => picked.has(seat.userId) && offered.has(seat.userId))
      .map<DealReceiver>((seat) => ({ holder: seat.userId, name: seatLabelOf(seat), told: true }));
    const characters = [...offered.values()]
      .filter((held) => held.kind === 'character' && picked.has(held.holder))
      .map<DealReceiver>((held) => ({
        holder: held.holder,
        name: this.saidName(held.holder),
        told: this.mayTellOf([held.holder]),
      }));
    return this.cardGame.dealTo(stack, [...seats, ...characters], true);
  }

  private myName(): string {
    return PeerCursor.myCursor?.name ?? '';
  }

  /**
   * The name a hand goes by in a line said to the room, which everyone reads: a seat's as the room
   * lists it, and a character's as `PieceNameService.said` names it.
   */
  private saidName(holder: string): string {
    if (!isCharacterHolder(holder)) return holder === this.myHolder() ? this.myName() : this.nameOf(holder);
    const piece = characterHolding(holder);
    return piece ? this.names.said(piece) : this.t('feature.card.overview.goneCharacter');
  }

  /**
   * Whether the room may be told of cards going into or out of these hands: never of the hand of a
   * character the players between them could not list, as one the game master put out of sight, one
   * in the graveyard, or one on the table that the party does not see.
   */
  private mayTellOf(holders: readonly string[]): boolean {
    return holders.every((holder) => {
      const piece = characterHolding(holder);
      if (!piece) return true;
      const place = piece.location.name;
      if (place === CONCEALED_LOCATION || place === 'graveyard') return false;
      return place !== 'table' || this.vision.isSeenByParty(piece);
    });
  }

  /** Says a line about cards going between hands in chat, where the room may be told of them all. */
  private tell(holders: readonly string[], key: string, params: Record<string, string | number>): void {
    if (!this.mayTellOf(holders)) return;
    this.chatMessageService.sendSystemNotice('card', encodeI18nMessage(key, params));
  }

  /**
   * Whether a character's hand may be listed to the reader (`CardGameService.cardReader`), this seat or
   * the one the game master looks at the table as: the hand of a piece they own always; of one in the
   * graveyard, to one who sees what is kept back alone besides; of any other, as
   * `VisionService.mayBeListed` lists the piece to them, so one put out of sight, or lying where they
   * do not see it, is not.
   */
  private mayListPiece(piece: GameCharacter): boolean {
    const reader = this.cardGame.cardReader();
    if (reader.userId.length > 0 && piece.owner === reader.userId) return true;
    if (piece.location.name === 'graveyard') return reader.seesHidden;
    return this.vision.mayBeListed(piece);
  }

  private worksHandOf(card: Card): boolean {
    const holder = handHolderOf(card.location.name);
    return holder !== null && this.canHoldFor(holder);
  }

  private listed(holder: string): HandHolder | null {
    return this.holders().find((held) => held.holder === holder) ?? null;
  }

  private offered(holder: string): HandHolder | null {
    const held = this.listed(holder);
    return held?.offered ? held : null;
  }

  private isStored(card: Card): boolean {
    return this.objectStore.get(card.identifier) === card;
  }

  private isHeldIn(card: Card, holder: string): boolean {
    return this.isStored(card) && isHeldBy(card.location.name, holder);
  }
}
