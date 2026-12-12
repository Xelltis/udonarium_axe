import { TestBed } from '@angular/core/testing';
import { MinigamePurseService } from '@axe/application/minigame/minigame-purse.service';
import { MinigameStakeService } from '@axe/application/minigame/minigame-stake.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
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

describe('MinigameStakeService', () => {
  let service: MinigameStakeService;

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

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.role = PeerRole.Player;
    service = TestBed.inject(MinigameStakeService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
    localStorage.clear();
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

  it('holds a stake to the points this browser has or what the number holds, and says why one may not be bet', () => {
    const mine = character('me');
    const theirs = character('someone');

    expect(service.heldIn({ kind: 'points' })).toBe(1000);
    expect(service.heldIn({ kind: 'item', character: mine.piece.identifier, item: mine.hp.identifier })).toBe(12);
    expect(service.heldIn({ kind: 'item', character: theirs.piece.identifier, item: theirs.hp.identifier })).toBe(
      'notYours'
    );
    expect(service.heldIn({ kind: 'item', character: mine.piece.identifier, item: theirs.hp.identifier })).toBe(
      'noItem'
    );
    Config.instance.minigameItemStakes = false;
    expect(service.heldIn({ kind: 'item', character: mine.piece.identifier, item: mine.hp.identifier })).toBe(
      'itemStakesOff'
    );
  });

  it('settles a stake once only under its key, the points or the number, and lets one gone come to nothing', () => {
    const mine = character('me');
    const item = { kind: 'item', character: mine.piece.identifier, item: mine.hp.identifier } as const;

    expect(service.settle('r1/me', { kind: 'points' }, -300)).toEqual({
      kind: 'settled',
      from: 1000,
      to: 700,
      payout: -300,
    });
    expect(service.settle('r1/me', { kind: 'points' }, -300)).toBeNull();
    expect(TestBed.inject(MinigamePurseService).points()).toBe(700);
    expect(service.settle('r2/me', item, 30)).toEqual({ kind: 'settled', from: 12, to: 20, payout: 30 });
    expect(Number(mine.hp.currentValue)).toBe(20);
    mine.piece.destroy();
    expect(service.settle('r3/me', item, 5)).toEqual({ kind: 'voided' });
    expect(service.settle('r3/me', item, 5)).toBeNull();
  });
});
