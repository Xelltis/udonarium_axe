import { TestBed } from '@angular/core/testing';
import { ChohanService } from '@axe/application/chohan/chohan.service';
import { ChohanPurseService } from '@axe/application/chohan/chohan-purse.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { readBet } from '@axe/domain/chohan/chohan-bet';
import { CHOHAN_TABLE_IDENTIFIER, ChohanTable } from '@axe/domain/chohan/chohan-table';
import {
  DataElement,
  DataElementAttribute,
  DataElementFieldType,
  DataElementType,
} from '@axe/domain/data/data-element';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** Bytes that throw the given faces, as the browser's random source would hand them over. */
function bytesFor(...faces: number[]): (count: number) => Uint8Array {
  return (count) => {
    const bytes = new Uint8Array(count).fill(255);
    faces.forEach((face, i) => (bytes[i] = face - 1));
    return bytes;
  };
}

describe('ChohanService', () => {
  let service: ChohanService;
  let table: ChohanTable;

  /** A character held by the given user, with hit points, gold and a worked-out total on its sheet. */
  function character(owner: string, name = '剣士'): { piece: GameCharacter; hp: DataElement; gold: DataElement } {
    const piece = GameCharacter.create(name, 1, '');
    piece.owner = owner;
    const sheet = piece.detailDataElement!;
    const hp = DataElement.create('HP', 20, { type: DataElementType.NUMBER_RESOURCE, currentValue: '12' });
    const gold = DataElement.create('所持金', '120', {
      [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.NUMBER,
    });
    const total = DataElement.create('合計', '9', { [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.CALC });
    sheet.appendChild(hp);
    sheet.appendChild(gold);
    sheet.appendChild(total);
    return { piece, hp, gold };
  }

  function seat(peerId: string, role: string = PeerRole.Player, name = peerId): PeerCursor {
    const cursor = new PeerCursor();
    cursor.peerId = peerId;
    cursor.name = name;
    cursor.role = role as PeerCursor['role'];
    cursor.initialize();
    return cursor;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.peerId = 'me-peer';
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.name = 'わたし';
    PeerCursor.myCursor.role = PeerRole.Player;
    table = new ChohanTable(CHOHAN_TABLE_IDENTIFIER);
    table.initialize();
    service = TestBed.inject(ChohanService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
  });

  describe('the round', () => {
    it('puts the cup down with this seat dealing, and no second time while the round is open', () => {
      expect(service.shake()).toBeNull();

      expect([table.currentPhase, table.dealer, table.round.length > 0, table.dice]).toEqual([
        'open',
        'me-peer',
        true,
        '',
      ]);
      expect(service.mayShake()).toBe(false);
      expect(service.shake()).toBe('open');
    });

    it('throws the dice only when the round is called, from the random bytes, passing over those that would lean', () => {
      service.shake();

      expect(table.shownDice).toBeNull();
      expect(service.call(bytesFor(3, 252 + 1, 5))).toBeNull();
      expect([table.currentPhase, table.shownDice, table.pastThrows]).toEqual(['shown', [3, 5], [[3, 5]]]);
    });

    it('lets only the dealer call or sweep while the dealer is here, and anyone who plays once the dealer has left', () => {
      const dealer = seat('dealer-peer');
      table.open('r1', 'dealer-peer', 1);

      expect(service.mayCall()).toBe(false);
      expect(service.call(bytesFor(1, 2))).toBe('notCaller');
      expect(service.sweep()).toBe('notCaller');

      ObjectStore.instance.remove(dealer);

      expect(service.mayCall()).toBe(true);
      expect(service.sweep()).toBeNull();
      expect(table.currentPhase).toBe('idle');
    });

    it('lets anyone who plays call a round whose dealer only watches now', () => {
      seat('dealer-peer', PeerRole.Guest);
      table.open('r1', 'dealer-peer', 1);

      expect(service.mayCall()).toBe(true);
    });

    it('calls and sweeps no round that is not open', () => {
      expect(service.call(bytesFor(1, 2))).toBe('closed');
      expect(service.sweep()).toBe('closed');
    });

    it('lets a seat that only watches do nothing at the table', () => {
      PeerCursor.myCursor.role = PeerRole.Guest;

      expect(service.mayShake()).toBe(false);
      expect(service.shake()).toBe('guest');
      table.open('r1', 'me-peer', 1);
      expect(service.mayCall()).toBe(false);
      expect(service.call(bytesFor(1, 2))).toBe('guest');
      expect(service.sweep()).toBe('guest');
      expect(service.bet('cho', 10, { kind: 'points' })).toBe('guest');
      expect(service.withdraw()).toBe('guest');
      expect(PeerCursor.myCursor.chohanBet).toBe('');
    });
  });

  describe('bets', () => {
    beforeEach(() => table.open('r1', 'dealer-peer', 1));

    it('puts a bet of points down on this seat, held to the points this browser has', () => {
      expect(service.bet('han', 5000, { kind: 'points' })).toBeNull();

      expect(service.myBet()).toEqual({ round: 'r1', side: 'han', amount: 1000, stake: { kind: 'points' } });
    });

    it('takes no bet of nothing, and none while no round is open', () => {
      expect(service.bet('cho', 0, { kind: 'points' })).toBe('noAmount');
      table.sweep(2);
      expect(service.bet('cho', 10, { kind: 'points' })).toBe('closed');
      expect(PeerCursor.myCursor.chohanBet).toBe('');
    });

    it('changes a bet put down, and takes it back', () => {
      service.bet('cho', 100, { kind: 'points' });
      service.bet('han', 300, { kind: 'points' });

      expect(service.myBet()?.side).toBe('han');
      expect(service.myBet()?.amount).toBe(300);
      expect(service.withdraw()).toBeNull();
      expect(service.myBet()).toBeNull();
    });

    it("stakes a number on this seat's own character, held to what it holds", () => {
      const { piece, hp } = character('me');

      expect(service.bet('cho', 50, { kind: 'item', character: piece.identifier, item: hp.identifier })).toBeNull();
      expect(service.myBet()?.amount).toBe(12);
    });

    it("stakes nothing on another's character, on a number worked out, or once the room keeps sheets from being staked", () => {
      const theirs = character('someone');
      const mine = character('me');
      const worked = mine.piece.detailDataElement!.children.find(
        (child) => (child as DataElement).name === '合計'
      ) as DataElement;

      expect(
        service.bet('cho', 5, { kind: 'item', character: theirs.piece.identifier, item: theirs.hp.identifier })
      ).toBe('notYours');
      expect(service.bet('cho', 5, { kind: 'item', character: mine.piece.identifier, item: worked.identifier })).toBe(
        'noItem'
      );
      expect(
        service.bet('cho', 5, { kind: 'item', character: mine.piece.identifier, item: theirs.hp.identifier })
      ).toBe('noItem');
      Config.instance.chohanItemStakes = false;
      expect(service.bet('cho', 5, { kind: 'item', character: mine.piece.identifier, item: mine.hp.identifier })).toBe(
        'itemStakesOff'
      );
    });

    it("offers this seat's own characters with numbers to stake, every one to the game master, none in the graveyard", () => {
      const mine = character('me', '自分の');
      const theirs = character('someone', 'よその');
      const buried = character('me', '墓の');
      buried.piece.setLocation('graveyard');

      expect(service.stakeChoices().map((choice) => choice.character)).toEqual([mine.piece]);
      const staked = service.stakeChoices()[0].items.map((item) => item.element.name);
      expect(staked).toEqual(expect.arrayContaining(['HP', '所持金']));
      expect(staked).not.toContain('合計');
      expect(staked).not.toContain('POS');
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      expect(service.stakeChoices().map((choice) => choice.character)).toEqual([mine.piece, theirs.piece]);
    });

    it('names a stake by its character and item, the name hidden from a player who may not see it', () => {
      const mine = character('me', '自分の');
      const theirs = character('someone', '伏せた');
      theirs.piece.hideName = true;

      expect(service.stakeNames({ kind: 'item', character: mine.piece.identifier, item: mine.hp.identifier })).toEqual({
        character: '自分の',
        item: 'HP',
      });
      expect(
        service.stakeNames({ kind: 'item', character: theirs.piece.identifier, item: theirs.gold.identifier })
      ).toEqual({ character: '？？？', item: '所持金' });
      expect(service.stakeNames({ kind: 'points' })).toBeNull();
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      expect(
        service.stakeNames({ kind: 'item', character: theirs.piece.identifier, item: theirs.gold.identifier })
      ).toEqual({ character: '伏せた', item: '所持金' });
    });

    it('lists the bets on the round seat by seat, leaving out those on another', () => {
      const other = seat('other-peer', PeerRole.Player, 'あなた');
      other.chohanBet = JSON.stringify({ r: 'r1', s: 'cho', a: 40 });
      seat('old-peer').chohanBet = JSON.stringify({ r: 'r0', s: 'han', a: 10 });
      service.bet('han', 20, { kind: 'points' });

      expect(service.bets().map((entry) => [entry.seat, entry.mine, entry.bet.side, entry.bet.amount])).toEqual([
        ['わたし', true, 'han', 20],
        ['あなた', false, 'cho', 40],
      ]);
    });
  });

  describe('settling', () => {
    beforeEach(() => table.open('r1', 'dealer-peer', 1));

    it('pays a bet of points on the right side, and settles it once only', () => {
      service.bet('cho', 200, { kind: 'points' });
      table.show([2, 4], 2);

      expect(service.settleMine()).toEqual({ kind: 'settled', from: 1000, to: 1200, payout: 200 });
      expect(TestBed.inject(ChohanPurseService).points()).toBe(1200);
      expect(readBet(PeerCursor.myCursor.chohanBet)?.settled).toEqual({ from: 1000, to: 1200 });
      expect(service.settleMine()).toBeNull();
    });

    it('settles no round twice, even where the bet comes back as it was before it was settled', () => {
      service.bet('cho', 200, { kind: 'points' });
      const unsettled = PeerCursor.myCursor.chohanBet;
      table.show([1, 2], 2);
      service.settleMine();
      PeerCursor.myCursor.chohanBet = unsettled;

      expect(service.settleMine()).toBeNull();
      expect(TestBed.inject(ChohanPurseService).points()).toBe(800);
    });

    it("takes a lost stake out of the character's number, never below nothing, and a won one no past its maximum", () => {
      const { piece, hp, gold } = character('me');
      service.bet('han', 12, { kind: 'item', character: piece.identifier, item: hp.identifier });
      table.show([3, 3], 2);

      expect(service.settleMine()).toEqual({ kind: 'settled', from: 12, to: 0, payout: -12 });
      expect(Number(hp.currentValue)).toBe(0);

      table.open('r2', 'dealer-peer', 3);
      gold.value = '15';
      service.bet('cho', 10, { kind: 'item', character: piece.identifier, item: gold.identifier });
      table.show([1, 1], 4);
      expect(service.settleMine()).toEqual({ kind: 'settled', from: 15, to: 25, payout: 10 });

      hp.currentValue = '18';
      table.open('r3', 'dealer-peer', 5);
      service.bet('cho', 5, { kind: 'item', character: piece.identifier, item: hp.identifier });
      table.show([6, 6], 6);
      expect(service.settleMine()).toEqual({ kind: 'settled', from: 18, to: 20, payout: 5 });
    });

    it('lets a stake whose piece is gone, or which the room has since kept from being staked, come to nothing', () => {
      const { piece, hp } = character('me');
      service.bet('cho', 5, { kind: 'item', character: piece.identifier, item: hp.identifier });
      piece.destroy();
      table.show([2, 2], 2);

      expect(service.settleMine()).toEqual({ kind: 'voided' });
      expect(readBet(PeerCursor.myCursor.chohanBet)?.voided).toBe(true);

      const other = character('me');
      table.open('r2', 'dealer-peer', 3);
      service.bet('cho', 5, { kind: 'item', character: other.piece.identifier, item: other.hp.identifier });
      Config.instance.chohanItemStakes = false;
      table.show([2, 2], 4);
      expect(service.settleMine()).toEqual({ kind: 'voided' });
      expect(Number(other.hp.currentValue)).toBe(12);
    });

    it('settles nothing on a round swept, nor a bet left over from another round', () => {
      service.bet('cho', 100, { kind: 'points' });
      table.sweep(2);

      expect(service.settleMine()).toBeNull();
      table.open('r2', 'dealer-peer', 3);
      table.show([2, 2], 4);
      expect(service.settleMine()).toBeNull();
      expect(TestBed.inject(ChohanPurseService).points()).toBe(1000);
    });
  });
});
