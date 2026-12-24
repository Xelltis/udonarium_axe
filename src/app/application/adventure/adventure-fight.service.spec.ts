import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureFightService, HARM_SEEN_MS } from '@axe/application/adventure/adventure-fight.service';
import { AdventureRollsService } from '@axe/application/adventure/adventure-rolls.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { LAST_FLOOR, zoneOfFloor } from '@axe/domain/adventure/adventure-zone';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import {
  changeRunOptions,
  readFightersKept,
  readRunBands,
  readRunFight,
  readRunStanding,
} from '@axe/domain/adventure/run-records';
import { readRunTally } from '@axe/domain/adventure/run-tally';
import { HOUR_S, readRunTime, ROUND_S, RUN_DAWN_S } from '@axe/domain/adventure/run-time';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { EffectOn } from '@axe/domain/rules5e/battle';
import { feverOn } from '@axe/domain/rules5e/sicknesses';
import {
  ADVENTURE_PROVIDERS,
  type LittleFloor,
  littleFloor,
  spendAllInspiration,
  spendInspiration,
} from '@axe/testing/adventure-room';
import { rolls } from '@axe/testing/rules5e-fights';

describe('AdventureFightService', () => {
  let fights: AdventureFightService;
  let store: ObjectStore;
  let said: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    store = TestBed.inject(ObjectStore);
    fights = TestBed.inject(AdventureFightService);
    fights.draw = () => 0.5;
    said = [];
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
      return null;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function laid(...rows: string[]): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    return floor;
  }

  async function xpOf({ run }: LittleFloor, winner: 'party' | 'foes'): Promise<string> {
    fights.begin(run, ['G']);
    fights.finish(run, winner);
    return said.at(-1)!;
  }

  const rousedOn = ({ run }: LittleFloor) => readRunBands(run.bands).flatMap(({ id, roused }) => (roused ? [id] : []));

  it('brings in those who hear the party, and not those who only hear the foes they fight', async () => {
    const floor = await laid('H.a......GI');
    fights.begin(floor.run, ['G']);
    expect(rousedOn(floor)).toContain('H');
    expect(rousedOn(floor)).not.toContain('I');
  });

  it('brings in one with a head awake at all times though its band is asleep, and nobody else that sleeps', async () => {
    const hears = async (monster: string): Promise<boolean> => {
      const floor = littleFloor(['H.a......G']);
      floor.run.edition = '5.1';
      floor.piece('a').rulesKey = writeRulesKey({ edition: '5.1', role: 'fighter', level: 1 });
      floor.piece('G').rulesKey = writeRulesKey({ edition: '5.1', monster: 'ogre' });
      floor.piece('H').rulesKey = writeRulesKey({ edition: '5.1', monster });
      floor.run.bands = floor.run.bands.replaceAll('"guard"', '"asleep"');
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      fights.begin(floor.run, ['G']);
      return rousedOn(floor).includes('H');
    };
    expect([await hears('ettin'), await hears('ogre')]).toEqual([true, false]);
  });

  it('wakes those who hear something loud, and has those who are not far from it come', async () => {
    const floor = await laid(`a.....G${'.'.repeat(20)}H${'.'.repeat(60)}I`);
    const moods = () => readRunBands(floor.run.bands).map(({ mood }) => mood);
    floor.run.bands = floor.run.bands.replaceAll('"guard"', '"asleep"');
    fights.hear(floor.run, []);
    expect([moods(), floor.run.fight]).toEqual([['asleep', 'asleep', 'asleep'], '']);
    fights.hear(floor.run, [{ at: 41, feet: 100 }]);
    expect([moods(), floor.run.fight]).toEqual([['asleep', 'guard', 'asleep'], '']);
    fights.hear(floor.run, [{ at: 0, feet: 300 }]);
    expect(moods()).toEqual(['guard', 'guard', 'asleep']);
    expect(rousedOn(floor)).toEqual(['G']);
    expect(floor.run.fight).not.toBe('');
  });

  it('strains whoever has the fever as a fight comes to them by the older rules, and not by the newer', async () => {
    const laughs = async (edition: '5.1' | '5.2.1'): Promise<boolean> => {
      const floor = await laid('a....G');
      floor.run.edition = edition;
      const [foe, as] = [floor.piece('G'), edition === '5.1' ? 'goblin' : 'goblin-warrior'];
      foe.rulesKey = foe.rulesKey.replace('goblin-warrior', as).replace('5.2.1', edition);
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      const { sceneKey } = floor.piece('a');
      floor.run.fighters = JSON.stringify({ [sceneKey]: { effects: feverOn(sceneKey, edition) } });
      spendInspiration(floor);
      fights.draw = () => 0.1;
      fights.begin(floor.run, ['G']);
      const { effects = [] } = readFightersKept(floor.run.fighters)[sceneKey] ?? {};
      floor.run.destroy();
      return effects.some(({ condition }) => condition === 'incapacitated');
    };
    expect([await laughs('5.1'), await laughs('5.2.1')]).toEqual([true, false]);
  });

  it('has the foes roll for the worse in an ambush, and loses them their first turn by the earlier rules', async () => {
    const floor = littleFloor(['a.........G'], 'skeleton');
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    fights.draw = rolls([1, 20], [20, 20], [1, 20]);
    fights.begin(floor.run, ['G'], { ambush: true });
    expect(readRunFight(floor.run.fight)!.ambush).toBe(true);
    expect(said[0]).toMatch(/^敵の不意を打ちました\n敵はイニシアチブを不利で振ります\n/);
    expect(said[0]).toMatch(/G \d+（20\/1\+\d）/);

    floor.run.fight = '';
    floor.run.edition = '5.1';
    spendAllInspiration(floor.run);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    fights.begin(floor.run, ['G'], { ambush: true });
    expect(said[1]).toContain('\n敵は最初の手番に動けません\n');
    expect(readFightersKept(floor.run.fighters)[floor.piece('G').sceneKey].effects).toHaveLength(1);
  });

  it('takes by surprise whoever of the party notices none of those who come at them, the hidden and the still', async () => {
    const floor = littleFloor(['a.b......G'], 'gelatinous-cube');
    const begin = async (edition: '5.1' | '5.2.1', over: object = {}): Promise<string> => {
      floor.run.fight = floor.run.fighters = '';
      floor.run.edition = edition;
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      const keen = { noticedBy: [floor.piece('b').sceneKey] };
      floor.run.fighters = JSON.stringify({ [floor.piece('G').sceneKey]: { ...keen, ...over } });
      spendAllInspiration(floor.run);
      fights.begin(floor.run, ['G']);
      return said.at(-1)!;
    };
    expect(await begin('5.1')).toMatch(/^戦闘開始\naは不意を打たれ、最初の手番に動けません\n/);
    expect(readFightersKept(floor.run.fighters)[floor.piece('a').sceneKey].reacted).toBe(true);
    expect(await begin('5.2.1')).toMatch(/^戦闘開始\naは不意を打たれ、イニシアチブを不利で振ります\n/);
    expect(await begin('5.1', { stirred: true })).not.toContain('不意');
    expect(await begin('5.2.1', { noticedBy: ['a', 'b'].map((one) => floor.piece(one).sceneKey) })).not.toContain(
      '不意'
    );
    floor.run.options = changeRunOptions('', { surprise: false });
    expect(await begin('5.1')).not.toContain('不意');
  });

  it('has foes that spring out hide there as well as they can first, and be in plain sight after', async () => {
    const floor = await laid('a........G');
    const begin = (sprung: boolean, face: number): string => {
      floor.run.fight = floor.run.fighters = '';
      spendAllInspiration(floor.run);
      fights.draw = rolls([face, 20]);
      fights.begin(floor.run, ['G'], { sprung });
      return said.at(-1)!;
    };
    expect(begin(true, 20)).toContain('aは不意を打たれ');
    expect(readFightersKept(floor.run.fighters)[floor.piece('G').sceneKey].hidden).toBeUndefined();
    expect(begin(true, 1)).not.toContain('不意');
    expect(begin(false, 20)).not.toContain('不意');
  });

  it('tells the room of a die for who acts first that was rolled again', async () => {
    const floor = await laid('a.........G');
    const key = { edition: '5.2.1', role: 'rogue', level: 1 } as const;
    floor.piece('a').rulesKey = writeRulesKey(key);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    fights.draw = rolls([1, 20], [16, 20]);
    fights.begin(floor.run, ['G']);
    expect(said[0]).toMatch(/\na \d+（16\+\d）、幸運で出目1を振り直し/);
  });

  it('writes down who has a second turn coming in the first round', async () => {
    const floor = await laid('a.b.......G');
    const board = TestBed.inject(AdventureBoardService);
    const again = async (level: number): Promise<readonly string[] | undefined> => {
      floor.run.fight = floor.run.fighters = '';
      floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'rogue', level });
      await board.prepare(floor.run);
      spendAllInspiration(floor.run);
      fights.begin(floor.run, ['G']);
      return readRunFight(floor.run.fight)!.again;
    };
    expect([await again(16), await again(17)]).toEqual([undefined, [floor.piece('a').sceneKey]]);
  });

  it('shows the dice for who acts first once, and none of them for those who join later', async () => {
    const floor = await laid('a..G.......H');
    const shown = vi.spyOn(TestBed.inject(AdventureRollsService), 'test').mockReturnValue(900);
    const seen = () => shown.mock.calls.map(([, rolled]) => rolled.map(({ who, to, total }) => [who, to, total]));
    const [hero, foe] = [floor.piece('a').sceneKey, floor.piece('G').sceneKey];
    fights.begin(floor.run, ['G']);
    expect(fights.showOrder(floor.run)).toBe(900);
    expect(seen()[0].map(([who, to]) => [who, to])).toEqual([
      [hero, 'initiative'],
      [foe, 'initiative'],
    ]);
    const order = readRunFight(floor.run.fight)!.order;
    expect(order).toHaveLength(2);
    fights.join(floor.run, ['H'], { struckAt: true });
    expect(readRunFight(floor.run.fight)!.order).toHaveLength(3);
    fights.showOrder(floor.run);
    expect(seen()[1]).toEqual([]);
  });

  it('is a fight like any other for an adventure that does not go by ambushes', async () => {
    const floor = await laid('a.........G');
    floor.run.options = changeRunOptions('', { surprise: false });
    fights.begin(floor.run, ['G'], { ambush: true });
    expect(readRunFight(floor.run.fight)!.ambush).toBe(false);
    expect(said[0]).toMatch(/^戦闘開始\n/);
  });

  it('has only those who have made the party out join a fight going on', async () => {
    const floor = await laid('aG#####', '..#####', '..#####', '.......', '#####H.', '#####I.');
    const bands = readRunBands(floor.run.bands).map((band) => ({ ...band, mood: 'asleep' as const }));
    floor.run.bands = JSON.stringify(bands);
    fights.begin(floor.run, ['G']);
    floor.run.bands = JSON.stringify(readRunBands(floor.run.bands).map((band) => ({ ...band, mood: 'guard' })));
    expect(rousedOn(floor)).toEqual(['G']);
    fights.join(floor.run, ['H']);
    expect(rousedOn(floor)).toEqual(['G', 'H']);
    expect(readRunFight(floor.run.fight)!.order).toHaveLength(3);
  });

  it('begins with the nearest of those who make the party out, the rest held back where it would be too much', async () => {
    const floor = await laid('a....I.H.G');
    fights.begin(floor.run, ['G', 'H', 'I']);
    expect(rousedOn(floor)).toEqual(['I', 'H']);
  });

  it('is harder to begin with for an adventure that is to be so for more of them', async () => {
    const floor = await laid('ab...I.H.G');
    floor.run.grade = 'low';
    fights.begin(floor.run, ['G', 'H', 'I']);
    expect(rousedOn(floor)).toEqual(['I', 'H', 'G']);
  });

  it('is joined by those held back once there are fewer, and at once by those somebody has walked up to', async () => {
    const floor = await laid('a..GHI....J');
    fights.begin(floor.run, ['G', 'H']);
    expect(rousedOn(floor)).toEqual(['G', 'H']);
    fights.join(floor.run, ['J']);
    expect(rousedOn(floor)).toEqual(['G', 'H']);
    rulesFieldOf(floor.piece('G'), 'hp')!.currentValue = 0;
    fights.join(floor.run, ['J']);
    expect(rousedOn(floor)).toEqual(['G', 'H', 'J']);

    fights.join(floor.run, ['I']);
    expect(rousedOn(floor)).not.toContain('I');
    floor.piece('a').location = { name: 'table', x: 150, y: 0 };
    fights.join(floor.run, ['I']);
    expect(rousedOn(floor)).toContain('I');
  });

  it('is joined by whoever is struck at, however much that comes to', async () => {
    const floor = await laid('a..GH.....J');
    fights.begin(floor.run, ['G', 'H']);
    fights.join(floor.run, ['J'], { struckAt: true });
    expect(rousedOn(floor)).toEqual(['G', 'H', 'J']);
  });

  it('names those who join out of sight by nothing but marks, and those in sight by their names', async () => {
    const floor = await laid('H+a.G');
    fights.begin(floor.run, ['G']);
    const lines = said[0].split('\n');
    expect(lines.filter((line) => line.startsWith('a '))).toHaveLength(1);
    expect(lines.filter((line) => /^(G、？？？|？？？、G) \d+/.test(line))).toHaveLength(1);
    expect(said[0]).not.toContain('H');
  });

  it('rolls once for the foes of one kind, naming them all on its line and showing its one die', async () => {
    const floor = await laid('a..GH.......');
    const shown = vi.spyOn(TestBed.inject(AdventureRollsService), 'test').mockReturnValue(900);
    fights.draw = rolls([7, 20], [13, 20], [2, 20]);
    fights.begin(floor.run, ['G', 'H']);

    const lines = said[0].split('\n');
    expect(lines.filter((line) => /^(G、H|H、G) \d+（13\+\d+）$/.test(line))).toHaveLength(1);
    const [g, h] = ['G', 'H'].map((letter) => rulesFieldOf(floor.piece(letter), 'order')!.value);
    expect(g).toBe(h);
    fights.showOrder(floor.run);
    expect(shown.mock.calls[0][1]).toHaveLength(2);
  });

  it('has it settled who acts first of those of the party who rolled the same, and only then', async () => {
    const same = await laid('abG');
    fights.begin(same.run, ['G']);
    expect(readRunFight(same.run.fight)?.swaps).toEqual([]);
    const apart = await laid('aG');
    fights.begin(apart.run, ['G']);
    expect(readRunFight(apart.run.fight)).not.toHaveProperty('swaps');
  });

  it('puts everybody back as they go about once a fight is over', async () => {
    const floor = await laid('aG');
    fights.begin(floor.run, ['G']);
    expect(Number(rulesFieldOf(floor.piece('a'), 'order')!.value)).toBeGreaterThan(10);
    fights.finish(floor.run, 'party');
    expect(floor.run.fight).toBe('');
    expect(rulesFieldOf(floor.piece('a'), 'order')!.value).toBe('');
    expect(Number(rulesFieldOf(floor.piece('a'), 'initiative')!.value)).toBe(3);
    expect(said.at(-1)).toMatch(/^戦闘に勝ちました\n/);
  });

  it('has a foe talked into leaving gone from there as the fight is over, and one talked out of fighting stay', async () => {
    const floor = await laid('aGH');
    const { run } = floor;
    fights.begin(run, ['G', 'H']);
    const [leaves, stays] = ['G', 'H'].map((letter) => floor.piece(letter).sceneKey);
    const from = floor.piece('a').sceneKey;
    const told = (obeys: 'leave' | 'desist'): EffectOn => ({ name: 'Influence', from, turns: 14400, boon: { obeys } });
    const kept = JSON.parse(run.fighters || '{}') as Record<string, object>;
    run.fighters = JSON.stringify({
      ...kept,
      [leaves]: { ...kept[leaves], effects: [told('leave')] },
      [stays]: { ...kept[stays], effects: [told('desist')] },
    });
    fights.finish(run, 'party');
    const after = readFightersKept(run.fighters);
    expect([after[leaves].gone, after[stays].gone]).toEqual([true, undefined]);
    expect(after[leaves].effects?.find(({ name }) => name === 'gone')?.turns).toBe(14400);
  });

  it('has the rounds of a fight go by once it is over, and tells when those of the party who fell come round', async () => {
    const floor = await laid('abG');
    TestBed.inject(AdventureClockService).draw = () => 0.5;
    fights.begin(floor.run, ['G']);
    floor.run.fight = JSON.stringify({ ...JSON.parse(floor.run.fight), round: 3 });
    const down = floor.piece('b');
    rulesFieldOf(down, 'hp')!.currentValue = 0;
    down.downed = '1';
    const kept = JSON.parse(floor.run.fighters || '{}') as Record<string, object>;
    floor.run.fighters = JSON.stringify({ ...kept, [down.sceneKey]: { ...kept[down.sceneKey], steady: true } });
    fights.finish(floor.run, 'party');
    expect(said.slice(-2)).toEqual([
      expect.stringMatching(/^戦闘に勝ちました/),
      'bは気を失っています。3時間後に目を覚まします',
    ]);
    expect(readRunTime(floor.run.storyTime)).toEqual({
      now: RUN_DAWN_S + 3 * ROUND_S,
      wakes: { [down.sceneKey]: RUN_DAWN_S + 3 * HOUR_S },
    });
  });

  it('leaves what spells have left on the floor as a fight is over, and has it lie there in the next', async () => {
    const floor = await laid('a....G' + '#'.repeat(6) + '....H');
    const { run } = floor;
    fights.begin(run, ['G']);
    const from = floor.piece('a').sceneKey;
    const left = { spell: 'grease', from, cells: [3], level: 1, dc: 13, bonus: 0, plus: 0 };
    const fight = readRunFight(run.fight)!;
    run.fight = JSON.stringify({ ...fight, round: 1, standing: [{ ...left, turns: 10 }] });
    expect(run.standing).toBe('');
    fights.finish(run, 'party');
    expect(readRunStanding(run.standing)).toMatchObject([{ ...left, turns: 10 }]);
    fights.begin(run, ['H']);
    expect(readRunFight(run.fight)?.standing).toMatchObject([{ ...left, turns: 10 }]);
    expect(run.standing).toBe('');
  });

  describe('a party that won with something of the fight on it yet', () => {
    const laying = async (...effects: EffectOn[]) => {
      const floor = await laid('abG');
      fights.begin(floor.run, ['G']);
      const { run } = floor;
      const [mark, foe] = [floor.piece('b').sceneKey, floor.piece('G').sceneKey];
      run.fighters = JSON.stringify({
        ...JSON.parse(run.fighters || '{}'),
        [mark]: { effects: effects.map((one) => ({ ...one, from: foe })) },
        [foe]: { dead: true },
      });
      run.fight = JSON.stringify({ ...JSON.parse(run.fight), round: 2, who: floor.piece('a').sceneKey });
      spendInspiration(floor, 'b');
      return { ...floor, kept: () => readFightersKept(run.fighters)[mark]?.effects ?? [] };
    };
    const roundsGone = ({ run }: LittleFloor) => (readRunTime(run.storyTime).now - RUN_DAWN_S) / ROUND_S;

    it('sees to what goes on turn by turn before anything else, and has the time that takes go by', async () => {
      const held = { name: 'Paralyzing Touch', from: '', condition: 'paralyzed', turns: 10 } as const;
      const floor = await laying({ ...held, save: { ability: 'con', dc: 10 } });
      fights.draw = rolls([1, 20], [20, 20]);
      fights.finish(floor.run, 'party');
      expect(floor.kept()).toEqual([]);
      expect(roundsGone(floor)).toBe(2 + 2);
      expect(said.at(-1)).toMatch(/^戦闘に勝ちました\n/);
      expect(said.at(-2)).toMatch(/^bは耐久力セーヴ5で失敗.*bの「麻痺」が解けた$/);
    });

    it('keeps what has time left, or lasts till it is cured, and none of what a turn ends', async () => {
      const floor = await laying(
        { name: 'Bite', from: '', condition: 'poisoned', turns: 50, until: 'minute' },
        { name: 'Petrifying Gaze', from: '', condition: 'petrified', until: 'cured' },
        { name: 'Slam', from: '', condition: 'grappled', escape: 12 }
      );
      fights.finish(floor.run, 'party');
      expect(floor.kept().map(({ condition, turns }) => [condition, turns])).toEqual([
        ['poisoned', 50],
        ['petrified', undefined],
      ]);
      expect(roundsGone(floor)).toBe(2);
      TestBed.inject(AdventureClockService).pass(TestBed.inject(AdventureBoardService).read(floor.run)!, 51 * ROUND_S);
      expect(floor.kept().map(({ condition }) => condition)).toEqual(['petrified']);
    });

    it('has the time go by till one of them can do anything, and is lost where none ever will', async () => {
      const stone = (more: Partial<EffectOn>): EffectOn => ({
        name: 'Gaze',
        from: '',
        condition: 'petrified',
        ...more,
      });
      for (const [more, end] of [
        [{ turns: 14400 }, null],
        [{ until: 'cured' as const }, 'lost'],
      ] as const) {
        const floor = await laying(stone(more));
        const { run } = floor;
        const [a, b] = ['a', 'b'].map((letter) => floor.piece(letter).sceneKey);
        const kept = JSON.parse(run.fighters);
        run.fighters = JSON.stringify({ ...kept, [a]: kept[b] });
        fights.finish(run, 'party');
        expect(run.end).toBe(end);
        if (end === null) {
          expect(said.at(-1)).toBe('誰も動けないまま24時間が過ぎました');
          expect(roundsGone(floor)).toBe(2 + 14400);
        }
      }
    });

    it('is lost all the same where the last of them dies of it', async () => {
      const burns = { damage: [{ dice: '1d4', type: 'fire' as const }] };
      const floor = await laying({ name: 'Fire', from: '', festers: burns });
      const { run } = floor;
      const [a, b] = ['a', 'b'].map((letter) => floor.piece(letter));
      run.fighters = JSON.stringify({ ...JSON.parse(run.fighters), [a.sceneKey]: { dead: true } });
      for (const one of [a, b]) rulesFieldOf(one, 'hp')!.currentValue = 0;
      fights.finish(run, 'party');
      expect(run.end).toBe('lost');
    });
  });

  it('gives the party alone what a fight they won was worth, and only for those they fought', async () => {
    const floor = await laid('abG#####', '..#####I');
    const alone = await xpOf(floor, 'party');
    expect([floor.run.xp, alone]).toEqual([25, '戦闘に勝ちました\n経験点：1人25点（合計25点）\nレベル2まであと275点']);
    await xpOf(floor, 'foes');
    expect([said.at(-2), floor.run.xp]).toEqual(['冒険者が全員倒れました', 25]);
  });

  it('is the end of the adventure where the party lost it', async () => {
    const floor = await laid('aG');
    fights.begin(floor.run, ['G']);
    fights.finish(floor.run, 'foes');
    expect([floor.run.end, said.at(-1)]).toEqual([
      'lost',
      '大聖堂 地下1階で全滅しました\n時間 1分・倒した敵 0体（ボス 0）・金貨 0枚・シード 0',
    ]);
  });

  it('is the end of it where the last boss there is fell in it, and not before', async () => {
    const floor = await laid('aGH');
    const { run } = floor;
    run.bands = JSON.stringify(readRunBands(run.bands).map((band) => ({ ...band, boss: band.id === 'H' })));
    const beat = (letter: string): void => {
      fights.begin(run, [letter]);
      rulesFieldOf(floor.piece(letter), 'hp')!.currentValue = 0;
      fights.finish(run, 'party');
    };
    run.zone = zoneOfFloor(LAST_FLOOR).id;
    run.floor = LAST_FLOOR;
    beat('G');
    expect(run.end).toBeNull();
    run.floor = LAST_FLOOR - 1;
    beat('H');
    expect(run.end).toBeNull();
    run.floor = LAST_FLOOR;
    rulesFieldOf(floor.piece('H'), 'hp')!.currentValue = 5;
    beat('H');
    expect([run.end, readRunTally(run.tally)]).toEqual(['won', expect.objectContaining({ foes: 2, bosses: 1 })]);
    const zone = TestBed.inject(TRANSLATE_FN)(`feature.dungeonRun.zone.${zoneOfFloor(LAST_FLOOR).id}`);
    expect(said.at(-1)).toMatch(new RegExp(`^${zone} 地下${LAST_FLOOR}階を攻略しました！\n.*倒した敵 2体（ボス 1）`));
  });

  describe('bands that come to harm with no fight on', () => {
    const fell = (floor: LittleFloor, letter: string) => (rulesFieldOf(floor.piece(letter), 'hp')!.currentValue = 0);

    it('come at the party in a moment, those with nobody left beaten there and then', async () => {
      const floor = await laid('a..G#####', '...H#####');
      vi.useFakeTimers();
      fell(floor, 'H');
      fights.harmed(floor.run, ['G', 'H']);
      expect([floor.run.fight, floor.run.xp, said]).toEqual([
        '',
        50,
        ['戦わずに敵の一団を倒しました\n経験点：1人50点（合計50点）\nレベル2まであと250点'],
      ]);
      fights.begin(floor.run, ['G']);
      expect(floor.run.fight).toBe('');
      vi.advanceTimersByTime(HARM_SEEN_MS);
      expect(readRunFight(floor.run.fight)).toMatchObject({ bands: ['G'], ambush: true });
    });

    it('are not beaten while one of them lies there that may yet get up', async () => {
      const floor = littleFloor(['a..G#####'], 'troll');
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      vi.useFakeTimers();
      fell(floor, 'G');
      const { sceneKey } = floor.piece('G');
      const fallen = { name: 'fallen', from: sceneKey, condition: 'unconscious' };
      floor.run.fighters = JSON.stringify({ [sceneKey]: { effects: [fallen] } });
      spendInspiration(floor);
      fights.harmed(floor.run, ['G']);
      expect(said).toEqual([]);
      vi.advanceTimersByTime(HARM_SEEN_MS);
      expect(readRunFight(floor.run.fight)).toMatchObject({ bands: ['G'], order: expect.arrayContaining([sceneKey]) });
    });

    it('come at it none the less where another seat has taken the adventure over, or it was held meanwhile', async () => {
      const floor = await laid('a..G#H');
      const stung = () => readRunBands(floor.run.bands).flatMap((band) => (band.stung ? [band.id] : []));
      vi.useFakeTimers();
      expect(fights.sendOn(floor.run)).toBe(false);
      floor.run.paused = '1';
      fights.harmed(floor.run, ['G']);
      vi.advanceTimersByTime(HARM_SEEN_MS);
      expect([floor.run.fight, stung()]).toEqual(['', ['G']]);
      floor.run.paused = '';
      expect([fights.sendOn(floor.run), fights.sendOn(floor.run), vi.getTimerCount()]).toEqual([true, true, 1]);
      vi.advanceTimersByTime(HARM_SEEN_MS);
      expect(readRunFight(floor.run.fight)).toMatchObject({ bands: ['G'], ambush: true });
      expect([stung(), fights.sendOn(floor.run)]).toEqual([[], false]);
    });

    it('are waited for no longer where nobody is left of them when they would come', async () => {
      const floor = await laid('a..G');
      vi.useFakeTimers();
      fights.harmed(floor.run, ['G']);
      fell(floor, 'G');
      vi.advanceTimersByTime(HARM_SEEN_MS);
      expect([floor.run.fight, fights.sendOn(floor.run)]).toEqual(['', false]);
    });

    it('come at nobody once the adventure is another or over', async () => {
      const floor = await laid('a..G');
      vi.useFakeTimers();
      fights.harmed(floor.run, ['G']);
      floor.run.over = 'lost';
      vi.advanceTimersByTime(HARM_SEEN_MS);
      expect(floor.run.fight).toBe('');
      floor.run.over = '';
      fights.harmed(floor.run, ['G']);
      const { run } = floor;
      run.destroy();
      vi.advanceTimersByTime(HARM_SEEN_MS);
      expect(run.fight).toBe('');
    });

    it('end the adventure where the last boss there is was one of them', async () => {
      const floor = await laid('a..G');
      floor.run.bands = JSON.stringify(readRunBands(floor.run.bands).map((band) => ({ ...band, boss: true })));
      floor.run.floor = LAST_FLOOR;
      fell(floor, 'G');
      fights.harmed(floor.run, ['G']);
      expect(floor.run.end).toBe('won');
    });

    it('leave no clock running behind them', async () => {
      const floor = await laid('a..G');
      vi.useFakeTimers();
      fights.harmed(floor.run, ['G']);
      TestBed.resetTestingModule();
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
