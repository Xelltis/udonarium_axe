import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureGrowthService } from '@axe/application/adventure/adventure-growth.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { PieceWordEvent } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { readRulesKey, writeRulesKey } from '@axe/domain/adventure/rules-key';
import { readRunPouch, wornBy } from '@axe/domain/adventure/run-pouch';
import { readFightersKept, readRunBands } from '@axe/domain/adventure/run-records';
import { kitGained } from '@axe/domain/adventure/starting-kit';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { createDefaultEffectPresets } from '@axe/domain/effect/builtin-effect-presets';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { ArmourName } from '@axe/domain/rules5e/rules-data';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';
import { rulesShelf } from '@axe/testing/rules5e-fights';

describe('AdventureGrowthService', () => {
  let store: ObjectStore;
  let words: Record<string, string>;
  const fire = vi.fn<EffectCastService['fire']>();

  beforeEach(() => {
    words = {};
    fire.mockReset().mockReturnValue(null);
    TestBed.configureTestingModule({
      providers: [...ADVENTURE_PROVIDERS, { provide: EffectCastService, useValue: { fire } }],
    });
    PeerCursor.createMyCursor();
    createDefaultEffectPresets();
    store = TestBed.inject(ObjectStore);
    vi.spyOn(Network.instance, 'send').mockImplementation((sent) => {
      const { eventName, data } = sent as { eventName: string; data: PieceWordEvent };
      if (eventName !== 'PIECE_WORD') return;
      const { identifier, word } = data;
      words[(store.get(identifier) as GameCharacter).name] = tell(word);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  const tell = (text: string) => decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN));

  async function rewarded({ run }: LittleFloor, bands: string[]): Promise<string[]> {
    const boards = TestBed.inject(AdventureBoardService);
    await boards.prepare(run);
    return TestBed.inject(AdventureGrowthService).reward(boards.read(run)!, bands).map(tell);
  }

  const hpOf = (piece: GameCharacter) => {
    const hp = rulesFieldOf(piece, 'hp')!;
    return [Number(hp.currentValue), Number(hp.value)];
  };

  it('shares out what was beaten among all of the party, the fallen and the buried foes counted in', async () => {
    const floor = littleFloor(['ab.G.H'], 'hobgoblin-warrior');
    rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 0;
    floor.piece('G').setLocation('graveyard');
    expect(await rewarded(floor, ['G'])).toEqual(['経験点：1人50点（合計50点）', 'レベル2まであと250点']);
    expect(floor.run.xp).toBe(50);
    expect(words).toEqual({ a: '経験点+50', b: '経験点+50' });
    expect(fire).not.toHaveBeenCalled();
  });

  it('makes one that fell in its lair worth more than one that fell away from it', async () => {
    const floor = littleFloor(['ab.G.H'], 'vampire');
    const marks = ['G', 'H'].map((letter) => floor.piece(letter).sceneKey);
    const { x, y } = floor.piece('G').location;
    const at = (y / 50) * 6 + x / 50;
    floor.run.fighters = JSON.stringify(Object.fromEntries(marks.map((mark) => [mark, { lair: [[at, 1]] }])));
    for (const letter of ['G', 'H']) floor.piece(letter).setLocation('graveyard');
    expect((await rewarded(floor, ['G']))[0]).toBe('経験点：1人5750点（合計5750点）');
    expect((await rewarded(floor, ['H']))[0]).toBe('経験点：1人5000点（合計10750点）');
  });

  it('has those below the level come to grow, whoever is past it already waiting for the rest', async () => {
    const floor = littleFloor(['abc.G'], 'ogre');
    const [grown, down, ahead] = ['a', 'b', 'c'].map(floor.piece);
    ahead.rulesKey = writeRulesKey({ edition: '5.2.1', role: 'fighter', level: 3 });
    rulesFieldOf(grown, 'hp')!.currentValue = 5;
    rulesFieldOf(down, 'hp')!.currentValue = 0;
    floor.run.xp = 250;

    expect(await rewarded(floor, ['G'])).toEqual([
      '経験点：1人150点（合計400点）',
      'レベル2になりました',
      'a：最大HP 12→20',
      'b：最大HP 12→20',
      'レベル3まであと500点',
    ]);
    expect([grown, down, ahead].map(({ rulesKey }) => rulesKey)).toEqual([
      '5.2.1/@fighter/2',
      '5.2.1/@fighter/2',
      '5.2.1/@fighter/3',
    ]);
    expect([grown, down, ahead].map(hpOf)).toEqual([
      [13, 20],
      [0, 20],
      [12, 12],
    ]);
    expect(words).toEqual({ a: 'レベル2！', b: 'レベル2！', c: '経験点+150' });
    expect(fire.mock.calls.map(([preset, targets]) => [preset.identifier, targets.map(({ name }) => name)])).toEqual([
      ['EffectPreset_aura_2', ['a', 'b']],
    ]);
  });

  it('goes by what they wear as they grow, for the sheet to go on having it', async () => {
    const floor = littleFloor(['a.G'], 'ogre');
    const grown = floor.piece('a');
    const swords = () => grown.chatPalette!.getPalette().filter((line) => /^1d20\+\d+ 長剣/.test(line));
    const palette = grown.chatPalette!;
    palette.setPalette(palette.getPalette().join('\n').replace('1d20+5 長剣', '1d20+5 長剣\n1d20+6 長剣+1'));
    expect(swords()).toEqual(['1d20+5 長剣', '1d20+6 長剣+1']);
    floor.run.pouch = JSON.stringify({ gold: 0, items: {}, worn: { [grown.sceneKey]: ['weapon-1/Longsword'] } });
    expect(await rewarded(floor, ['G'])).toContain('a：最大HP 12→20');
    expect(swords()).toEqual(['1d20+6 長剣+1', '1d20+5 長剣']);
  });

  it('gives one who comes to a level that brings something magic that thing, on them or in the pouch', async () => {
    const floor = littleFloor(['a.G'], 'ogre');
    const grown = floor.piece('a');
    grown.rulesKey = writeRulesKey({ edition: '5.2.1', role: 'fighter', level: 4, seed: 'a' });
    floor.run.xp = 6400;

    const lines = await rewarded(floor, ['G']);

    const pouch = readRunPouch(floor.run.pouch);
    const gained = [...wornBy(pouch, grown.sceneKey), ...Object.keys(pouch.items)];
    expect(gained).toHaveLength(1);
    expect(lines.filter((line) => line.startsWith('aは') && line.endsWith('を手に入れた'))).toHaveLength(1);
    expect(pouch.gold).toBeGreaterThanOrEqual(525);
    const boards = TestBed.inject(AdventureBoardService);
    expect(Number(rulesFieldOf(grown, 'ac')!.value)).toBe(
      boards.read(floor.run)!.cast.find(({ piece }) => piece === grown)!.fighter.creature.ac
    );
  });

  it('leaves what comes with a level to be chosen, from the one it grew from on, for one whose choices are written', async () => {
    const floor = littleFloor(['ab.G'], 'ogre');
    const [grown, plain] = ['a', 'b'].map(floor.piece);
    const key = { edition: '5.2.1', role: 'fighter', level: 4 } as const;
    grown.rulesKey = writeRulesKey({ ...key, seed: 'a', picks: { hp: 'rolled' } });
    plain.rulesKey = writeRulesKey(key);
    floor.run.xp = 6400;
    const lines = await rewarded(floor, ['G']);
    expect(lines).toContain('新しく選べるものがあります（「成長で選ぶ」から選べます）');
    const kept = () => readFightersKept(floor.run.fighters);
    expect([kept()[grown.sceneKey].grownFrom, kept()[plain.sceneKey]?.grownFrom]).toEqual([4, undefined]);
    expect(readRulesKey(grown.rulesKey)).toEqual({ ...key, level: 5, seed: 'a', picks: { hp: 'rolled' } });

    floor.run.xp = 13_900;
    floor.run.bands = JSON.stringify(readRunBands(floor.run.bands).map((band) => ({ ...band, beaten: false })));
    await rewarded(floor, ['G']);
    expect(kept()[grown.sceneKey].grownFrom).toBe(4);
  });

  describe('past the highest level', () => {
    const HIGHEST = { edition: '5.2.1', role: 'fighter', level: 20, seed: 'a' } as const;
    async function past(xp: number, over: { options?: object; edition?: '5.1' } = {}) {
      const floor = littleFloor(['a.G'], 'ogre');
      const { options = { featsBeyond: true }, edition = '5.2.1' } = over;
      floor.run.edition = edition;
      floor.run.options = JSON.stringify(options);
      floor.piece('a').rulesKey = writeRulesKey({ ...HIGHEST, edition });
      floor.run.xp = xp;
      return { floor, lines: await rewarded(floor, ['G']) };
    }
    const picksOf = (floor: LittleFloor) =>
      (readRulesKey(floor.piece('a').rulesKey) as { picks?: Record<string, string> }).picks;

    it('has a feat come for every thirty thousand more, where the room has that', async () => {
      const { floor, lines } = await past(384_900);
      expect(picksOf(floor)).toEqual({ 'feats-beyond': '1' });
      expect(lines).toContain('いちばん上のレベルで積んだ経験から、特技を得ました');
      expect(lines).toContain('次の特技まであと29650点');
      expect(readFightersKept(floor.run.fighters)[floor.piece('a').sceneKey].grownFrom).toBe(20);
    });

    it('has none come short of that, by the older rules, nor where the room does without', async () => {
      const short = await past(355_000);
      expect([picksOf(short.floor), short.lines.at(-1)]).toEqual([undefined, '次の特技まであと29550点']);
      for (const over of [{ options: {} }, { edition: '5.1' as const }]) {
        const { floor, lines } = await past(384_900, over);
        expect([picksOf(floor), lines.filter((line) => line.includes('特技'))]).toEqual([undefined, []]);
      }
    });
  });

  it('writes on the sheet of one who grows what the thing they gain and put on makes of them', async () => {
    const { spells } = rulesShelf('5.2.1');
    const armoured = Array.from({ length: 200 }, (_, at) => `s${at}`).flatMap((seed) => {
      const to = adventurerOf('fighter', 5, '5.2.1', { spells, seed });
      const { worn } = kitGained({ creature: to, seed, worn: [] }, [4, 5], '5.2.1', spells);
      return withGear(to, worn).ac > to.ac ? [{ seed, ac: withGear(to, worn).ac }] : [];
    });
    expect(armoured.length).toBeGreaterThan(0);
    const [{ seed, ac }] = armoured;
    const floor = littleFloor(['a.G'], 'ogre');
    const grown = floor.piece('a');
    grown.rulesKey = writeRulesKey({ edition: '5.2.1', role: 'fighter', level: 4, seed });
    floor.run.xp = 6400;

    await rewarded(floor, ['G']);

    expect(Number(rulesFieldOf(grown, 'ac')!.value)).toBe(ac);
  });

  it('has one whose own arms are written down in the armour of their new level, unless they changed that', async () => {
    const wears = async (armour: ArmourName): Promise<string | undefined> => {
      const floor = littleFloor(['a..G'], 'ogre');
      const pack = { weapons: [{ of: 'dagger', count: 1 }], armour } as const;
      floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'rogue', level: 2, pack });
      floor.run.xp = 899;
      await rewarded(floor, ['G']);
      const key = readRulesKey(floor.piece('a').rulesKey);
      return key && 'role' in key ? key.pack?.armour : undefined;
    };
    expect([await wears('leather'), await wears('hide')]).toEqual(['studded-leather', 'hide']);
  });

  it('has one who grows go as fast as they do from then on', async () => {
    const floor = littleFloor(['a.G'], 'ogre');
    const monk = floor.piece('a');
    monk.rulesKey = writeRulesKey({ edition: '5.2.1', role: 'monk', level: 1, seed: 'swift' });
    const speed = () => Number(rulesFieldOf(monk, 'speed')!.value);
    const slow = speed();
    floor.run.xp = 200;

    await rewarded(floor, ['G']);

    expect(readRulesKey(monk.rulesKey)).toMatchObject({ level: 2 });
    expect(speed()).toBe(slow + 2);
  });

  it('has what is found with only some of its charges have those as it is gained', async () => {
    const { spells } = rulesShelf('5.2.1');
    const kits = Array.from({ length: 200 }, (_, at) => `s${at}`).map((seed) => {
      const creature = adventurerOf('fighter', 17, '5.2.1', { spells, seed });
      return { seed, kit: kitGained({ creature, seed, worn: [] }, [16, 17], '5.2.1', spells) };
    });
    const { seed, kit } = kits.find((one) => one.kit.stands)!;
    const floor = littleFloor(['a.G'], 'ogre');
    const grown = floor.piece('a');
    grown.rulesKey = writeRulesKey({ edition: '5.2.1', role: 'fighter', level: 16, seed });
    floor.run.xp = 224_900;
    await rewarded(floor, ['G']);
    const [[id, state]] = Object.entries(kit.stands!);
    expect(wornBy(readRunPouch(floor.run.pouch), grown.sceneKey)).toContain(id);
    expect(state[id].used).toBeGreaterThan(0);
    expect(readFightersKept(floor.run.fighters)[grown.sceneKey].used?.[id]).toBe(state[id].used);
  });

  it('gives nothing magic to one made before adventurers drew their choices, who has no seed', async () => {
    const floor = littleFloor(['a.G'], 'ogre');
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'fighter', level: 4 });
    floor.run.xp = 6400;
    const lines = await rewarded(floor, ['G']);
    expect(lines.some((line) => line.endsWith('を手に入れた'))).toBe(false);
    expect(floor.run.pouch).toBe('');
  });

  it('says nothing more of a next level to a party that grows no further', async () => {
    const floor = littleFloor(['a.G'], 'ogre');
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'fighter', level: 20 });
    floor.run.xp = 355000;
    expect(await rewarded(floor, ['G'])).toEqual(['経験点：1人450点（合計355450点）']);
  });

  it('says nothing of a next level where nobody is to grow, and grows nobody of somebody’s own', async () => {
    const floor = littleFloor(['ab.G'], 'ogre');
    const [own, ready] = ['a', 'b'].map(floor.piece);
    own.rulesKey = writeRulesKey({ edition: '5.2.1', own: true });
    floor.run.xp = 250;
    expect((await rewarded(floor, ['G'])).slice(1)).toEqual([
      'レベル2になりました',
      'b：最大HP 12→20',
      'レベル3まであと425点',
    ]);
    ready.rulesKey = own.rulesKey;
    expect(await rewarded(floor, ['G'])).toEqual(['経験点：1人225点（合計700点）']);
  });

  it('gives nothing for nobody beaten', async () => {
    const floor = littleFloor(['a.G']);
    expect(await rewarded(floor, ['gone'])).toEqual([]);
    expect([floor.run.xp, words]).toEqual([0, {}]);
  });
});
