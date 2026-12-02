import { TestBed } from '@angular/core/testing';
import { CardFlipCutInService } from '@axe/application/card/card-flip-cut-in.service';
import { CardGameService } from '@axe/application/card/card-game.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { Network } from '@axe/core/network/network';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card, CardState } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { handLocationOf } from '@axe/domain/card/hand-location';
import { HAND_REVEALS, type HandReveal } from '@axe/domain/card/hand-reveal';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('CardGameService', () => {
  let service: CardGameService;
  let sendSystemNotice: ReturnType<typeof vi.fn>;
  const created: { destroy(): void }[] = [];

  function trumpCard(code: string): Card {
    const card = Card.create('カード', `./assets/images/trump/${code}.webp`, './assets/images/trump/z01.webp');
    created.push(card);
    return card;
  }

  let linked: string[];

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

  beforeEach(() => {
    // Whoever ran before may have left a cursor behind, and a stray one counts as
    // another player at the table.
    for (const cursor of ObjectStore.instance.getObjects<PeerCursor>(PeerCursor)) {
      ObjectStore.instance.delete(cursor, false);
    }
    ObjectStore.instance.clearDeleteHistory();
    PeerCursor.myCursor = null!;
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.name = 'わたし';
    PeerCursor.myCursor.role = PeerRole.Player;
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    linked = [];
    vi.spyOn(Network, 'peerIds', 'get').mockImplementation(() => [...linked]);
    service = TestBed.inject(CardGameService);
    sendSystemNotice = vi
      .spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice')
      .mockReturnValue(null as unknown as ChatMessage) as unknown as ReturnType<typeof vi.fn>;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of created.splice(0)) object.destroy();
    for (const cursor of ObjectStore.instance.getObjects<PeerCursor>(PeerCursor)) {
      if (cursor !== PeerCursor.myCursor) ObjectStore.instance.delete(cursor, false);
    }
  });

  describe('dealAll()', () => {
    it('deals out to everyone and hands out exactly one joker', () => {
      const other = peer('other', 'あいて');
      const stack = CardStack.create('山札');
      created.push(stack);
      for (const code of ['s01', 's02', 'h01', 'h02', 'x01', 'x02']) stack.putOnBottom(trumpCard(code));

      const result = service.dealAll(stack);

      expect(result).toEqual({ dealt: 5, participants: 2 });
      expect(service.handCardsOf('me').length + service.handCardsOf(other.userId).length).toBe(5);
      expect(stack.cards).toHaveLength(1);
      expect(sendSystemNotice).toHaveBeenCalledOnce();
    });

    it('gives no two cards in a hand the same place', () => {
      const stack = CardStack.create('山札');
      created.push(stack);
      for (const code of ['s01', 's02', 's03']) stack.putOnBottom(trumpCard(code));

      service.dealAll(stack);

      const orders = service.handCardsOf('me').map((card) => card.handOrder);
      expect(new Set(orders).size).toBe(orders.length);
    });

    it('deals once to a seat that loaded the page again, and nothing to one gone', () => {
      const before = peer('again', 'さいど');
      const after = peer('again', 'さいど');
      const gone = peer('gone', 'たいしつ');
      linked.splice(linked.indexOf(gone.peerId), 1);
      expect(before.peerId).toBe(after.peerId);
      const stack = CardStack.create('山札');
      created.push(stack);
      for (const code of ['s01', 's02', 's03', 's04']) stack.putOnBottom(trumpCard(code));

      const result = service.dealAll(stack);

      expect(result.participants).toBe(2);
      expect(service.handCardsOf('again')).toHaveLength(2);
      expect(service.handCardsOf('gone')).toHaveLength(0);
    });

    it('deals nothing to an onlooker', () => {
      peer('guest', 'けんがく', PeerRole.Guest);
      const stack = CardStack.create('山札');
      created.push(stack);
      for (const code of ['s01', 's02']) stack.putOnBottom(trumpCard(code));

      const result = service.dealAll(stack);

      expect(result.participants).toBe(1);
      expect(service.handCardsOf('guest')).toHaveLength(0);
    });

    function deckOf(...codes: string[]): CardStack {
      const stack = CardStack.create('山札');
      created.push(stack);
      for (const code of codes) stack.putOnBottom(trumpCard(code));
      return stack;
    }

    it('says how many it dealt to how many, naming nobody, where it deals to everyone', () => {
      peer('other', 'あいて');

      service.dealAll(deckOf('s01', 's02', 's03'));

      expect(sendSystemNotice.mock.calls).toEqual([
        ['card', encodeI18nMessage('feature.cardStack.message.dealt', { count: 3, players: 2 })],
      ]);
    });

    it('deals only to the participants picked, going round them as it goes round everyone, and names them', () => {
      peer('gm', 'ジーエム', PeerRole.GameMaster);
      peer('second', 'ふたりめ');
      peer('third', '');

      const result = service.dealAll(deckOf('s01', 's02', 's03', 's04', 's05', 's06', 's07'), [
        'third',
        'me',
        'second',
      ]);

      expect(result).toEqual({ dealt: 7, participants: 3 });
      const counts = ['me', 'gm', 'second', 'third'].map((userId) => service.handCardsOf(userId).length);
      expect(counts).toEqual([3, 0, 2, 2]);
      expect(sendSystemNotice.mock.calls).toEqual([
        [
          'card',
          encodeI18nMessage('feature.cardStack.message.dealtTo', {
            count: 7,
            players: 3,
            names: 'わたし・ふたりめ・third',
          }),
        ],
      ]);
    });

    it('deals to everyone as it did, picking every participant or leaving the pick out alike', () => {
      peer('other', 'あいて');
      const everyone = service.participants().map((seat) => seat.userId);

      const dealtToAll = service.dealAll(deckOf('s01', 's02', 's03', 's04', 's05'));
      const allCounts = everyone.map((userId) => service.handCardsOf(userId).length);
      const dealtToPicked = service.dealAll(deckOf('s01', 's02', 's03', 's04', 's05'), everyone);

      expect(dealtToPicked).toEqual(dealtToAll);
      expect(allCounts).toEqual([3, 2]);
      expect(everyone.map((userId) => service.handCardsOf(userId).length)).toEqual([6, 4]);
    });

    it('deals nothing to somebody picked who has left or only watches, and nothing at all where nobody picked is here', () => {
      peer('watcher', 'みるだけ', PeerRole.Guest);
      const stack = deckOf('s01', 's02', 's03');

      expect(service.dealAll(stack, ['gone', 'watcher'])).toEqual({ dealt: 0, participants: 0 });
      expect(stack.cards).toHaveLength(3);
      expect(sendSystemNotice.mock.calls).toEqual([['card', encodeI18nMessage('feature.cardStack.message.noSeats')]]);

      expect(service.dealAll(stack, ['gone', 'me'])).toEqual({ dealt: 3, participants: 1 });
      expect(service.handCardsOf('me')).toHaveLength(3);
      expect(service.handCardsOf('gone')).toHaveLength(0);
    });
  });

  describe('participants()', () => {
    it('marks the game master’s seat, and no other', () => {
      peer('gm', 'ジーエム', PeerRole.GameMaster);
      peer('other', 'あいて');

      expect(service.participants().map((seat) => [seat.userId, seat.isGameMaster])).toEqual([
        ['me', false],
        ['gm', true],
        ['other', false],
      ]);
    });
  });

  describe('drawFromHand()', () => {
    it('moves a card from another hand into your own', () => {
      const card = trumpCard('s07');
      card.toHand('other');

      expect(service.drawFromHand(card, 'あいて')).toBe(true);

      expect(card.location.name).toBe(handLocationOf('me'));
      expect(service.handCardsOf('other')).toHaveLength(0);
      expect(sendSystemNotice).toHaveBeenCalledOnce();
    });

    it('moves nothing for a guest, who holds no cards', () => {
      PeerCursor.myCursor.role = PeerRole.Guest;
      const card = trumpCard('s07');
      card.toHand('other');

      expect(service.drawFromHand(card, 'あいて')).toBe(false);

      expect(card.location.name).toBe(handLocationOf('other'));
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });
  });

  describe('giveFromHand()', () => {
    it('passes a card face down into the hand of the one it is for, saying so without naming it', () => {
      const other = peer('other', 'あいて');
      const card = trumpCard('s07');
      card.toHand('me');

      expect(service.giveFromHand(card, other.userId)).toBe(true);

      expect(card.location.name).toBe(handLocationOf('other'));
      expect(card.isFront).toBe(false);
      expect(service.handCardsOf('me')).toHaveLength(0);
      expect(sendSystemNotice).toHaveBeenCalledOnce();
      expect(sendSystemNotice.mock.calls[0][0]).toBe('card');
      expect(String(sendSystemNotice.mock.calls[0][1])).not.toContain('カード');
    });

    it('gives nothing that has already left your hand', () => {
      peer('other', 'あいて');
      const card = trumpCard('s07');
      card.toHand('third');

      expect(service.giveFromHand(card, 'other')).toBe(false);

      expect(card.location.name).toBe(handLocationOf('third'));
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });

    it('gives nothing to somebody who has left, or who only watches', () => {
      peer('watcher', 'みるだけ', PeerRole.Guest);
      const card = trumpCard('s07');
      card.toHand('me');

      expect(service.giveFromHand(card, 'gone')).toBe(false);
      expect(service.giveFromHand(card, 'watcher')).toBe(false);

      expect(card.location.name).toBe(handLocationOf('me'));
    });

    it('gives nothing to yourself', () => {
      const card = trumpCard('s07');
      card.toHand('me');

      expect(service.giveFromHand(card, 'me')).toBe(false);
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

    function heldBy(userId: string, ...codes: string[]): Card[] {
      return codes.map((code, index) => {
        const card = trumpCard(code);
        card.toHand(userId, index);
        return card;
      });
    }

    it('finds a hand nobody in the room holds, under the name its holder last spoke under', () => {
      peer('other', 'あいて', PeerRole.Guest);
      heldBy('other', 's01');
      heldBy('me', 's02');
      heldBy('gone', 's03', 's04');
      spoke('gone', 'むかしの名前', 1000);
      spoke('gone', 'さいごの名前', 2000);

      expect(service.absentHands()).toEqual([{ userId: 'gone', name: 'さいごの名前', count: 2 }]);
    });

    it('counts as absent on a room server a hand held for one there only as a guest, who holds no cards', () => {
      vi.spyOn(Network, 'transport', 'get').mockReturnValue('server');
      peer('claimed', 'なりすまし', PeerRole.Guest);
      heldBy('claimed', 's01');

      expect(service.absentHands().map((hand) => hand.userId)).toEqual(['claimed']);
    });

    it('looks for the names again as lines are said, and not each time a card moves', () => {
      heldBy('gone', 's03');
      spoke('gone', 'まえの名前', 1000);
      expect(service.absentHands()[0].name).toBe('まえの名前');

      const scans = vi.spyOn(TestBed.inject(ObjectStore), 'getObjects');
      heldBy('gone', 's04');
      expect(service.absentHands()[0].count).toBe(2);
      expect(scans.mock.calls.filter((call) => (call as unknown[])[0] === ChatMessage)).toHaveLength(0);

      spoke('gone', 'あとの名前', 2000);
      expect(service.absentHands()[0].name).toBe('あとの名前');
    });

    it('names a holder who never spoke by the start of their user id', () => {
      heldBy('abcdef123456', 's01');

      expect(service.absentHands()[0].name).toBe('abcdef');
    });

    it('lets the game master hand one over face down, in the order it was held', () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      peer('back', 'もどってきた人');
      const cards = heldBy('gone', 's01', 's02', 's03');

      expect(service.handOverAbsentHand('gone', 'back')).toBe(3);

      expect(service.handCardsOf('back')).toEqual(cards);
      expect(cards.every((card) => !card.isFront)).toBe(true);
      expect(service.absentHands()).toEqual([]);
      expect(sendSystemNotice).toHaveBeenCalledOnce();
    });

    it('lets nobody but the game master hand one over', () => {
      peer('back', 'もどってきた人');
      heldBy('gone', 's01');

      expect(service.handOverAbsentHand('gone', 'back')).toBe(0);
      expect(service.handCardsOf('gone')).toHaveLength(1);
    });

    it('hands nothing over once its holder is back, or to somebody who cannot hold it', () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      peer('watcher', 'みるだけ', PeerRole.Guest);
      heldBy('gone', 's01');

      expect(service.handOverAbsentHand('gone', 'watcher')).toBe(0);
      peer('gone', 'もどった');
      peer('back', 'もどってきた人');
      expect(service.handOverAbsentHand('gone', 'back')).toBe(0);

      expect(service.handCardsOf('gone')).toHaveLength(1);
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });
  });

  describe('whose front a seat reads', () => {
    function looseCard(state: CardState, owner = ''): Card {
      const card = Card.create('秘密', 'front.png', 'back.png');
      card.location.name = 'table';
      card.state = state;
      card.owner = owner;
      created.push(card);
      return card;
    }

    it('lets a player read a card showing them its face and no other, and the game master every one', () => {
      const faceUp = looseCard(CardState.FRONT);
      const faceDown = looseCard(CardState.BACK);
      const peekedByThem = looseCard(CardState.BACK, 'them');
      const stack = CardStack.create('山札');
      created.push(stack);
      const inDeck = looseCard(CardState.FRONT);
      stack.putOnBottom(inDeck);

      expect([faceUp, faceDown, peekedByThem, inDeck].map((card) => service.canReadFront(card))).toEqual([
        true,
        false,
        false,
        false,
      ]);
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      expect([faceUp, faceDown, peekedByThem, inDeck].map((card) => service.canReadFront(card))).toEqual([
        true,
        true,
        true,
        true,
      ]);
    });

    it('opens the sheet of a card only where its disclosure and its front both let the seat', () => {
      const faceUp = looseCard(CardState.FRONT);
      const faceDown = looseCard(CardState.BACK);
      expect(service.canOpenSheet(faceUp)).toBe(true);
      expect(service.canOpenSheet(faceDown)).toBe(false);

      faceUp.disclosureMode = 'gm';
      expect(service.canOpenSheet(faceUp)).toBe(false);
    });
  });

  describe('a card another seat connected now peeks at', () => {
    function peekedByThem(): Card {
      const card = Card.create('秘密', 'front.png', 'back.png');
      card.location.name = 'table';
      card.state = CardState.BACK;
      card.owner = 'them';
      created.push(card);
      return card;
    }

    function themOnline(isOpen: boolean): void {
      const me = { userId: 'me', isOpen: true } as IPeerContext;
      const them = { userId: 'them', isOpen } as IPeerContext;
      setPeerContextProvider({ peerContext: me, peerContexts: [me, them], peerIds: [...linked], peerId: 'me' });
    }

    function aStack(): CardStack {
      const stack = CardStack.create('山札');
      created.push(stack);
      return stack;
    }

    const ways: [string, (card: Card) => unknown][] = [
      ['turning it face up', (card) => service.faceUp(card)],
      ['turning it face down', (card) => service.faceDown(card)],
      ['flipping it', (card) => service.flip(card)],
      ['peeking at it', (card) => service.peek(card)],
      ['taking it into the hand', (card) => service.takeToHand([card])],
      ['putting it on top of a stack', (card) => service.putIntoStack(aStack(), [card], 'top')],
      ['putting it at the bottom of a stack', (card) => service.putIntoStack(aStack(), [card], 'bottom')],
      [
        'gathering it into a new stack',
        (card) => {
          const stack = service.stackUp(card, [card]);
          if (stack) created.push(stack);
        },
      ],
    ];

    it.each(ways)('is left as it lies by %s, for a player and the game master alike', (_way, handle) => {
      themOnline(true);
      const cutIn = vi.spyOn(TestBed.inject(CardFlipCutInService), 'playFor');
      for (const role of [PeerRole.Player, PeerRole.GameMaster]) {
        PeerCursor.myCursor.role = role;
        const card = peekedByThem();

        handle(card);

        expect([card.state, card.owner, card.location.name]).toEqual([CardState.BACK, 'them', 'table']);
        expect(service.canHandle(card)).toBe(false);
      }
      expect(cutIn).not.toHaveBeenCalled();
    });

    it.each(ways)('is handled as any other by %s once that seat has gone', (_way, handle) => {
      themOnline(false);
      const card = peekedByThem();

      handle(card);

      expect([card.state, card.owner, card.location.name]).not.toEqual([CardState.BACK, 'them', 'table']);
    });

    it('takes into the hand only the cards of a handful nobody else holds', () => {
      themOnline(true);
      const theirs = peekedByThem();
      const free = Card.create('自由', 'front.png', 'back.png');
      free.location.name = 'table';
      created.push(free);

      expect(service.takeToHand([theirs, free])).toEqual([free]);
      expect(free.isInMyHand).toBe(true);
      expect(theirs.location.name).toBe('table');
    });

    it('puts into a stack only the cards of a handful nobody else holds, and gathers none round a card another holds', () => {
      themOnline(true);
      const theirs = peekedByThem();
      const free = Card.create('自由', 'front.png', 'back.png');
      free.location.name = 'table';
      created.push(free);
      const stack = aStack();

      expect(service.putIntoStack(stack, [theirs, free], 'top')).toEqual([free]);
      expect(stack.cards).toEqual([free]);
      expect(service.stackUp(theirs, [theirs])).toBeNull();
      expect(theirs.location.name).toBe('table');
    });

    it('handles nothing for a guest', () => {
      PeerCursor.myCursor.role = PeerRole.Guest;
      const card = Card.create('自由', 'front.png', 'back.png');
      card.location.name = 'table';
      created.push(card);

      expect(service.faceDown(card)).toBe(false);
      expect(service.takeToHand([card])).toEqual([]);
      expect(card.isFront).toBe(true);
    });
  });

  describe('drawing, breaking up and splitting a stack', () => {
    function deckOf(count: number): CardStack {
      const stack = CardStack.create('山札');
      stack.location.name = 'table';
      stack.location.x = 100;
      stack.location.y = 200;
      created.push(stack);
      for (let i = 0; i < count; i++) {
        const card = Card.create(`札${i}`, 'front.png', 'back.png');
        created.push(card);
        stack.putOnBottom(card);
      }
      return stack;
    }

    it('draws as many as it is asked for, staggered beside the stack, and what is left where it asks for more', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0);
      const stack = deckOf(3);

      const drawn = service.drawCards(stack, 2);
      expect(drawn.map((card) => [card.location.name, card.location.x, card.location.y])).toEqual([
        ['table', 200, 225],
        ['table', 218, 233],
      ]);
      expect(service.drawCards(stack, 5)).toHaveLength(1);
      expect(stack.cards).toHaveLength(0);
      expect(service.drawCard(stack)).toBeNull();
    });

    it('draws a card picked out of the stack to where one drawn off the top lands', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0);
      const stack = deckOf(3);
      stack.posZ = 40;
      const picked = stack.cards[1];

      expect(service.drawCard(stack, 0, picked)).toBe(picked);
      expect([picked.location.name, picked.location.x, picked.location.y, picked.posZ]).toEqual([
        'table',
        200,
        225,
        40,
      ]);
      expect(stack.cards).not.toContain(picked);
    });

    it('draws the top card into this seat’s hand, and none while it has no user id', () => {
      const stack = deckOf(2);
      const top = stack.topCard!;

      expect(service.drawToHand(stack)).toBe(top);
      expect(top.isInMyHand).toBe(true);

      PeerCursor.myCursor.userId = '';
      vi.spyOn(Network, 'peerContext', 'get').mockReturnValue({ userId: '' } as IPeerContext);
      expect(service.drawToHand(stack)).toBeNull();
      expect(stack.cards).toHaveLength(1);
    });

    it('scatters a stack broken up where it lay and takes the stack away', () => {
      const stack = deckOf(3);
      const cards = [...stack.cards];

      const loose = service.breakUp(stack);

      expect(loose).toEqual([...cards].reverse());
      expect(loose.every((card) => card.isLoose && card.location.name === 'table')).toBe(true);
      expect(ObjectStore.instance.get(stack.identifier)).toBeFalsy();
    });

    it('splits a stack into a pile for each participant, each counted once, and none for a seat alone', () => {
      const stack = deckOf(4);
      expect(service.splitSeats()).toBe(1);
      expect(service.split(stack)).toEqual([]);
      expect(stack.cards).toHaveLength(4);

      peer('again', 'さいど');
      const secondTab = new PeerCursor();
      secondTab.userId = 'again';
      secondTab.peerId = 'peer-again-2';
      secondTab.role = PeerRole.Player;
      secondTab.initialize();
      created.push(secondTab);
      linked.push(secondTab.peerId);
      peer('guest', 'けんがく', PeerRole.Guest);
      expect(service.splitSeats()).toBe(2);
      const piles = service.split(stack);
      created.push(...piles);

      expect(piles.map((pile) => pile.cards.length)).toEqual([2, 2]);
      expect(ObjectStore.instance.get(stack.identifier)).toBeFalsy();
    });

    it('puts the cards in the new piles before taking away the stack, which takes all it still holds', () => {
      peer('other', 'あいて');
      const internals = Network.instance as unknown as { connection: unknown; sendQueue(): void };
      const send = vi.fn();
      const stack = deckOf(4);
      const cards = [...stack.cards];
      internals.connection = { send };
      try {
        for (let i = 0; i < 5; i++) internals.sendQueue();
        send.mockClear();

        created.push(...service.split(stack));
        for (let i = 0; i < 5; i++) internals.sendQueue();

        const events = send.mock.calls.flatMap(
          (call) => call[0] as { eventName: string; data: { identifier?: string } }[]
        );
        const firstDelete = events.findIndex((event) => event.eventName === 'DELETE_GAME_OBJECT');
        const cardMoves = events.flatMap((event, index) =>
          cards.some((card) => card.identifier === event.data.identifier) ? [index] : []
        );
        expect(firstDelete).toBeGreaterThan(-1);
        expect(firstDelete).toBeGreaterThan(Math.max(...cardMoves));
      } finally {
        internals.connection = null;
      }
    });
  });

  describe('discardPairs()', () => {
    it('lays a matching pair face up on the discard pile', () => {
      const spade = trumpCard('s07');
      const heart = trumpCard('h07');
      const odd = trumpCard('c03');
      for (const card of [spade, heart, odd]) card.toHand('me');

      const pairs = service.discardPairs(service.handCardsOf('me'));

      expect(pairs).toHaveLength(1);
      const discard = ObjectStore.instance.getObjects<CardStack>(CardStack).find((stack) => stack.name === '捨て札');
      expect(discard?.cards).toHaveLength(2);
      expect(spade.isFront).toBe(true);
      expect(service.handCardsOf('me')).toEqual([odd]);
      if (discard) created.push(discard);
    });

    it('does nothing without a pair', () => {
      const card = trumpCard('s07');
      card.toHand('me');

      expect(service.discardPairs(service.handCardsOf('me'))).toEqual([]);
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });
  });

  describe('discardHand()', () => {
    function heldInOrder(...codes: string[]): Card[] {
      return codes.map((code, index) => {
        const card = trumpCard(code);
        card.toHand('me', 100 - index * 10);
        return card;
      });
    }

    function stacks(): CardStack[] {
      return ObjectStore.instance.getObjects<CardStack>(CardStack);
    }

    it('lays the whole hand on the table as one stack, face down, held by nobody, in the order of the hand', () => {
      const cards = heldInOrder('s01', 'h05', 'x01');
      cards[1].state = CardState.FRONT;
      cards[2].owner = 'me';
      const inHand = service.handCardsOf('me');
      expect(inHand).toEqual([...cards].reverse());

      const stack = service.discardHand()!;
      created.push(stack);

      expect(stack.cards).toEqual(inHand);
      expect(stack.location.name).toBe('table');
      expect(stack.cards.map((card) => [card.state, card.owner, card.location.name])).toEqual([
        [CardState.BACK, '', 'table'],
        [CardState.BACK, '', 'table'],
        [CardState.BACK, '', 'table'],
      ]);
      expect(stack.cards.some((card) => card.isVisible)).toBe(false);
      expect(service.handCardsOf('me')).toEqual([]);
      expect(sendSystemNotice.mock.calls).toEqual([
        ['card', encodeI18nMessage('feature.card.message.discardedHand', { name: 'わたし', count: 3 })],
      ]);
    });

    it('turns each card face down and lets go of it before it leaves the hand for the table', () => {
      const cards = heldInOrder('s01', 'h05');
      cards[0].state = CardState.FRONT;
      cards[1].owner = 'me';
      const asItLeft: [CardState, string, string][] = [];
      const putOnBottom = CardStack.prototype.putOnBottom;
      vi.spyOn(CardStack.prototype, 'putOnBottom').mockImplementation(function (this: CardStack, card: Card) {
        asItLeft.push([card.state, card.owner, card.location.name]);
        return putOnBottom.call(this, card);
      });

      const stack = service.discardHand()!;
      created.push(stack);

      expect(asItLeft).toEqual([
        [CardState.BACK, '', handLocationOf('me')],
        [CardState.BACK, '', handLocationOf('me')],
      ]);
    });

    it('lays the stack beside where a new discard stack is laid, not over it', () => {
      for (const code of ['s07', 'h07']) trumpCard(code).toHand('me');
      service.discardPairs(service.handCardsOf('me'));
      const discard = stacks().find((stack) => stack.name === '捨て札')!;
      created.push(discard);
      heldInOrder('s01');

      const stack = service.discardHand()!;
      created.push(stack);

      expect(stack).not.toBe(discard);
      expect([stack.location.name, stack.location.x, stack.location.y]).toEqual([
        discard.location.name,
        discard.location.x * 2,
        discard.location.y,
      ]);
    });

    it('does nothing with an empty hand', () => {
      trumpCard('s01').toHand('other');
      const before = stacks().length;

      expect(service.discardHand()).toBeNull();

      expect(stacks()).toHaveLength(before);
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });

    it('does nothing for a seat that may not change the table', () => {
      const cards = heldInOrder('s01', 's02');
      PeerCursor.myCursor.role = PeerRole.Guest;
      const before = stacks().length;

      expect(service.discardHand()).toBeNull();

      expect(service.handCardsOf('me')).toEqual([...cards].reverse());
      expect(stacks()).toHaveLength(before);
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });
  });

  describe('the words on the backs of cards', () => {
    it('stay with the cards gathered into a stack and with a hand laid down as one', () => {
      const trap = trumpCard('s01');
      const event = trumpCard('h05');
      trap.location.name = 'table';
      event.location.name = 'table';
      trap.backText = '罠';
      event.backText = 'イベント';

      const gathered = service.stackUp(trap, [trap, event])!;
      created.push(gathered);
      expect(gathered.cards.map((card) => card.backText)).toEqual(['罠', 'イベント']);

      gathered.drawCardAll().forEach((card, index) => card.toHand('me', index));
      const laid = service.discardHand()!;
      created.push(laid);
      expect(laid.cards.map((card) => [card.backText, card.wordsShownOn()])).toEqual([
        ['罠', '罠'],
        ['イベント', 'イベント'],
      ]);
    });
  });

  describe("the room's way of showing hands", () => {
    function setReveal(reveal: HandReveal): void {
      Config.instance.handReveal = reveal;
    }

    afterEach(() => {
      const config = ObjectStore.instance.get('Config');
      if (config) ObjectStore.instance.remove(config);
      Config.forget();
    });

    /** A card lying face up where it is, so that a way into a hand that leaves its facing alone shows. */
    function faceUpCard(location: string): Card {
      const card = trumpCard('s07');
      card.setLocation(location);
      card.state = CardState.FRONT;
      return card;
    }

    /** A stack on the table holding face-up cards, the first on top. */
    function faceUpStack(...codes: string[]): CardStack {
      const stack = CardStack.create('山札');
      stack.location.name = 'table';
      created.push(stack);
      for (const code of codes) {
        const card = trumpCard(code);
        card.state = CardState.FRONT;
        stack.putOnBottom(card);
      }
      return stack;
    }

    interface WayIntoHand {
      readonly name: string;
      readonly gameMaster?: boolean;
      /** Puts cards into a hand the way it does, and gives back the cards it put in. */
      enter(): Card[];
    }

    /**
     * Every way a card enters a hand, each starting from cards lying face up, so that one that leaves
     * the facing alone or decides it anywhere but the one place shows.
     */
    const WAYS_INTO_A_HAND: readonly WayIntoHand[] = [
      {
        name: 'taking a card off the table',
        enter: () => service.takeToHand([faceUpCard('table')]),
      },
      {
        name: 'drawing the top card of a stack',
        enter: () => [service.drawToHand(faceUpStack('s01'))!],
      },
      {
        name: 'being dealt a stack',
        enter: () => {
          peer('other', 'あいて');
          const stack = faceUpStack('s01', 's02', 's03', 's04');
          const cards = [...stack.cards];
          service.dealAll(stack);
          return cards;
        },
      },
      {
        name: "drawing from another's hand",
        enter: () => {
          const card = faceUpCard(handLocationOf('other'));
          service.drawFromHand(card, 'あいて');
          return [card];
        },
      },
      {
        name: 'being given a card from a hand',
        enter: () => {
          peer('other', 'あいて');
          const card = faceUpCard(handLocationOf('me'));
          service.giveFromHand(card, 'other');
          return [card];
        },
      },
      {
        name: 'being handed the hand of one who left',
        gameMaster: true,
        enter: () => {
          peer('other', 'あいて');
          const card = faceUpCard(handLocationOf('gone'));
          service.handOverAbsentHand('gone', 'other');
          return [card];
        },
      },
    ];

    /**
     * How the cards a way put into a hand lie, for each way of showing hands, and the ways that put a
     * card into a hand anywhere but in enterHand.
     */
    function facesUnder(transport: 'skyway' | 'server'): { faces: Record<string, string[]>; bypassed: string[] } {
      vi.spyOn(Network, 'transport', 'get').mockReturnValue(transport);
      let entering = 0;
      const bypassed: string[] = [];
      const enterHand = service.enterHand.bind(service);
      vi.spyOn(service, 'enterHand').mockImplementation((cards, holder) => {
        entering++;
        try {
          enterHand(cards, holder);
        } finally {
          entering--;
        }
      });
      const toHand = Card.prototype.toHand;
      let way = '';
      vi.spyOn(Card.prototype, 'toHand').mockImplementation(function (this: Card, ...args) {
        if (entering < 1) bypassed.push(way);
        toHand.apply(this, args);
      });

      const faces: Record<string, string[]> = {};
      for (const each of WAYS_INTO_A_HAND) {
        way = each.name;
        faces[way] = HAND_REVEALS.map((reveal) => {
          PeerCursor.myCursor.role = each.gameMaster ? PeerRole.GameMaster : PeerRole.Player;
          setReveal(reveal);
          const cards = each.enter();
          const inHand = cards.length > 0 && cards.every((card) => card.isInAnyHand);
          const sides = new Set(cards.map((card) => (card.isFront ? 'up' : 'down')));
          for (const object of created.splice(0)) object.destroy();
          for (const cursor of ObjectStore.instance.getObjects<PeerCursor>(PeerCursor)) {
            if (cursor !== PeerCursor.myCursor) ObjectStore.instance.delete(cursor, false);
          }
          linked.length = 0;
          return inHand && sides.size === 1 ? [...sides][0] : 'not entered alike';
        });
      }
      return { faces, bypassed };
    }

    it('lets every way into a hand enter face down but where every hand is shown, over SkyWay', () => {
      const { faces, bypassed } = facesUnder('skyway');

      expect(HAND_REVEALS).toEqual(['each', 'all', 'none']);
      expect(faces).toEqual({
        'taking a card off the table': ['down', 'up', 'down'],
        'drawing the top card of a stack': ['down', 'up', 'down'],
        'being dealt a stack': ['down', 'up', 'down'],
        "drawing from another's hand": ['down', 'up', 'down'],
        'being given a card from a hand': ['down', 'up', 'down'],
        'being handed the hand of one who left': ['down', 'up', 'down'],
      });
      expect(bypassed).toEqual([]);
    });

    it("draws a card out of another's hand face down on a room server, but where the game master moves it", () => {
      const { faces, bypassed } = facesUnder('server');

      expect(faces).toEqual({
        'taking a card off the table': ['down', 'up', 'down'],
        'drawing the top card of a stack': ['down', 'up', 'down'],
        'being dealt a stack': ['down', 'up', 'down'],
        "drawing from another's hand": ['down', 'down', 'down'],
        'being given a card from a hand': ['down', 'up', 'down'],
        'being handed the hand of one who left': ['down', 'up', 'down'],
      });
      expect(bypassed).toEqual([]);
    });

    it("writes a draw from another's hand as before: into your own hand, face down, with nobody peeking", () => {
      vi.spyOn(Network, 'transport', 'get').mockReturnValue('server');
      setReveal('all');
      const card = faceUpCard(handLocationOf('other'));
      card.owner = 'other';

      service.drawFromHand(card, 'あいて');

      expect([card.location.name, card.state, card.owner]).toEqual([handLocationOf('me'), CardState.BACK, '']);
    });

    it('shows one card of your hand where it stays, and hides it again, saying nothing in chat', () => {
      const card = trumpCard('s07');
      card.toHand('me');

      expect(service.revealInHand(card)).toBe(true);
      expect([card.location.name, card.isFront]).toEqual([handLocationOf('me'), true]);
      expect(service.revealInHand(card)).toBe(false);

      expect(service.hideInHand(card)).toBe(true);
      expect([card.location.name, card.isFront]).toEqual([handLocationOf('me'), false]);
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });

    it('lets nobody hide a card where every hand is shown, nor show one where none is, the game master least of all', () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      const shown = trumpCard('s07');
      shown.toHand('me', 0, true);
      const hidden = trumpCard('s08');
      hidden.toHand('me');

      setReveal('all');
      expect(service.hideInHand(shown)).toBe(false);
      expect(service.hideHand()).toBe(0);
      expect(shown.isFront).toBe(true);

      setReveal('none');
      expect(service.revealInHand(hidden)).toBe(false);
      expect(service.revealHand()).toBe(0);
      expect(hidden.isFront).toBe(false);
      expect(sendSystemNotice).not.toHaveBeenCalled();
    });

    it("shows or hides nothing of another's hand, nor for a guest", () => {
      const theirs = trumpCard('s07');
      theirs.toHand('other');
      expect(service.revealInHand(theirs)).toBe(false);

      const mine = trumpCard('s08');
      mine.toHand('me');
      PeerCursor.myCursor.role = PeerRole.Guest;
      expect(service.revealInHand(mine)).toBe(false);
      expect(service.revealHand()).toBe(0);

      expect([theirs.isFront, mine.isFront]).toEqual([false, false]);
    });

    it('shows the whole hand, saying who and how many cards it holds, and hides it saying only who', () => {
      const cards = ['s01', 's02', 's03'].map((code, index) => {
        const card = trumpCard(code);
        card.toHand('me', index);
        return card;
      });
      service.revealInHand(cards[0]);

      expect(service.revealHand()).toBe(2);
      expect(cards.every((card) => card.isFront && card.isInMyHand)).toBe(true);
      expect(service.hideHand()).toBe(3);
      expect(cards.some((card) => card.isFront)).toBe(false);

      expect(sendSystemNotice.mock.calls).toEqual([
        ['card', encodeI18nMessage('feature.card.message.revealedHand', { name: 'わたし', count: 3 })],
        ['card', encodeI18nMessage('feature.card.message.hidHand', { name: 'わたし' })],
      ]);
    });

    it('reads each holder choosing in a room with no config yet, and makes none', () => {
      expect(ObjectStore.instance.get('Config')).toBeFalsy();

      expect(service.handReveal()).toBe('each');
      const card = trumpCard('s07');
      card.toHand('me');
      expect(service.revealInHand(card)).toBe(true);

      expect(ObjectStore.instance.get('Config')).toBeFalsy();
    });
  });
});
