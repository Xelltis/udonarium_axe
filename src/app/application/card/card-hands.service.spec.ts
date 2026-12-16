import { TestBed } from '@angular/core/testing';
import { CardGameService } from '@axe/application/card/card-game.service';
import { CardHandsService } from '@axe/application/card/card-hands.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { GUEST_PERSONA, VisionService } from '@axe/application/tabletop/vision.service';
import { Network } from '@axe/core/network/network';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { resetPeerContextProvider, setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card, CardState } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { characterHolderOf, handLocationOf } from '@axe/domain/card/hand-location';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('CardHandsService', () => {
  let service: CardHandsService;
  let sendSystemNotice: ReturnType<typeof vi.fn>;
  let linked: string[];
  const created: { destroy(): void }[] = [];

  function peer(userId: string, name: string, role: PeerRole = PeerRole.Player): PeerCursor {
    const cursor = new PeerCursor();
    cursor.userId = userId;
    cursor.peerId = `peer-${userId}`;
    linked.push(cursor.peerId);
    cursor.name = name;
    cursor.role = role;
    cursor.initialize();
    created.push(cursor);
    return cursor;
  }

  function card(where: string): Card {
    const made = Card.create('カード', 'front.png', 'back.png');
    if (where === 'table') {
      made.location.name = 'table';
      made.state = CardState.BACK;
    } else {
      made.toHand(where);
    }
    created.push(made);
    return made;
  }

  function seatAs(role: PeerRole): void {
    PeerCursor.myCursor.role = role;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
  }

  /** Takes away the cursors and cards an earlier file left behind, which would count as hands and cards here. */
  function clearTheTable(): void {
    for (const cursor of ObjectStore.instance.getObjects<PeerCursor>(PeerCursor)) {
      ObjectStore.instance.delete(cursor, false);
    }
    for (const left of ObjectStore.instance.getObjects<Card>(Card)) left.destroy();
    for (const left of ObjectStore.instance.getObjects<GameCharacter>(GameCharacter)) left.destroy();
    ObjectStore.instance.clearDeleteHistory();
  }

  beforeEach(() => {
    clearTheTable();
    PeerCursor.myCursor = null!;
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.name = 'わたし';
    PeerCursor.myCursor.role = PeerRole.Player;
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    linked = [];
    vi.spyOn(Network, 'peerIds', 'get').mockImplementation(() => [...linked]);
    service = TestBed.inject(CardHandsService);
    sendSystemNotice = vi
      .spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice')
      .mockReturnValue(null as unknown as ChatMessage) as unknown as ReturnType<typeof vi.fn>;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetPeerContextProvider();
    for (const object of created.splice(0)) object.destroy();
    for (const cursor of ObjectStore.instance.getObjects<PeerCursor>(PeerCursor)) {
      if (cursor !== PeerCursor.myCursor) ObjectStore.instance.delete(cursor, false);
    }
  });

  describe('the hands the room lists', () => {
    it('lists one for each seat that may hold cards, this seat’s own first, and none for a guest', () => {
      peer('other', 'あいて');
      peer('gm', 'ジーエム', PeerRole.GameMaster);
      peer('guest', 'けんがく', PeerRole.Guest);
      peer('abcdef123456', '');

      expect(service.holders().map((hand) => [hand.holder, hand.name, hand.isMine, hand.isGameMaster])).toEqual([
        ['me', 'わたし', true, false],
        ['other', 'あいて', false, false],
        ['gm', 'ジーエム', false, true],
        ['abcdef123456', 'abcdef', false, false],
      ]);
    });

    it('hands the list on again only as a hand comes, goes or changes, not as a cursor moves about the table', () => {
      const other = peer('other', 'あいて');
      const before = service.holders();

      other.movingPoints = '0,0;50,0';
      TestBed.inject(ObjectChangeService).notifyChanged(other.identifier);
      expect(service.holders()).toBe(before);

      other.name = 'あいて2';
      TestBed.inject(ObjectChangeService).notifyChanged(other.identifier);
      expect(service.holders().map((hand) => hand.name)).toEqual(['わたし', 'あいて2']);
    });

    it('drops the hand of a seat made a guest, and its own for this seat made one', () => {
      const other = peer('other', 'あいて');
      other.role = PeerRole.Guest;
      TestBed.inject(ObjectChangeService).notifyChanged(other.identifier);
      expect(service.holders().map((hand) => hand.holder)).toEqual(['me']);

      seatAs(PeerRole.Guest);
      expect(service.holders()).toEqual([]);
    });

    it('offers a card of a hand to every other hand listed', () => {
      peer('other', 'あいて');
      peer('third', 'さんにんめ');

      expect(service.receivers('me').map((hand) => hand.holder)).toEqual(['other', 'third']);
      expect(service.receivers('other').map((hand) => hand.holder)).toEqual(['me', 'third']);
    });
  });

  describe('the cards of a hand', () => {
    it('are those held in it, in the order its holder arranged them', () => {
      const second = card('other');
      const first = card('other');
      first.handOrder = 1;
      second.handOrder = 2;
      card('me');
      card('table');

      expect(service.handOf('other')()).toEqual([first, second]);
      expect(service.handOf('nobody')()).toEqual([]);
    });

    it('are handed on again as a card enters or leaves, and not as a card moves about the table', () => {
      const held = card('other');
      const loose = card('table');
      const hand = service.handOf('other');
      const before = hand();

      loose.location.x = 300;
      loose.update();
      TestBed.inject(ObjectChangeService).notifyChanged(loose.identifier);
      expect(hand()).toBe(before);

      loose.toHand('other');
      TestBed.inject(ObjectChangeService).notifyChanged(loose.identifier);
      expect(hand()).toHaveLength(2);
      expect(hand()).toContain(held);
    });

    it('are kept for those who ask again while the hand holds cards, and let go of once it holds none', () => {
      const held = card('other');
      const other = service.handOf('other');
      const empty = service.handOf('nobody');

      service.handOf('somebody');
      expect(service.handOf('other')).toBe(other);
      expect(service.handOf('nobody')).not.toBe(empty);

      held.toHand('somebody');
      TestBed.inject(ObjectChangeService).notifyChanged(held.identifier);
      service.handOf('anybody');
      expect(service.handOf('other')).not.toBe(other);
      expect(other()).toEqual([]);
    });
  });

  describe('what this seat may do with a hand', () => {
    it('works its own hand alone, and only while it may hold cards', () => {
      peer('other', 'あいて');

      expect([service.canHoldFor('me'), service.canHoldFor('other'), service.canHoldFor('')]).toEqual([
        true,
        false,
        false,
      ]);
      seatAs(PeerRole.Guest);
      expect(service.canHoldFor('me')).toBe(false);
    });

    it('arranges a hand it works, the cards given first and the rest after them as they lay, and no other', () => {
      peer('other', 'あいて');
      const [first, second, third] = [card('me'), card('me'), card('me')];
      [first, second, third].forEach((each, index) => (each.handOrder = index + 10));
      const theirs = [card('other'), card('other')];
      theirs.forEach((each, index) => (each.handOrder = index + 1));
      const hand = () => TestBed.inject(CardGameService).handCardsOf('me');

      expect(service.arrange('me', [third])).toBe(true);
      expect(hand()).toEqual([third, first, second]);

      expect(service.arrange('me', [second, second])).toBe(false);
      expect(service.arrange('me', [theirs[0]])).toBe(false);
      expect(service.arrange('other', [theirs[1]])).toBe(false);
      expect(hand()).toEqual([third, first, second]);
      expect(TestBed.inject(CardGameService).handCardsOf('other')).toEqual(theirs);

      seatAs(PeerRole.Guest);
      expect(service.arrange('me', [second])).toBe(false);
      expect(hand()).toEqual([third, first, second]);
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });

    it('moves a card between any two hands as the game master alone', () => {
      expect(service.carrier()).toMatchObject({
        mine: 'me',
        worked: ['me'],
        holdsCards: true,
        movesBetweenHands: false,
      });
      seatAs(PeerRole.GameMaster);
      expect(service.carrier()).toMatchObject({
        mine: 'me',
        worked: ['me'],
        holdsCards: true,
        movesBetweenHands: true,
      });
      seatAs(PeerRole.Guest);
      expect(service.carrier()).toMatchObject({ mine: 'me', worked: [], holdsCards: false, movesBetweenHands: false });
    });
  });

  describe('giving a card', () => {
    it('passes a card of this seat’s hand to another and says so', () => {
      peer('other', 'あいて');
      const given = card('me');

      expect(service.give(given, 'other')).toBe(true);

      expect(given.location.name).toBe(handLocationOf('other'));
      expect(sendSystemNotice).toHaveBeenCalledOnce();
    });

    it('moves nothing once the card has left this seat’s hand, or the hand it is for has left the room', () => {
      peer('other', 'あいて');
      const drawn = card('me');
      drawn.toHand('other');
      expect(service.give(drawn, 'other')).toBe(false);

      const kept = card('me');
      linked.length = 0;
      TestBed.inject(ObjectChangeService).networkVersion.update((version) => version + 1);
      expect(service.give(kept, 'other')).toBe(false);
      expect(kept.location.name).toBe(handLocationOf('me'));
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });
  });

  describe('drawing a card', () => {
    it('takes a card of another hand into this seat’s and says from whose', () => {
      peer('other', 'あいて');
      const drawn = card('other');

      expect(service.draw(drawn, 'other')).toBe(true);

      expect(drawn.location.name).toBe(handLocationOf('me'));
      expect(sendSystemNotice).toHaveBeenCalledWith(
        'card',
        encodeI18nMessage('feature.card.message.drewFromHand', { from: 'あいて', to: 'わたし' })
      );
    });

    it('takes it face down even where it was shown, as a hand given to is, unless every hand is shown', () => {
      peer('other', 'あいて');
      const given = card('me');
      given.state = CardState.FRONT;

      expect(service.give(given, 'other')).toBe(true);
      expect([given.location.name, given.isFront]).toEqual([handLocationOf('other'), false]);
      expect(service.give(card('me'), 'me')).toBe(false);
    });

    it('moves nothing once the card has left that hand or is gone', () => {
      peer('other', 'あいて');
      const played = card('other');
      played.location.name = 'table';
      expect(service.draw(played, 'other')).toBe(false);
      expect(played.location.name).toBe('table');

      const gone = card('other');
      gone.destroy();
      expect(service.draw(gone, 'other')).toBe(false);
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });

    it('moves nothing once whose hand it was has left the room, nor from this seat’s own, nor for a guest', () => {
      peer('other', 'あいて');
      const theirs = card('other');
      const mine = card('me');

      expect(service.draw(mine, 'me')).toBe(false);
      seatAs(PeerRole.Guest);
      expect(service.draw(theirs, 'other')).toBe(false);
      seatAs(PeerRole.Player);
      linked.length = 0;
      TestBed.inject(ObjectChangeService).networkVersion.update((version) => version + 1);
      expect(service.draw(theirs, 'other')).toBe(false);

      expect(theirs.location.name).toBe(handLocationOf('other'));
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });
  });

  describe('moving a card between two other hands', () => {
    it('is done by the game master, who says in chat whose to whose and not which', () => {
      seatAs(PeerRole.GameMaster);
      peer('other', 'あいて');
      peer('third', 'さんにんめ');
      const moved = card('other');

      expect(service.move(moved, 'other', 'third')).toBe(true);

      expect(moved.location.name).toBe(handLocationOf('third'));
      expect(moved.isFront).toBe(false);
      expect(sendSystemNotice).toHaveBeenCalledWith(
        'card',
        encodeI18nMessage('feature.card.message.movedBetweenHands', {
          name: 'わたし',
          from: 'あいて',
          to: 'さんにんめ',
        })
      );
    });

    it('is refused a player, and to the game master once the card or either hand is gone', () => {
      peer('other', 'あいて');
      peer('third', 'さんにんめ');
      const moved = card('other');
      expect(service.move(moved, 'other', 'third')).toBe(false);

      seatAs(PeerRole.GameMaster);
      expect(service.move(moved, 'third', 'other')).toBe(false);
      expect(service.move(moved, 'other', 'gone')).toBe(false);
      expect(service.move(moved, 'other', 'other')).toBe(false);

      expect(moved.location.name).toBe(handLocationOf('other'));
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });
  });

  describe('taking a card off the table into a hand', () => {
    it('takes it into this seat’s own hand without a word, as the rail does', () => {
      const loose = card('table');

      expect(service.takeFromTable(loose, 'me')).toBe(true);

      expect(loose.location.name).toBe(handLocationOf('me'));
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });

    it('puts it into another hand listed and says whose, not which', () => {
      peer('other', 'あいて');
      const loose = card('table');

      expect(service.takeFromTable(loose, 'other')).toBe(true);

      expect(loose.location.name).toBe(handLocationOf('other'));
      expect(sendSystemNotice).toHaveBeenCalledWith(
        'card',
        encodeI18nMessage('feature.card.message.putIntoHand', { name: 'わたし', to: 'あいて' })
      );
    });

    it('takes nothing another seat connected now peeks at, a card already held, one gone, or into a hand not listed', () => {
      const me = { userId: 'me', isOpen: true } as IPeerContext;
      const them = { userId: 'other', isOpen: true } as IPeerContext;
      setPeerContextProvider({
        peerContext: me,
        peerContexts: [me, them],
        get peerIds() {
          return [...linked];
        },
        peerId: 'me',
      });
      peer('other', 'あいて');
      const peeked = card('table');
      peeked.owner = 'other';
      const held = card('other');
      const gone = card('table');
      gone.destroy();
      const loose = card('table');

      expect(service.takeFromTable(peeked, 'me')).toBe(false);
      expect(service.takeFromTable(held, 'me')).toBe(false);
      expect(service.takeFromTable(gone, 'other')).toBe(false);
      expect(service.takeFromTable(loose, 'nobody')).toBe(false);

      expect([peeked.location.name, held.location.name, loose.location.name]).toEqual([
        'table',
        handLocationOf('other'),
        'table',
      ]);
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });
  });

  describe('the hands of people who have left', () => {
    function spoke(userId: string, name: string, timestamp: number): void {
      const message = new ChatMessage();
      message.initialize();
      message.from = userId;
      message.to = '';
      message.tag = '';
      message.name = name;
      message.setAttribute('timestamp', String(timestamp));
      created.push(message);
    }

    function heldBy(holder: string, count = 1): Card[] {
      return Array.from({ length: count }, (_, index) => {
        const held = card(holder);
        held.handOrder = index;
        return held;
      });
    }

    it('finds a hand nobody in the room holds, under the name its holder last spoke under', () => {
      peer('other', 'あいて', PeerRole.Guest);
      heldBy('other');
      heldBy('me');
      heldBy('gone', 2);
      spoke('gone', 'むかしの名前', 1000);
      spoke('gone', 'さいごの名前', 2000);

      expect(service.absentHands()).toEqual([
        { holder: 'gone', kind: 'seat', name: 'さいごの名前', count: 2, watching: false },
      ]);
    });

    it('marks a hand held for one still here only as a guest, and names it as their cursor is named', () => {
      vi.spyOn(Network, 'transport', 'get').mockReturnValue('server');
      peer('claimed', 'みているひと', PeerRole.Guest);
      heldBy('claimed', 2);
      spoke('claimed', 'まえの名前', 1000);

      expect(service.absentHands()).toEqual([
        { holder: 'claimed', kind: 'seat', name: 'みているひと', count: 2, watching: true },
      ]);
    });

    it('counts as absent on a room server a hand held for one there only as a guest, who holds no cards', () => {
      vi.spyOn(Network, 'transport', 'get').mockReturnValue('server');
      peer('claimed', 'なりすまし', PeerRole.Guest);
      heldBy('claimed');

      expect(service.absentHands().map((hand) => hand.holder)).toEqual(['claimed']);
    });

    it('counts as absent the hand of one no longer linked whose cursor is left behind, under the name it bore', () => {
      peer('other', 'あいて');
      heldBy('other', 2);
      expect(service.absentHands()).toEqual([]);

      linked.length = 0;
      TestBed.inject(ObjectChangeService).networkVersion.update((version) => version + 1);

      expect(service.holders().map((hand) => hand.holder)).toEqual(['me']);
      expect(service.absentHands()).toEqual([
        { holder: 'other', kind: 'seat', name: 'あいて', count: 2, watching: false },
      ]);
    });

    it('looks for the names again as lines are said, and not each time a card moves', () => {
      heldBy('gone');
      spoke('gone', 'まえの名前', 1000);
      expect(service.absentHands()[0].name).toBe('まえの名前');

      const scans = vi.spyOn(TestBed.inject(ObjectStore), 'getObjects');
      heldBy('gone');
      expect(service.absentHands()[0].count).toBe(2);
      expect(scans.mock.calls.filter((call) => (call as unknown[])[0] === ChatMessage)).toHaveLength(0);

      spoke('gone', 'あとの名前', 2000);
      expect(service.absentHands()[0].name).toBe('あとの名前');
    });

    it('names a holder who never spoke as somebody who left, by the start of their user id', () => {
      heldBy('abcdef123456');

      expect(service.absentHands()[0].name).toBe('退室した人（abcdef）');
    });

    it('lets the game master alone draw a card of one or move it to another hand, saying whose it was', () => {
      peer('other', 'あいて');
      const [drawn, moved] = heldBy('gone', 2);
      spoke('gone', 'さった人', 1000);

      expect(service.handsReached().has('gone')).toBe(false);
      expect(service.draw(drawn, 'gone')).toBe(false);
      expect(service.move(moved, 'gone', 'other')).toBe(false);

      seatAs(PeerRole.GameMaster);
      expect(service.handsReached().has('gone')).toBe(true);
      expect(service.draw(drawn, 'gone')).toBe(true);
      expect(service.move(moved, 'gone', 'other')).toBe(true);

      expect([drawn.location.name, moved.location.name]).toEqual([handLocationOf('me'), handLocationOf('other')]);
      expect(sendSystemNotice).toHaveBeenCalledWith(
        'card',
        encodeI18nMessage('feature.card.message.drewFromHand', { from: 'さった人', to: 'わたし' })
      );
      expect(service.absentHands()).toEqual([]);
    });

    it('lets the game master hand one over face down, in the order it was held', () => {
      seatAs(PeerRole.GameMaster);
      peer('back', 'もどってきた人');
      const cards = heldBy('gone', 3);

      expect(service.handOverAbsentHand('gone', 'back')).toBe(3);

      expect(TestBed.inject(CardGameService).handCardsOf('back')).toEqual(cards);
      expect(cards.every((each) => !each.isFront)).toBe(true);
      expect(service.absentHands()).toEqual([]);
      expect(sendSystemNotice).toHaveBeenCalledOnce();
    });

    it('lets nobody but the game master hand one over', () => {
      peer('back', 'もどってきた人');
      heldBy('gone');

      expect(service.handOverAbsentHand('gone', 'back')).toBe(0);
      expect(TestBed.inject(CardGameService).handCardsOf('gone')).toHaveLength(1);
    });

    it('hands nothing over once its holder is back, or to somebody who cannot hold it', () => {
      seatAs(PeerRole.GameMaster);
      peer('watcher', 'みるだけ', PeerRole.Guest);
      heldBy('gone');

      expect(service.handOverAbsentHand('gone', 'watcher')).toBe(0);
      peer('gone', 'もどった');
      peer('back', 'もどってきた人');
      expect(service.handOverAbsentHand('gone', 'back')).toBe(0);

      expect(TestBed.inject(CardGameService).handCardsOf('gone')).toHaveLength(1);
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });
  });

  describe('the hands characters hold', () => {
    /** A piece off the table, holding a hand unless told otherwise, owned by the user given. */
    function piece(owner: string, { holds = true, name = 'ゴブリン', place = 'common' } = {}): GameCharacter {
      const made = GameCharacter.create(name, 1, '');
      made.setLocation(place);
      made.owner = owner;
      if (holds) made.handHeld = '1';
      created.push(made);
      touched(made);
      return made;
    }

    function touched(made: GameCharacter): void {
      TestBed.inject(ObjectChangeService).notifyChanged(made.identifier);
    }

    const holderOf = (made: GameCharacter) => characterHolderOf(made.identifier);

    it('lists each piece holding a hand after the seats, and one with cards in its hand whatever it says', () => {
      peer('other', 'あいて');
      const held = piece('other');
      piece('other', { holds: false, name: 'てぶら' });
      const leftWith = piece('', { holds: false, name: 'のこり' });
      card(holderOf(leftWith));

      expect(service.holders().map((hand) => [hand.holder, hand.kind, hand.name])).toEqual([
        ['me', 'seat', 'わたし'],
        ['other', 'seat', 'あいて'],
        [holderOf(held), 'character', 'ゴブリン'],
        [holderOf(leftWith), 'character', 'のこり'],
      ]);
      expect(service.receivers('me').map((hand) => hand.holder)).toEqual(['other', holderOf(held)]);
    });

    it('lets the game master and the piece’s owner work its hand, and nobody else, a guest least of all', () => {
      peer('other', 'あいて');
      const mine = piece('me');
      const theirs = piece('other');
      const npc = piece('');

      expect([mine, theirs, npc].map((each) => service.canHoldFor(holderOf(each)))).toEqual([true, false, false]);
      seatAs(PeerRole.GameMaster);
      expect([mine, theirs, npc].map((each) => service.canHoldFor(holderOf(each)))).toEqual([true, true, true]);
      seatAs(PeerRole.Guest);
      expect([mine, theirs, npc].map((each) => service.canHoldFor(holderOf(each)))).toEqual([false, false, false]);
    });

    it('works nothing of the hand of a piece taken away, nor takes a seat going by a piece’s mark for its owner', () => {
      const gone = piece('me');
      const holder = holderOf(gone);
      gone.destroy();
      expect(service.canHoldFor(holder)).toBe(false);

      const impostor = piece('');
      PeerCursor.myCursor.userId = holderOf(impostor);
      expect(service.canHoldFor(holderOf(impostor))).toBe(false);
      expect(TestBed.inject(CardGameService).participants()).toEqual([]);
    });

    it('lets the owner and the game master have a piece hold a hand, and let go of it only while it is empty', () => {
      peer('other', 'あいて');
      const mine = piece('me', { holds: false });
      const theirs = piece('other', { holds: false });

      expect(service.holdHand(theirs)).toBe(false);
      expect(service.holdHand(mine)).toBe(true);
      expect(mine.holdsHand).toBe(true);

      const held = card(holderOf(mine));
      expect(service.releaseHand(mine)).toBe(false);
      held.toHand('me');
      expect(service.releaseHand(mine)).toBe(true);
      expect(mine.holdsHand).toBe(false);

      seatAs(PeerRole.GameMaster);
      expect(service.holdHand(theirs)).toBe(true);
    });

    it('turns the rail to a hand this seat works, and back to its own once it may no longer work it', () => {
      const mine = piece('me');
      expect(service.railHolder()).toBe('me');

      service.chooseRailHolder(holderOf(mine));
      expect(service.railHolder()).toBe(holderOf(mine));

      mine.owner = 'other';
      touched(mine);
      expect(service.railHolder()).toBe('me');
    });

    it('draws a card of another hand into the one the rail works, and gives from it', () => {
      peer('other', 'あいて');
      const mine = piece('me');
      service.chooseRailHolder(holderOf(mine));
      const drawn = card('other');

      expect(service.draw(drawn, 'other')).toBe(true);
      expect(drawn.location.name).toBe(handLocationOf(holderOf(mine)));
      expect(sendSystemNotice).toHaveBeenLastCalledWith(
        'card',
        encodeI18nMessage('feature.card.message.drewFromHand', { from: 'あいて', to: 'ゴブリン' })
      );

      expect(service.give(drawn, 'other')).toBe(true);
      expect(drawn.location.name).toBe(handLocationOf('other'));
    });

    it('lets anybody who may hold cards draw from a character’s hand, and give into one', () => {
      peer('other', 'あいて');
      const theirs = piece('other');
      const taken = card(holderOf(theirs));

      expect(service.draw(taken, holderOf(theirs))).toBe(true);
      expect(taken.location.name).toBe(handLocationOf('me'));
      expect(service.give(taken, holderOf(theirs))).toBe(true);
      expect(taken.location.name).toBe(handLocationOf(holderOf(theirs)));
    });

    it('lists the hand of a piece put out of sight or in the graveyard to its owner and the game master alone', () => {
      peer('other', 'あいて');
      const hidden = piece('other', { place: CONCEALED_LOCATION });
      const buried = piece('other', { place: 'graveyard' });
      const listed = () => service.holders().map((hand) => hand.holder);

      expect(listed()).toEqual(['me', 'other']);
      seatAs(PeerRole.GameMaster);
      expect(listed()).toEqual(['me', 'other', holderOf(hidden), holderOf(buried)]);
      seatAs(PeerRole.Player);
      PeerCursor.myCursor.userId = 'other';
      seatAs(PeerRole.Player);
      expect(listed()).toContain(holderOf(hidden));
      expect(listed()).toContain(holderOf(buried));
    });

    it('lists to the game master looking at the table as another the hands that one is listed, and all again after', () => {
      peer('other', 'あいて');
      peer('third', 'さんにんめ');
      const theirs = piece('other', { place: CONCEALED_LOCATION });
      const buried = piece('other', { place: 'graveyard' });
      const thirds = piece('third', { place: 'graveyard' });
      const npc = piece('', { place: CONCEALED_LOCATION });
      const vision = TestBed.inject(VisionService);
      const listed = () => service.holders().map((hand) => hand.holder);
      seatAs(PeerRole.GameMaster);
      const everyHand = ['me', 'other', 'third', ...[theirs, buried, thirds, npc].map(holderOf)];
      expect(listed()).toEqual(everyHand);

      vision.previewAsUserId.set('other');
      expect(listed()).toEqual(['me', 'other', 'third', holderOf(theirs), holderOf(buried)]);

      vision.previewAsUserId.set(GUEST_PERSONA);
      expect(listed()).toEqual(['me', 'other', 'third']);

      vision.previewAsUserId.set(null);
      expect(listed()).toEqual(everyHand);
    });

    it('says nothing in chat of cards going into or out of the hand of a piece the room may not be told of', () => {
      seatAs(PeerRole.GameMaster);
      peer('other', 'あいて');
      const hidden = piece('', { place: CONCEALED_LOCATION });
      const given = card('me');

      expect(service.give(given, holderOf(hidden))).toBe(true);
      expect(service.move(given, holderOf(hidden), 'other')).toBe(true);
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });

    it('names a piece whose name is hidden by the label for it on screen, offers it nowhere, and says it as marks', () => {
      peer('other', 'あいて');
      const masked = piece('other');
      masked.hideName = true;
      touched(masked);
      const label = TestBed.inject(PieceNameService).hiddenLabel();

      const listed = service.holders().find((hand) => hand.holder === holderOf(masked))!;
      expect([listed.name, listed.offered]).toEqual([label, false]);
      expect(service.receivers('me').map((hand) => hand.holder)).toEqual(['other']);
      expect(service.carrier().offered).toEqual(['me', 'other']);

      const taken = card(holderOf(masked));
      expect(service.draw(taken, holderOf(masked))).toBe(true);
      expect(sendSystemNotice).toHaveBeenLastCalledWith(
        'card',
        encodeI18nMessage('feature.card.message.drewFromHand', { from: '？？？', to: 'わたし' })
      );
    });

    it('lists the hand of a piece taken away to be handed over, and not that of a piece still here, wherever it is', () => {
      seatAs(PeerRole.GameMaster);
      peer('other', 'あいて');
      const kept = piece('other', { place: 'graveyard' });
      const gone = piece('other');
      card(holderOf(kept));
      const left = card(holderOf(gone));
      const holder = holderOf(gone);
      gone.destroy();

      const name = TestBed.inject(TRANSLATE_FN)('feature.card.overview.goneCharacter');
      expect(service.absentHands()).toEqual([{ holder, kind: 'character', name, count: 1, watching: false }]);
      expect(service.handOverAbsentHand(holder, 'other')).toBe(1);
      expect(left.location.name).toBe(handLocationOf('other'));
    });

    it('deals into the characters picked, after the participants, naming in chat only those the room may be told of', () => {
      peer('other', 'あいて');
      const open = piece('');
      const hidden = piece('', { place: CONCEALED_LOCATION, name: 'かくれ' });
      seatAs(PeerRole.GameMaster);
      const stack = CardStack.create('山札');
      created.push(stack);
      for (let index = 0; index < 6; index++) stack.putOnBottom(Card.create('カード', 'front.png', 'back.png'));

      expect(service.dealTo(stack, ['other', holderOf(open), holderOf(hidden)]).participants).toBe(3);

      expect(TestBed.inject(CardGameService).handCardsOf(holderOf(open))).toHaveLength(2);
      expect(TestBed.inject(CardGameService).handCardsOf(holderOf(hidden))).toHaveLength(2);
      expect(sendSystemNotice).toHaveBeenCalledWith(
        'card',
        encodeI18nMessage('feature.cardStack.message.dealtTo', { count: 4, players: 2, names: 'あいて・ゴブリン' })
      );
    });

    describe('on a room server that does not take them', () => {
      beforeEach(() => {
        vi.spyOn(Network, 'transport', 'get').mockReturnValue('server');
        vi.spyOn(TestBed.inject(ServerFeaturesService), 'protocolVersion').mockReturnValue(7);
      });

      it('lists a character’s hand to be seen, and works it, gives to it and lets it be held by none', () => {
        seatAs(PeerRole.GameMaster);
        const npc = piece('');
        const listed = service.holders().find((hand) => hand.holder === holderOf(npc))!;

        expect([listed.worked, listed.offered]).toEqual([false, false]);
        expect(service.characterHandsOffered()).toBe(false);
        expect(service.canHoldFor(holderOf(npc))).toBe(false);
        expect(service.mayHoldHandFor(npc)).toBe(false);
        expect(service.receivers('me').map((hand) => hand.holder)).toEqual([]);
        expect(service.carrier().offered).toEqual(['me']);
        expect(service.give(card('me'), holderOf(npc))).toBe(false);
      });
    });
  });
});
