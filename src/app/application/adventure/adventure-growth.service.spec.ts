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
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { readRunPouch, wornBy } from '@axe/domain/adventure/run-pouch';
import { kitGained } from '@axe/domain/adventure/starting-kit';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { createDefaultEffectPresets } from '@axe/domain/effect/builtin-effect-presets';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import { withGear } from '@axe/domain/rules5e/magic-items';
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
    const sword = () => grown.chatPalette!.getPalette().filter((line) => /^1d20\+\d+ 長剣$/.test(line));
    const palette = grown.chatPalette!;
    palette.setPalette(palette.getPalette().join('\n').replace('1d20+5 長剣', '1d20+6 長剣'));
    expect(sword()).toEqual(['1d20+6 長剣']);
    floor.run.pouch = JSON.stringify({ gold: 0, items: {}, worn: { [grown.sceneKey]: ['weapon-1/Longsword'] } });
    expect(await rewarded(floor, ['G'])).toContain('a：最大HP 12→20');
    expect(sword()).toEqual(['1d20+6 長剣']);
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
