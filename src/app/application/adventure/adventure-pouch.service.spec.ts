import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventurePartyService } from '@axe/application/adventure/adventure-party.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { PartyDoing } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { keepFighters } from '@axe/domain/adventure/run-board';
import { readRunPouch, type RunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { readFightersKept } from '@axe/domain/adventure/run-records';
import { readRunTime } from '@axe/domain/adventure/run-time';
import { createDefaultEffectPresets } from '@axe/domain/effect/builtin-effect-presets';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { coatingAsked } from '@axe/domain/rules5e/coating';
import { markForScenes } from '@axe/domain/scene/scene-cast';
import { ADVENTURE_PROVIDERS, floorInFight, guestOf, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';
import { withHouseGear } from '@axe/testing/house-gear';

withHouseGear({
  'clinging-hood': {
    name: 'Clinging Hood',
    rarity: ['rare'],
    where: 'head',
    suits: () => true,
    does: (creature) => creature,
    curse: { byWearing: true, clings: true },
  },
});

describe('AdventurePouchService', () => {
  let party: AdventurePartyService;
  let store: ObjectStore;
  let said: string[];
  const fire = vi.fn<EffectCastService['fire']>();

  beforeEach(() => {
    fire.mockReset().mockReturnValue(null);
    TestBed.configureTestingModule({
      providers: [...ADVENTURE_PROVIDERS, { provide: EffectCastService, useValue: { fire } }],
    });
    createDefaultEffectPresets();
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    store = TestBed.inject(ObjectStore);
    party = TestBed.inject(AdventurePartyService);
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

  async function carrying(items: Record<string, number>, row = 'ab.'): Promise<LittleFloor> {
    const floor = littleFloor([row]);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    floor.run.pouch = writeRunPouch({ gold: 5, items, worn: {} });
    return floor;
  }

  /** Has somebody be attuned to something, as after a short rest given to it. */
  function attune(run: DungeonRun, mark: string, what: string): void {
    run.pouch = writeRunPouch({ ...readRunPouch(run.pouch), attuned: { [mark]: [what] } });
  }

  const have = ({ run, piece }: LittleFloor, letter: string, doing: PartyDoing, what: string) =>
    party.obey(run, { doing, who: piece(letter).sceneKey, what }, PeerCursor.myCursor);
  const fieldOf = ({ piece }: LittleFloor, letter: string, field: 'hp' | 'ac') => rulesFieldOf(piece(letter), field)!;
  const paletteOf = ({ piece }: LittleFloor, letter: string) => piece(letter).chatPalette!.getPalette().join('\n');

  it('has a potion poured into one lying down by a friend beside, who gets up by it, in the time it takes', async () => {
    const floor = await carrying({ 'potion-of-healing': 2 });
    const hp = fieldOf(floor, 'a', 'hp');
    hp.currentValue = 0;
    floor.piece('a').downed = '1';
    const { now } = readRunTime(floor.run.storyTime);
    have(floor, 'a', 'drink', 'potion-of-healing');

    expect([Number(hp.currentValue), floor.piece('a').downed]).toEqual([8, '']);
    expect(readRunTime(floor.run.storyTime).now - now).toBe(6);
    const { goods: _, ...left } = readRunPouch(floor.run.pouch);
    expect(left).toEqual({ gold: 5, items: { 'potion-of-healing': 1 }, worn: {} });
    const { used, ...kept } = readFightersKept(floor.run.fighters)[floor.piece('a').sceneKey];
    expect([used, kept]).toEqual([{ 'Heroic Inspiration': 1 }, {}]);
    expect(said).toEqual(['bの回復の薬 → a、aのHPが8回復、aが目を覚ました、aの「気絶」が解けた']);
    expect(fire.mock.calls.map(([{ identifier }, targets]) => [identifier, targets.map(({ name }) => name)])).toEqual([
      ['EffectPreset_heal_2', ['a']],
    ]);
  });

  it('wastes none on one who lacks nothing, and drinks none that is not there', async () => {
    const floor = await carrying({ 'potion-of-healing': 1, 'shield-1': 1 });
    const { pouch } = floor.run;
    have(floor, 'a', 'drink', 'potion-of-healing');
    have(floor, 'a', 'drink', 'shield-1');
    fieldOf(floor, 'a', 'hp').currentValue = 1;
    have(floor, 'a', 'drink', 'potion-of-greater-healing');
    expect([floor.run.pouch, said]).toEqual([pouch, []]);
  });

  it('keeps what a potion gives until the fight after it', async () => {
    const floor = await carrying({ 'potion-of-resistance/fire': 1 });
    have(floor, 'b', 'drink', 'potion-of-resistance/fire');
    const [effect] = readFightersKept(floor.run.fighters)[floor.piece('b').sceneKey].effects!;
    expect(effect).toMatchObject({ name: 'potion-of-resistance/fire', boon: { resists: ['fire'] } });
    expect(said).toEqual(['bの耐性の薬（火）']);
    expect(
      floor
        .piece('b')
        .buffs.list()
        .map(({ name }) => name)
    ).toEqual(['耐性の薬（火）']);
  });

  it('has something worn written on the sheet of one of the books’, and taken off it again', async () => {
    const floor = await carrying({ 'weapon-1/Longsword': 1, 'flame-tongue/Longsword': 1, 'shield-1': 1 });
    const ac = fieldOf(floor, 'a', 'ac');
    ac.value = Number(ac.value) + 2;
    const before = { ac: Number(ac.value), palette: paletteOf(floor, 'a') };
    expect(before.palette).toContain('1d20+5 長剣');

    have(floor, 'a', 'putOn', 'shield-1');
    have(floor, 'a', 'putOn', 'weapon-1/Longsword');
    expect(Number(ac.value)).toBe(before.ac + 1);
    expect(paletteOf(floor, 'a')).toContain('1d20+6 長剣+1');
    expect(paletteOf(floor, 'a')).toContain('1d20+5 長剣\n');
    expect(readRunPouch(floor.run.pouch).worn).toEqual({
      [floor.piece('a').sceneKey]: ['shield-1', 'weapon-1/Longsword'],
    });

    attune(floor.run, floor.piece('a').sceneKey, 'flame-tongue/Longsword');
    have(floor, 'a', 'putOn', 'flame-tongue/Longsword');
    expect(paletteOf(floor, 'a')).toContain('1d20+5 炎の舌（長剣）');
    expect(paletteOf(floor, 'a')).toContain('1d20+6 長剣+1');
    expect(readRunPouch(floor.run.pouch).items).toEqual({});

    have(floor, 'a', 'takeOff', 'flame-tongue/Longsword');
    have(floor, 'a', 'takeOff', 'weapon-1/Longsword');
    have(floor, 'a', 'takeOff', 'shield-1');
    expect(Number(ac.value)).toBe(before.ac - 2);
    have(floor, 'a', 'putOn', 'shield');
    expect({ ac: Number(ac.value), palette: paletteOf(floor, 'a') }).toEqual(before);
    expect(said).toEqual([
      'aが盾+1を装備しました',
      'aが長剣+1を装備しました',
      'aが炎の舌（長剣）を装備しました',
      'aが炎の舌（長剣）を外しました',
      'aが長剣+1を外しました',
      'aが盾+1を外しました',
      'aが盾を装備しました',
    ]);
  });

  it('puts on nothing that is no good to somebody, and takes off nothing they do not wear', async () => {
    const floor = await carrying({ 'wand-of-the-war-mage-1': 1, 'cloak-of-protection': 1 });
    const { pouch } = floor.run;
    have(floor, 'a', 'putOn', 'wand-of-the-war-mage-1');
    have(floor, 'a', 'putOn', 'ring-of-protection');
    have(floor, 'a', 'takeOff', 'cloak-of-protection');
    expect([floor.run.pouch, said]).toEqual([pouch, []]);
  });

  it('has one of somebody’s own go by what they wear and leaves their sheet as it is', async () => {
    const floor = await carrying({ 'cloak-of-protection': 1 });
    const own = guestOf('客');
    own.location = { name: 'table', x: 100, y: 0 };
    own.rulesKey = writeRulesKey({ edition: '5.2.1', own: true });
    const [mark] = markForScenes([own], [own]);
    const { run } = floor;
    run.heroes = JSON.stringify([mark]);
    const sheet = own.detailDataElement!.toXml();
    const acOf = () => TestBed.inject(AdventureBoardService).read(run)!.cast[0].fighter.creature.ac;
    const bare = acOf();
    party.obey(run, { doing: 'putOn', who: mark, what: 'cloak-of-protection' }, PeerCursor.myCursor);

    expect(readRunPouch(run.pouch).worn).toEqual({ [mark]: ['cloak-of-protection'] });
    expect(acOf()).toBe(bare);
    attune(run, mark, 'cloak-of-protection');
    expect(acOf()).toBe(bare + 1);
    expect(own.detailDataElement!.toXml()).toBe(sheet);
  });

  describe('with something nobody knows what it is', () => {
    const lists = ({ run, piece }: LittleFloor, letter: string): Partial<RunPouch> => {
      const { items, worn, focus } = readRunPouch(run.pouch);
      const mark = piece(letter).sceneKey;
      return { items, worn: { [letter]: worn[mark] ?? [] }, ...(focus ? { focus: { [letter]: focus[mark] } } : {}) };
    };

    it('has every potion there is told by a sip of each, and nothing that is not drunk', async () => {
      const floor = await carrying({
        '?potion-of-healing': 2,
        'potion-of-healing': 1,
        '?potion-of-resistance/fire': 1,
        '?necklace-of-fireballs': 1,
        '?ring-of-protection': 1,
      });
      have(floor, 'b', 'taste', '');
      expect(readRunPouch(floor.run.pouch).items).toEqual({
        'potion-of-healing': 3,
        'potion-of-resistance/fire': 1,
        '?necklace-of-fireballs': 1,
        '?ring-of-protection': 1,
      });
      expect(said).toEqual(['bが味を見て、薬の正体が分かりました：回復の薬、耐性の薬（火）']);
      have(floor, 'b', 'taste', '');
      expect(said).toHaveLength(1);
    });

    it('has a potion drunk all the same, and known by what it did', async () => {
      const floor = await carrying({ '?potion-of-healing': 2 });
      fieldOf(floor, 'a', 'hp').currentValue = 1;
      have(floor, 'a', 'drink', '?potion-of-healing');
      expect(Number(fieldOf(floor, 'a', 'hp').currentValue)).toBe(9);
      expect(readRunPouch(floor.run.pouch).items).toEqual({ 'potion-of-healing': 1 });
    });

    it('finds out what it is by having it on, where that needs nobody attuned to it', async () => {
      const floor = await carrying({ '?boots-of-elvenkind': 2 });
      have(floor, 'a', 'putOn', '?boots-of-elvenkind');
      expect(lists(floor, 'a')).toEqual({ items: { 'boots-of-elvenkind': 1 }, worn: { a: ['boots-of-elvenkind'] } });
      expect(said).toEqual(['aが見分けていない魔法の靴を身に着けてみて、エルフの靴だと分かりました']);
    });

    it('finds out nothing by that of what somebody has to be attuned to, and means to learn it as they rest', async () => {
      const floor = await carrying({ '?cloak-of-protection': 1 });
      const ac = Number(fieldOf(floor, 'a', 'ac').value);
      have(floor, 'a', 'putOn', '?cloak-of-protection');
      expect(lists(floor, 'a')).toEqual({
        items: {},
        worn: { a: ['?cloak-of-protection'] },
        focus: { a: { id: '?cloak-of-protection', to: 'learn' } },
      });
      expect(Number(fieldOf(floor, 'a', 'ac').value)).toBe(ac);
      expect(said).toEqual([
        'aが見分けていない魔法の外套を身に着けてみましたが、何も起こりません。短い休憩1回をこの品だけに使うと、何の品かが分かります',
      ]);
    });

    it('has it go back in the pouch where it is no good to whoever tries it on', async () => {
      const floor = await carrying({ '?wand-of-the-war-mage-1': 1 });
      const { pouch } = floor.run;
      have(floor, 'a', 'putOn', '?wand-of-the-war-mage-1');
      expect([floor.run.pouch, said]).toEqual([
        pouch,
        ['aが見分けていない魔法の道具を試してみましたが、自分には使えません'],
      ]);
    });

    it('has the curse on it take hold as it is on, and keep it there', async () => {
      const floor = await carrying({ '?clinging-hood': 1 });
      have(floor, 'a', 'putOn', '?clinging-hood');
      expect(readRunPouch(floor.run.pouch)).toMatchObject({
        worn: { [floor.piece('a').sceneKey]: ['clinging-hood'] },
        cursed: { [floor.piece('a').sceneKey]: ['clinging-hood'] },
      });
      const { pouch } = floor.run;
      have(floor, 'a', 'takeOff', 'clinging-hood');
      expect(floor.run.pouch).toBe(pouch);
      expect(said[1]).toBe('aは呪いのせいでClinging Hoodを外せません');
    });
  });

  it('means to be attuned to what somebody puts on that asks for it, unless they mean to rest for something', async () => {
    const floor = await carrying({ 'cloak-of-protection': 1, 'ring-of-protection': 1 });
    const mark = floor.piece('a').sceneKey;
    have(floor, 'a', 'putOn', 'cloak-of-protection');
    have(floor, 'a', 'putOn', 'ring-of-protection');
    expect(readRunPouch(floor.run.pouch).focus).toEqual({ [mark]: { id: 'cloak-of-protection', to: 'attune' } });
    expect(said[0]).toBe(
      'aが守りの外套を装備しました。短い休憩1回をこの品だけに使って同調するまで、魔法の力は働きません'
    );
  });

  it('has how much is left in something go with it from hand to hand', async () => {
    const floor = await carrying({});
    const [a, b] = ['a', 'b'].map((letter) => floor.piece(letter).sceneKey);
    const RAM = 'ring-of-the-ram';
    floor.run.pouch = writeRunPouch({ gold: 0, items: {}, worn: { [a]: [RAM] } });
    floor.run.fighters = JSON.stringify({ [a]: { used: { [RAM]: 2 } } });
    have(floor, 'a', 'takeOff', RAM);
    expect(readRunPouch(floor.run.pouch).kept).toEqual({ [RAM]: [{ [RAM]: { used: 2 } }] });
    expect(readFightersKept(floor.run.fighters)[a]?.used?.[RAM]).toBeUndefined();
    have(floor, 'b', 'putOn', RAM);
    expect(readRunPouch(floor.run.pouch).kept).toBeUndefined();
    expect(readFightersKept(floor.run.fighters)[b].used).toMatchObject({ [RAM]: 2 });
  });

  describe('the armour among the goods', () => {
    const goodsOf = ({ run }: LittleFloor) => readRunPouch(run.pouch).goods;
    const keyOf = ({ piece }: LittleFloor, letter: string): string => piece(letter).rulesKey;

    /** The time somebody takes for something done with the goods of the party. */
    function took(floor: LittleFloor, letter: string, doing: PartyDoing, what: string): number {
      const { now } = readRunTime(floor.run.storyTime);
      have(floor, letter, doing, what);
      return readRunTime(floor.run.storyTime).now - now;
    }

    async function withGoods(goods: Record<string, number>, items: Record<string, number> = {}): Promise<LittleFloor> {
      const floor = await carrying(items, 'abd.');
      floor.run.pouch = writeRunPouch({ ...readRunPouch(floor.run.pouch), goods });
      return floor;
    }

    it('is worn by whoever puts it on once the time it takes has gone by, what they wore back among the goods', async () => {
      const floor = await withGoods({ 'studded-leather': 1, rope: 1 });
      const ac = Number(fieldOf(floor, 'a', 'ac').value);
      expect(took(floor, 'a', 'putOn', 'studded-leather')).toBe(300 + 60);
      expect(goodsOf(floor)).toEqual({ rope: 1, 'chain-mail': 1 });
      expect(keyOf(floor, 'a')).toContain('studded-leather');
      expect(Number(fieldOf(floor, 'a', 'ac').value)).not.toBe(ac);
      expect(said).toEqual([expect.stringMatching(/^aが.*を装備しました$/)]);
      expect(took(floor, 'a', 'putOn', 'chain-mail')).toBe(60 + 600);
      expect([Number(fieldOf(floor, 'a', 'ac').value), goodsOf(floor)]).toEqual([
        ac,
        { rope: 1, 'studded-leather': 1 },
      ]);
    });

    it('is taken off, a shield in no more than a moment, and may be put on again', async () => {
      const floor = await withGoods({});
      const ac = Number(fieldOf(floor, 'a', 'ac').value);
      expect([took(floor, 'a', 'takeOff', 'shield'), Number(fieldOf(floor, 'a', 'ac').value)]).toEqual([6, ac - 2]);
      expect(took(floor, 'a', 'takeOff', 'chain-mail')).toBe(300);
      expect(goodsOf(floor)).toEqual({ shield: 1, 'chain-mail': 1 });
      expect(took(floor, 'a', 'takeOff', 'chain-mail')).toBe(0);
      expect([took(floor, 'a', 'putOn', 'shield'), goodsOf(floor)]).toEqual([6, { 'chain-mail': 1 }]);
    });

    it('may be put on by one who has not been trained in it, who is told as much', async () => {
      const floor = await withGoods({ plate: 1 });
      floor.piece('d').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'wizard', level: 1 });
      expect(took(floor, 'd', 'putOn', 'plate')).toBe(600);
      expect(said).toEqual([expect.stringContaining('慣れていない防具')]);
      expect(took(floor, 'b', 'putOn', 'plate')).toBe(0);
    });

    it('has the magic in what is taken off go back in the pouch, unless its curse keeps it on', async () => {
      const floor = await withGoods({ leather: 1 }, { 'armour-1': 1 });
      have(floor, 'a', 'putOn', 'armour-1');
      const { sceneKey } = floor.piece('a');
      expect(readRunPouch(floor.run.pouch).worn).toEqual({ [sceneKey]: ['armour-1'] });
      have(floor, 'a', 'putOn', 'leather');
      expect(readRunPouch(floor.run.pouch)).toMatchObject({
        items: { 'armour-1': 1 },
        worn: {},
        goods: { 'chain-mail': 1 },
      });
    });

    it('gives place to a magic suit of a kind of its own, and is itself what one changes back into', async () => {
      const suit = 'armour-1/plate';
      const floor = await withGoods({ leather: 1 }, { [suit]: 1 });
      const { sceneKey } = floor.piece('a');
      const ac = Number(fieldOf(floor, 'a', 'ac').value);
      expect(took(floor, 'a', 'putOn', suit)).toBe(300 + 600);
      expect(readRunPouch(floor.run.pouch)).toMatchObject({
        worn: { [sceneKey]: [suit] },
        goods: { leather: 1, 'chain-mail': 1 },
      });
      expect(Number(fieldOf(floor, 'a', 'ac').value)).toBe(ac + 3);
      expect(took(floor, 'a', 'takeOff', 'plate')).toBe(0);
      expect(took(floor, 'a', 'putOn', 'chain-mail')).toBe(300 + 600);
      expect(readRunPouch(floor.run.pouch)).toMatchObject({ items: { [suit]: 1 }, worn: {}, goods: { leather: 1 } });
      expect([Number(fieldOf(floor, 'a', 'ac').value), keyOf(floor, 'a').includes('plate')]).toEqual([ac, false]);
    });
  });

  it('ends what something did for whoever wore it as they take it off, or put another on in its place', async () => {
    const ring = 'ring-of-invisibility';
    const cloak = 'cloak-of-invisibility';
    const floor = await carrying({ 'cloak-of-protection': 1 });
    const { sceneKey } = floor.piece('a');
    floor.run.pouch = writeRunPouch({
      gold: 0,
      items: { 'cloak-of-protection': 1 },
      worn: { [sceneKey]: [ring, cloak] },
    });
    const [fighter] = TestBed.inject(AdventureBoardService)
      .read(floor.run)!
      .cast.flatMap((one) => (one.mark === sceneKey ? [one.fighter] : []));
    fighter.effects = [ring, cloak].map((name) => ({ name, from: sceneKey, boon: { conditions: ['invisible'] } }));
    keepFighters(floor.run, [fighter]);
    const left = (): string[] =>
      (readFightersKept(floor.run.fighters)[sceneKey]?.effects ?? []).map(({ name }) => name);
    have(floor, 'a', 'takeOff', ring);
    expect(left()).toEqual([cloak]);
    have(floor, 'a', 'putOn', 'cloak-of-protection');
    expect(left()).toEqual([]);
  });

  it('changes nothing while a fight is on', async () => {
    const floor = await floorInFight(['ab.G']);
    floor.run.pouch = writeRunPouch({ gold: 0, items: { 'shield-1': 1, 'potion-of-healing': 1 }, worn: {} });
    const { pouch } = floor.run;
    said.length = 0;
    fieldOf(floor, 'b', 'hp').currentValue = 1;
    have(floor, 'b', 'drink', 'potion-of-healing');
    have(floor, 'b', 'putOn', 'shield-1');
    expect([floor.run.pouch, said]).toEqual([pouch, []]);
  });

  it('has an oil put on a weapon, which is one of magic from then on by the newer rules, and at once in hand', async () => {
    const floor = await carrying({ 'oil-of-sharpness': 1 });
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'fighter', level: 1 });
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    have(floor, 'a', 'coat', coatingAsked('oil-of-sharpness', 'Longsword'));
    const { items, worn } = readRunPouch(floor.run.pouch);
    expect(items['oil-of-sharpness'] ?? 0).toBe(0);
    expect(Object.values(worn).flat()).toEqual(['weapon-3/Longsword']);
    expect(said).toEqual(['aが長剣に鋭さの油を塗りました']);
  });

  it('has an oil go on some of the ammunition of one who shoots, and on nothing of one who has none', async () => {
    const floor = await carrying({ 'oil-of-sharpness': 1 });
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'ranger', level: 1 });
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    have(floor, 'a', 'coat', coatingAsked('oil-of-sharpness', 'bolt'));
    expect(said).toEqual([]);
    have(floor, 'a', 'coat', coatingAsked('oil-of-sharpness', 'arrow'));
    expect(readRunPouch(floor.run.pouch).items).toEqual({ 'ammunition-3/arrow': 20 });
    expect(said).toEqual(['aが矢×20に鋭さの油を塗りました']);
  });
});
