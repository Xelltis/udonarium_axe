import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventurePartyService } from '@axe/application/adventure/adventure-party.service';
import { AdventureShopService, type ShopBar } from '@axe/application/adventure/adventure-shop.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { readRulesKey, writeRulesKey } from '@axe/domain/adventure/rules-key';
import { readRunPouch, type RunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { readFightersKept, readRunBands } from '@axe/domain/adventure/run-records';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { ADVENTURE_PROVIDERS, floorInFight, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('AdventureShopService', () => {
  let shop: AdventureShopService;
  let store: ObjectStore;
  let said: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    store = TestBed.inject(ObjectStore);
    shop = TestBed.inject(AdventureShopService);
    TestBed.inject(AdventureFightService).draw = () => 0.5;
    said = [];
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
      return null;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** Has this seat play in a room that somebody else leads. */
  function sitAsPlayer(): void {
    PeerCursor.myCursor.role = PeerRole.Player;
    const leader = new PeerCursor('leader');
    leader.role = PeerRole.GameMaster;
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([PeerCursor.myCursor, leader]);
  }

  async function floorWith(pouch: Partial<RunPouch>, rows = ['ab.'], edition: RulesEdition = '5.2.1') {
    const floor = littleFloor(rows);
    if (edition === '5.1') {
      floor.run.edition = edition;
      for (const letter of rows.join('').replace(/[^a-z]/g, ''))
        floor.piece(letter).rulesKey = writeRulesKey({ edition, role: 'fighter', level: 1 });
    }
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    floor.run.pouch = writeRunPouch({ gold: 0, items: {}, worn: {}, goods: {}, ...pouch });
    return floor;
  }

  const boardOf = ({ run }: LittleFloor) => TestBed.inject(AdventureBoardService).read(run)!;
  const barOf = (floor: LittleFloor): ShopBar | null => shop.barOf(boardOf(floor));
  const have = ({ run, piece }: LittleFloor, letter: string, what: string) =>
    TestBed.inject(AdventurePartyService).obey(
      run,
      { doing: 'trade', who: piece(letter).sceneKey, what },
      PeerCursor.myCursor
    );
  const pouchOf = ({ run }: LittleFloor) => {
    const { gold, change = 0, goods = {} } = readRunPouch(run.pouch);
    return { copper: gold * 100 + change, goods };
  };
  const packOf = ({ piece }: LittleFloor, letter: string) => {
    const key = readRulesKey(piece(letter).rulesKey);
    return key && 'role' in key ? key.pack : undefined;
  };
  const deedsOf = (floor: LittleFloor) => boardOf(floor).cast[0].fighter.creature.actions ?? [];
  const paletteOf = ({ piece }: LittleFloor, letter: string) => piece(letter).chatPalette!.getPalette().join('\n');

  describe('barOf', () => {
    it('is open before a floor has been fought on, and once nobody is left to fight there', async () => {
      const floor = await floorWith({}, ['a.G']);
      expect(barOf(floor)).toBeNull();
      const [band] = readRunBands(floor.run.bands);
      floor.run.bands = JSON.stringify([{ ...band, roused: true }]);
      expect(barOf(floor)).toBe('away');
      rulesFieldOf(floor.piece('G'), 'hp')!.currentValue = 0;
      expect(barOf(floor)).toBeNull();
    });

    it('is open from beside the stairs with foes roused behind the party, once everybody is there', async () => {
      const floor = await floorWith({}, ['a......b....G']);
      const [band] = readRunBands(floor.run.bands);
      floor.run.bands = JSON.stringify([{ ...band, roused: true }]);
      floor.run.things = JSON.stringify([{ id: 'stairs', kind: 'stairs', x: 1, y: 0, w: 1, h: 1, done: false }]);
      expect(barOf(floor)).toBe('away');
      floor.piece('b').location = { name: 'table', x: 100, y: 0 };
      expect(barOf(floor)).toBeNull();
    });

    it('is shut while a fight is on', async () => {
      expect(barOf(await floorInFight(['a.G']))).toBe('fight');
    });

    it('is shut while somebody is asked something, and once the party has fallen', async () => {
      const floor = await floorWith({});
      vi.spyOn(TestBed.inject(AdventureDeedsService), 'isAsked').mockReturnValue(true);
      expect(barOf(floor)).toBe('asked');
      floor.run.over = 'lost';
      expect(barOf(floor)).toBe('lost');
    });

    it('lets whoever leads the adventure trade from the midst of a floor, and nobody else', async () => {
      const floor = await floorWith({ gold: 5 }, ['a.G']);
      const [band] = readRunBands(floor.run.bands);
      floor.run.bands = JSON.stringify([{ ...band, roused: true }]);
      expect(shop.mayShop(boardOf(floor))).toBe(true);
      sitAsPlayer();
      expect(shop.mayShop(boardOf(floor))).toBe(false);
      have(floor, 'a', 'buy 1 crowbar');
      expect(pouchOf(floor)).toEqual({ copper: 500, goods: {} });
    });
  });

  it('has this seat in the shop from when it goes there till it goes back, for as long as that adventure goes on', async () => {
    const { run } = await floorWith({ gold: 5 });
    expect(shop.isIn()).toBe(false);
    shop.enter();
    expect(shop.isIn()).toBe(true);
    shop.leave();
    expect(shop.isIn()).toBe(false);
    shop.enter();
    run.destroy();
    TestBed.tick();
    expect(shop.isIn()).toBe(false);
  });

  it('buys for the party out of its purse, as it says to the room', async () => {
    const floor = await floorWith({ gold: 5 });
    have(floor, 'a', 'buy 2 crowbar');
    expect(pouchOf(floor)).toEqual({ copper: 100, goods: { crowbar: 2 } });
    expect(said).toHaveLength(1);
    expect(said[0]).toContain('4gp');
    have(floor, 'a', 'buy 1 crowbar');
    expect(pouchOf(floor).goods).toEqual({ crowbar: 2 });
    expect(said).toHaveLength(1);
  });

  it('buys nothing for a seat of which none of the party is', async () => {
    const floor = await floorWith({ gold: 5 });
    PeerCursor.myCursor.role = PeerRole.Guest;
    have(floor, 'a', 'buy 1 crowbar');
    expect(pouchOf(floor)).toEqual({ copper: 500, goods: {} });
  });

  it('has a weapon bought carried by the one it is for, written on their sheet, till it is sold again', async () => {
    const floor = await floorWith({ gold: 10 });
    const before = paletteOf(floor, 'a');
    expect(before).not.toContain('短剣');
    have(floor, 'a', 'buy 2 weapon/dagger');
    expect(pouchOf(floor)).toEqual({ copper: 600, goods: {} });
    expect(packOf(floor, 'a')?.weapons).toContainEqual({ of: 'dagger', count: 2 });
    expect(paletteOf(floor, 'a')).toContain('短剣');
    expect(paletteOf(floor, 'b')).not.toContain('短剣');
    expect(deedsOf(floor).map(({ name }) => name)).toContain('Dagger');

    have(floor, 'a', 'sell 2 weapon/dagger');
    expect(pouchOf(floor).copper).toBe(800);
    expect(paletteOf(floor, 'a')).toBe(before);
  });

  it('has a weapon silvered by the older book, whose metal its attacks go by from then on', async () => {
    const floor = await floorWith({ gold: 150 }, ['ab.'], '5.1');
    const sword = deedsOf(floor).find(({ kind }) => kind === 'attack')!;
    have(floor, 'a', `silver 1 weapon/${sword.name.toLowerCase()}`);
    expect(pouchOf(floor).copper).toBe(5000);
    const attack = deedsOf(floor).find(({ name }) => name === `Silvered ${sword.name}`);
    expect(attack).toMatchObject({ metal: 'silvered' });
  });

  it('has no weapon silvered by the newer book', async () => {
    const floor = await floorWith({ gold: 150 });
    const sword = deedsOf(floor).find(({ kind }) => kind === 'attack')!;
    have(floor, 'a', `silver 1 weapon/${sword.name.toLowerCase()}`);
    expect(pouchOf(floor).copper).toBe(15000);
  });

  it('counts the ammunition of whoever buys some anew, together with what they had', async () => {
    const floor = await floorWith({ gold: 10 }, ['ab.'], '5.1');
    const had = packOf(floor, 'a');
    expect(had).toBeUndefined();
    have(floor, 'a', 'buy 1 ammo/arrow');
    const now = readFightersKept(floor.run.fighters)[floor.piece('a').sceneKey];
    expect(packOf(floor, 'a')?.ammo).toEqual(expect.objectContaining({ arrow: 20 }));
    expect(now?.quiver).toBeUndefined();
  });

  it('counts what is left of a quiver together with what is bought for it', async () => {
    const floor = await floorWith({ gold: 10 });
    const mark = floor.piece('a').sceneKey;
    floor.run.fighters = JSON.stringify({ [mark]: { quiver: { arrow: 7 } } });
    have(floor, 'a', 'buy 1 ammo/arrow');
    expect(packOf(floor, 'a')?.ammo).toEqual({ arrow: 27 });
    expect(readFightersKept(floor.run.fighters)[mark]?.quiver).toBeUndefined();
  });

  it('has somebody trade what they carry in their own shape, whatever shape they are in', async () => {
    const floor = await floorWith({}, ['a.G']);
    const board = boardOf(floor);
    const [one, foe] = board.cast;
    const { creature } = one.fighter;
    const shaped = { ...one, fighter: { ...one.fighter, creature: foe.fighter.creature, unshaped: creature } };
    expect(shop.traderOf(board, one).pack).toBeDefined();
    expect(shop.traderOf(board, shaped).pack).toEqual(shop.traderOf(board, one).pack);
  });

  it('has nobody take on more than they could drag between them', async () => {
    const floor = await floorWith({ gold: 9000 });
    const { load, most } = shop.loadOf(boardOf(floor));
    const chains = Math.floor((2 * most - load) / 10);
    have(floor, 'a', `buy ${chains + 1} chain`);
    expect(pouchOf(floor).goods).toEqual({});
    have(floor, 'a', `buy ${Math.min(99, chains)} chain`);
    expect(pouchOf(floor).goods).toEqual({ chain: Math.min(99, chains) });
  });

  it('has whoever leads the adventure hand things and money over, and nobody else', async () => {
    const floor = await floorWith({});
    have(floor, 'a', 'give 2 crowbar');
    have(floor, 'a', 'coins 250 ');
    expect(pouchOf(floor)).toEqual({ copper: 250, goods: { crowbar: 2 } });
    have(floor, 'a', 'coins -100 ');
    expect(pouchOf(floor).copper).toBe(150);
    expect(said).toHaveLength(3);
    sitAsPlayer();
    have(floor, 'a', 'give 2 crowbar');
    have(floor, 'a', 'coins 250 ');
    expect(pouchOf(floor)).toEqual({ copper: 150, goods: { crowbar: 2 } });
  });

  it('gives a new weapon in place of one eaten away by acid', async () => {
    const floor = await floorWith({ gold: 100 });
    const sword = deedsOf(floor).find(({ kind }) => kind === 'attack')!.name;
    const mark = floor.piece('a').sceneKey;
    floor.run.fighters = JSON.stringify({ [mark]: { corroded: { weapons: { [sword]: 5 } } } });
    have(floor, 'a', `buy 1 weapon/${sword.toLowerCase()}`);
    expect(readFightersKept(floor.run.fighters)[mark]?.corroded ?? {}).toEqual({});
    const named = packOf(floor, 'a')?.weapons.filter(({ of }) => of === sword.toLowerCase());
    expect(named).toEqual([{ of: sword.toLowerCase(), count: 1 }]);
  });
});
