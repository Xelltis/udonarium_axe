import { TestBed } from '@angular/core/testing';
import { MinigamePurseService } from '@axe/application/minigame/minigame-purse.service';
import { SicboService } from '@axe/application/sicbo/sicbo.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement, DataElementType } from '@axe/domain/data/data-element';
import { POINTS_STAKE } from '@axe/domain/minigame/minigame-stake';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { readBet } from '@axe/domain/sicbo/sicbo-bet';
import { SICBO_TABLE_IDENTIFIER, SicboTable } from '@axe/domain/sicbo/sicbo-table';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** Bytes that throw the given faces, as the browser's random source would hand them over. */
function bytesFor(...faces: number[]): (count: number) => Uint8Array {
  return (count) => {
    const bytes = new Uint8Array(count).fill(255);
    faces.forEach((face, i) => (bytes[i] = face - 1));
    return bytes;
  };
}

describe('SicboService', () => {
  let service: SicboService;
  let table: SicboTable;

  function seat(peerId: string, role: string = PeerRole.Player, name = peerId): PeerCursor {
    const cursor = new PeerCursor();
    cursor.peerId = peerId;
    cursor.name = name;
    cursor.role = role as PeerCursor['role'];
    cursor.initialize();
    return cursor;
  }

  /** A character this seat holds, with hit points of 12 out of 20 on its sheet. */
  function myHitPoints(): { piece: GameCharacter; hp: DataElement } {
    const piece = GameCharacter.create('剣士', 1, '');
    piece.owner = 'me';
    const hp = DataElement.create('HP', 20, { type: DataElementType.NUMBER_RESOURCE, currentValue: '12' });
    piece.detailDataElement!.appendChild(hp);
    return { piece, hp };
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.peerId = 'me-peer';
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.name = 'わたし';
    PeerCursor.myCursor.role = PeerRole.Player;
    table = new SicboTable(SICBO_TABLE_IDENTIFIER);
    table.initialize();
    service = TestBed.inject(SicboService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
    localStorage.clear();
  });

  describe('the round', () => {
    it('throws three dice only when the round is called, passing over the bytes that would lean', () => {
      expect(service.shake()).toBeNull();
      expect([table.currentPhase, table.dealer, table.dice]).toEqual(['open', 'me-peer', '']);

      expect(service.call(bytesFor(3, 252 + 1, 5, 6))).toBeNull();
      expect([table.currentPhase, table.shownDice, table.pastThrows]).toEqual(['shown', [3, 5, 6], [[3, 5, 6]]]);
    });

    it('lets only the dealer call while the dealer is here, and anyone who plays once the dealer has left', () => {
      const dealer = seat('dealer-peer');
      table.open('r1', 'dealer-peer', 1);

      expect(service.call(bytesFor(1, 2, 3))).toBe('notCaller');
      ObjectStore.instance.remove(dealer);
      expect(service.sweep()).toBeNull();
      expect(table.currentPhase).toBe('idle');
    });

    it('lets a seat that only watches do nothing at the table', () => {
      PeerCursor.myCursor.role = PeerRole.Guest;

      expect([service.mayPlay(), service.mayShake(), service.shake()]).toEqual([false, false, 'guest']);
      table.open('r1', 'me-peer', 1);
      expect(service.bet([{ spot: 'big', amount: 10 }], POINTS_STAKE)).toBe('guest');
      expect(service.call(bytesFor(1, 2, 3))).toBe('guest');
    });
  });

  describe('betting', () => {
    beforeEach(() => service.shake());

    it('puts every chip down at once, each spot added up and laid out in the order of the layout', () => {
      expect(
        service.bet(
          [
            { spot: 'total-10', amount: 20 },
            { spot: 'big', amount: 50 },
            { spot: 'total-10', amount: 10 },
          ],
          POINTS_STAKE
        )
      ).toBeNull();

      expect(service.myBet()?.chips).toEqual([
        { spot: 'big', amount: 50 },
        { spot: 'total-10', amount: 30 },
      ]);
    });

    it('takes no bet without a chip, nor one of more points than the stake holds', () => {
      expect(service.bet([], POINTS_STAKE)).toBe('noAmount');
      expect(
        service.bet(
          [
            { spot: 'big', amount: 600 },
            { spot: 'small', amount: 401 },
          ],
          POINTS_STAKE
        )
      ).toBe('overHeld');
      expect(
        service.bet(
          [
            { spot: 'big', amount: 600 },
            { spot: 'small', amount: 400 },
          ],
          POINTS_STAKE
        )
      ).toBeNull();
    });

    it("holds a character's value to what it is now", () => {
      const { piece, hp } = myHitPoints();
      const stake = { kind: 'item', character: piece.identifier, item: hp.identifier } as const;

      expect(service.bet([{ spot: 'odd', amount: 13 }], stake)).toBe('overHeld');
      expect(service.bet([{ spot: 'odd', amount: 12 }], stake)).toBeNull();
      expect(service.myBet()?.stake).toEqual(stake);
    });

    it('takes a bet back while the round is open, and takes none once it is called', () => {
      service.bet([{ spot: 'big', amount: 10 }], POINTS_STAKE);

      expect(service.withdraw()).toBeNull();
      expect(service.myBet()).toBeNull();
      service.bet([{ spot: 'big', amount: 10 }], POINTS_STAKE);
      service.call(bytesFor(1, 2, 3));
      expect(service.withdraw()).toBe('closed');
      expect(service.bet([{ spot: 'small', amount: 10 }], POINTS_STAKE)).toBe('closed');
    });

    it('lists the bets of every seat on the round, and none from a round before', () => {
      const other = seat('other-peer', PeerRole.Player, 'あなた');
      other.sicboBets = JSON.stringify({ r: table.round, p: { 'triple-6': 5 } });
      seat('old-peer').sicboBets = JSON.stringify({ r: 'before', p: { big: 5 } });
      service.bet([{ spot: 'big', amount: 10 }], POINTS_STAKE);

      expect(service.bets().map(({ seat, mine, bet }) => [seat, mine, bet.chips])).toEqual(
        expect.arrayContaining([
          ['わたし', true, [{ spot: 'big', amount: 10 }]],
          ['あなた', false, [{ spot: 'triple-6', amount: 5 }]],
        ])
      );
      expect(service.bets()).toHaveLength(2);
    });

    it('offers the chips of the bet before to lay out again, until a bet is put down on this round', () => {
      service.bet([{ spot: 'big', amount: 10 }], POINTS_STAKE);
      expect(service.previousChips()).toEqual([]);
      service.call(bytesFor(1, 2, 3));
      service.shake();

      expect(service.previousChips()).toEqual([{ spot: 'big', amount: 10 }]);
      service.bet([{ spot: 'small', amount: 10 }], POINTS_STAKE);
      expect(service.previousChips()).toEqual([]);
    });
  });

  describe('settling', () => {
    beforeEach(() => service.shake());

    it('settles every spot of the bet on the throw once, and writes what it came to on the seat', () => {
      const purse = TestBed.inject(MinigamePurseService);
      service.bet(
        [
          { spot: 'small', amount: 100 },
          { spot: 'total-9', amount: 10 },
          { spot: 'single-3', amount: 20 },
        ],
        POINTS_STAKE
      );
      service.call(bytesFor(3, 3, 3));

      expect(service.settleMine()).toEqual({ kind: 'settled', from: 1000, to: 1020, payout: -100 + 60 + 60 });
      expect(purse.points()).toBe(1020);
      expect(readBet(PeerCursor.myCursor.sicboBets)?.settled).toEqual({ from: 1000, to: 1020 });
      expect(service.settleMine()).toBeNull();
      expect(purse.points()).toBe(1020);
    });

    it("moves a character's value no lower than nothing", () => {
      const { piece, hp } = myHitPoints();
      service.bet([{ spot: 'big', amount: 12 }], { kind: 'item', character: piece.identifier, item: hp.identifier });
      service.call(bytesFor(1, 1, 2));

      expect(service.settleMine()).toEqual({ kind: 'settled', from: 12, to: 0, payout: -12 });
      expect(Number(hp.currentValue)).toBe(0);
    });

    it('settles nothing before the throw is shown, nor a round swept', () => {
      service.bet([{ spot: 'big', amount: 10 }], POINTS_STAKE);

      expect(service.settleMine()).toBeNull();
      service.sweep();
      expect(service.settleMine()).toBeNull();
    });
  });
});
