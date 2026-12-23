import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureRestService } from '@axe/application/adventure/adventure-rest.service';
import { AdventureRollsService } from '@axe/application/adventure/adventure-rolls.service';
import { AdventureSpellService } from '@axe/application/adventure/adventure-spell.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { askGoingOn } from '@axe/domain/adventure/run-asks';
import { keepCarried, keepFighters } from '@axe/domain/adventure/run-board';
import { readRunCamp, type RunCamp, writeRunCamp } from '@axe/domain/adventure/run-camp';
import { readRunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { readFightersKept, readRunBands, readRunFight, type RunBand } from '@axe/domain/adventure/run-records';
import { HOUR_S, readRunTime } from '@axe/domain/adventure/run-time';
import { GameCharacter } from '@axe/domain/character/game-character';
import { createDefaultEffectPresets } from '@axe/domain/effect/builtin-effect-presets';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PASS } from '@axe/domain/rules5e/asking';
import type { EffectOn } from '@axe/domain/rules5e/battle';
import { FRESH_LARDER } from '@axe/domain/rules5e/fare';
import { NO_LIGHTS } from '@axe/domain/rules5e/lamps';
import { HIT_DIE } from '@axe/domain/rules5e/rest-choices';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { feverOn } from '@axe/domain/rules5e/sicknesses';
import { callUp } from '@axe/domain/rules5e/summons';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import {
  ADVENTURE_PROVIDERS,
  type LittleFloor,
  littleFloor,
  regainInspiration,
  spendAllInspiration,
} from '@axe/testing/adventure-room';
import { rulesShelf } from '@axe/testing/rules5e-fights';
import type { MockInstance } from 'vitest';

describe('AdventureRestService', () => {
  let rests: AdventureRestService;
  let store: ObjectStore;
  let said: string[];
  let draws: number[];
  let isAskable: MockInstance<AdventureDeedsService['isAskable']>;
  const fire = vi.fn<EffectCastService['fire']>();

  beforeEach(() => {
    fire.mockReset().mockReturnValue(null);
    TestBed.configureTestingModule({
      providers: [...ADVENTURE_PROVIDERS, { provide: EffectCastService, useValue: { fire, fireAt: vi.fn() } }],
    });
    createDefaultEffectPresets();
    PeerCursor.createMyCursor();
    store = TestBed.inject(ObjectStore);
    rests = TestBed.inject(AdventureRestService);
    draws = [];
    const draw = () => draws.shift() ?? 0.5;
    TestBed.inject(AdventureFightService).draw = draw;
    TestBed.inject(AdventureClockService).draw = draw;
    isAskable = vi.spyOn(TestBed.inject(AdventureDeedsService), 'isAskable').mockReturnValue(false);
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

  const hpOf = (piece: GameCharacter) => Number(rulesFieldOf(piece, 'hp')!.currentValue);

  async function worn(rows = ['abc..#G'], edition: RulesEdition = '5.2.1'): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    if (edition === '5.1') {
      floor.run.edition = edition;
      for (const letter of rows.join('').match(/[a-z]/g)!)
        floor.piece(letter).rulesKey = writeRulesKey({ edition, role: 'fighter', level: 1 });
      if (rows.join('').includes('G')) floor.piece('G').rulesKey = writeRulesKey({ edition, monster: 'goblin' });
    }
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const [hurt, down] = ['a', 'b'].map(floor.piece);
    rulesFieldOf(hurt, 'hp')!.currentValue = 5;
    rulesFieldOf(down, 'hp')!.currentValue = 0;
    down.downed = '1';
    floor.run.fighters = JSON.stringify({
      [hurt.sceneKey]: { used: { 'Second Wind': 2 } },
      [down.sceneKey]: { steady: true },
    });
    spendAllInspiration(floor.run);
    return floor;
  }

  const rest = ({ run }: LittleFloor, kind: 'shortRest' | 'longRest') =>
    rests.rest(TestBed.inject(AdventureBoardService).read(run)!, kind);

  it('rests an hour on the hit dice of those who need it, and has nothing for one who lies fallen', async () => {
    const floor = await worn();
    const [hurt, down, whole] = ['a', 'b', 'c'].map(floor.piece);
    const sum = vi.spyOn(TestBed.inject(AdventureRollsService), 'sum').mockReturnValue(0);
    rest(floor, 'shortRest');

    expect([hurt, down, whole].map(hpOf)).toEqual([12, 0, 12]);
    expect(said).toEqual([
      '短い休憩を取りました\na：HP 5→12（ヒットダイス 1個、残り0個）\nbは倒れたままで、休憩の効果はありませんでした\n1日目 9:00になりました',
    ]);
    expect(sum.mock.calls[0][1].map(({ who, to, total }) => [who, to, total])).toEqual([[hurt.sceneKey, 'heal', 8]]);
    expect(fire.mock.calls.map(([, targets]) => targets.map(({ name }) => name))).toEqual([['a']]);
    expect(readFightersKept(floor.run.fighters)[hurt.sceneKey]).toEqual({
      used: { hitDice: 1, 'Second Wind': 1, 'Heroic Inspiration': 1 },
      afresh: { after: 'shortRest' },
    });
    expect(readRunTime(floor.run.storyTime)).toEqual({ now: 9 * HOUR_S, wakes: { [down.sceneKey]: 11 * HOUR_S } });
  });

  it('has the party eat before a night of rest, which eases nobody by the older rules that had nothing', async () => {
    const rested = async (goods: Record<string, number>, isCounted = true) => {
      const floor = await worn(['ab'], '5.1');
      const { sceneKey } = floor.piece('a');
      const tired: EffectOn = { name: 'Weariness', from: sceneKey, condition: 'exhaustion' };
      floor.run.fighters = JSON.stringify({ [sceneKey]: { effects: [tired, tired] } });
      floor.run.pouch = writeRunPouch({ ...readRunPouch(''), goods });
      if (isCounted) floor.run.camp = writeRunCamp({ watches: {}, larder: FRESH_LARDER });
      rest(floor, 'longRest');
      const { effects = [], fare } = readFightersKept(floor.run.fighters)[sceneKey];
      return [effects.length, fare, readRunPouch(floor.run.pouch).goods];
    };
    expect(await rested({ rations: 3 })).toEqual([1, { ate: 1, drank: 1 }, { rations: 1 }]);
    expect(await rested({ torch: 2 })).toEqual([2, { ate: 0, drank: 1 }, { torch: 2 }]);
    expect(await rested({ torch: 2 }, false)).toEqual([1, undefined, { torch: 2 }]);
  });

  it('has a night of it with everything back for those who were up, the fallen coming round in it with nothing more', async () => {
    const floor = await worn();
    const [hurt, down, whole] = ['a', 'b', 'c'].map(floor.piece);
    const sum = vi.spyOn(TestBed.inject(AdventureRollsService), 'sum').mockReturnValue(0);
    rest(floor, 'longRest');

    expect([hurt, down, whole].map(hpOf)).toEqual([12, 1, 12]);
    expect(down.downed).toBe('');
    expect(said).toEqual([
      'bが目を覚ましました（HP 1）',
      'うろつく敵の判定は4で、何も来ませんでした\n長い休憩を取りました。HP・呪文・ヒットダイスがすべて戻りました\na：HP 5→12\nbは倒れたままで、休憩の効果はありませんでした\n1日目 16:00になりました',
    ]);
    expect(sum.mock.calls.map(([, rolls]) => rolls.map(({ who, to, total }) => [who, to, total]))).toEqual([
      [[hurt.sceneKey, 'wander', 4]],
    ]);
    expect(readFightersKept(floor.run.fighters)[hurt.sceneKey]).toEqual({ afresh: { after: 'longRest' } });
    expect(readRunTime(floor.run.storyTime)).toEqual({
      now: 16 * HOUR_S,
      longBegan: 8 * HOUR_S,
      longEnded: 16 * HOUR_S,
      wakes: {},
    });
  });

  it('has the copy somebody made repaired in a long rest where that is meant, for the gold of the party', async () => {
    const floor = await worn();
    const boards = TestBed.inject(AdventureBoardService);
    const board = boards.read(floor.run)!;
    const by = (letter: string) => board.cast.find(({ mark }) => mark === floor.piece(letter).sceneKey)!.fighter;
    const spell = rulesShelf('5.2.1').spellOf('simulacrum')!;
    const asCast = { spell, known: { spell: spell.id }, level: 7, dc: 15, bonus: 7, plus: 4 };
    const [caster, first] = [by('a'), by('c')];
    const beats = callUp(board.battle, caster, asCast, caster.at, () => 0.4, first);
    const copy = board.battle.fighters.at(-1)!;
    copy.hp = 1;
    caster.repairs = true;
    keepFighters(floor.run, board.battle.fighters);
    keepCarried(floor.run, { purse: 250 });
    TestBed.inject(AdventureStageService).showAtOnce(board, beats);
    rulesFieldOf(piecesByKey(store.getObjects(GameCharacter)).get(copy.id)!, 'hp')!.currentValue = 1;
    rest(floor, 'longRest');

    const { battle, cast } = boards.read(floor.run)!;
    expect(cast.find(({ mark }) => mark === copy.id)!.fighter).toMatchObject({ hp: 3, maxHp: 6 });
    expect(battle.purse).toBe(50);
    expect(readFightersKept(floor.run.fighters)[caster.id].repairs).toBeUndefined();
  });

  it('has one who acts by itself see to the day ahead once they are up, and nobody a hand plays', async () => {
    const floor = await worn(['ab']);
    const { run } = floor;
    const wizard = floor.piece('a');
    wizard.rulesKey = writeRulesKey({ edition: '5.2.1', role: 'wizard', level: 1 });
    rulesFieldOf(wizard, 'ac')!.value = 10;
    TestBed.inject(AdventureSpellService);
    const guarded = (): boolean => {
      run.fighters = '';
      rest(floor, 'longRest');
      const { effects = [], used = {} } = readFightersKept(run.fighters)[wizard.sceneKey] ?? {};
      const isGuarded = effects.some(({ name }) => name === 'mage-armor');
      expect(used['slot:1'] ?? 0).toBe(isGuarded ? 1 : 0);
      return isGuarded;
    };
    expect(guarded()).toBe(false);
    wizard.autoPlay = '1';
    expect(guarded()).toBe(true);
  });

  it('has the lights out through a night where that was settled on, and lit again as they are up', async () => {
    const floor = await worn(['abc']);
    const { run } = floor;
    const { sceneKey: whole } = floor.piece('c');
    const lampAfter = (dark?: true) => {
      run.camp = writeRunCamp({ watches: {}, lights: NO_LIGHTS, ...(dark ? { dark } : {}) });
      run.pouch = writeRunPouch({ ...readRunPouch(''), goods: { torch: 1 } });
      run.fighters = JSON.stringify({ [whole]: { lamp: { id: 'torch', left: 500 } } });
      run.storyTime = '';
      spendAllInspiration(run);
      rest(floor, 'longRest');
      return readFightersKept(run.fighters)[whole]?.lamp;
    };
    expect(lampAfter(true)).toEqual({ id: 'torch', left: 500 });
    expect(lampAfter()).toBeUndefined();
  });

  it('waits out the hours before the next long rest may be had, resting as it waits', async () => {
    const floor = await worn();
    rest(floor, 'longRest');
    rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 1;
    said = [];
    expect(rests.nightOf(TestBed.inject(AdventureBoardService).read(floor.run)!)).toEqual({
      wait: 16 * HOUR_S,
      left: 8 * HOUR_S,
    });
    rest(floor, 'longRest');

    expect(said.at(-1)).toMatch(/^長い休憩が取れるまで16時間待ちました\nうろつく敵の判定は4で/);
    expect(said.at(-1)).toMatch(/2日目 16:00になりました$/);
    expect(hpOf(floor.piece('a'))).toBe(12);
    expect(readRunTime(floor.run.storyTime)).toMatchObject({ longBegan: 32 * HOUR_S, longEnded: 40 * HOUR_S });
  });

  describe('with ills on those who rest', () => {
    const CURSE: EffectOn = { name: 'Claw', from: 'x', until: 'cured', ails: 'curse', noRest: 'any', boon: {} };
    const ailing = async (effects: Partial<EffectOn>[], more: object = {}): Promise<LittleFloor> => {
      const floor = await worn();
      const { sceneKey } = floor.piece('a');
      floor.run.fighters = JSON.stringify({
        [sceneKey]: { effects: effects.map((one) => ({ ...CURSE, ...one })), ...more },
      });
      return floor;
    };
    const kept = ({ run, piece }: LittleFloor) => readFightersKept(run.fighters)[piece('a').sceneKey];

    it('says who had nothing of a rest, and for what', async () => {
      const floor = await ailing([{}]);
      rest(floor, 'shortRest');
      expect(said[0]).toMatch(/^短い休憩を取りました\naは「爪」のため、休憩の効果がありませんでした\n/);
      rest(floor, 'longRest');
      expect(said.at(-1)).toContain('\naは「爪」のため、休憩の効果がありませんでした\n');
      expect([hpOf(floor.piece('a')), hpOf(floor.piece('c'))]).toEqual([5, 12]);
      expect(kept(floor).effects).toHaveLength(1);
    });

    it('has those who can cure one another do so before a long rest, and again with what it gave them back', async () => {
      const ILL: EffectOn = { ...CURSE, ails: undefined, condition: 'poisoned' };
      const floor = littleFloor(['ad...#G']);
      floor.piece('d').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'cleric', level: 5 });
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      const cured = async (used: Record<string, number>) => {
        const [ill, cleric] = ['a', 'd'].map((letter) => floor.piece(letter).sceneKey);
        floor.run.fighters = JSON.stringify({ [ill]: { effects: [ILL] }, [cleric]: { used } });
        rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 5;
        rest(floor, 'longRest');
        return [kept(floor).effects ?? [], hpOf(floor.piece('a'))];
      };
      expect([await cured({}), await cured({ 'slot:2': 9, 'slot:3': 9 })]).toEqual([
        [[], 12],
        [[], 5],
      ]);
    });

    it('has those who prepare their spells ready what cures an ill as a long rest is over, till the next one', async () => {
      const floor = littleFloor(['ad...#G']);
      const { sceneKey } = floor.piece('d');
      floor.piece('d').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'cleric', level: 5 });
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      floor.run.fighters = JSON.stringify({ [floor.piece('a').sceneKey]: { effects: [CURSE] } });
      rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 5;
      const readied = () =>
        readFightersKept(floor.run.fighters)[sceneKey]?.readied?.map(({ spell: { spell } }) => spell);

      rest(floor, 'longRest');
      expect(readied()).toEqual(['remove-curse']);
      expect(readFightersKept(floor.run.fighters)[sceneKey].used).toEqual({ 'slot:3': 1 });
      expect(said.map((one) => one.split('\n')[1])).toEqual([
        '長い休憩を取りました。HP・呪文・ヒットダイスがすべて戻りました',
        'dの呪いを解く → a、aの「爪」の呪いが解けた',
      ]);
      expect(said.at(-1)).toMatch(/^dは今日、「.+」の代わりに「呪いを解く」を準備した\n/);
      expect([kept(floor).effects ?? [], hpOf(floor.piece('a'))]).toEqual([[], 5]);

      rest(floor, 'longRest');
      expect([readied(), hpOf(floor.piece('a'))]).toEqual([undefined, 12]);
    });

    it('has what has corroded mended in a rest by one who can, or right after a long one, a minute for each thing', async () => {
      const floor = littleFloor(['ad...#G']);
      const [hero, wizard] = ['a', 'd'].map((letter) => floor.piece(letter).sceneKey);
      floor.piece('d').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'wizard', level: 5 });
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      const worn = { [hero]: { corroded: { weapons: { Longsword: 2 } } } };
      const knows = { readied: [{ spell: { spell: 'mending' }, instead: { spell: 'mage-hand' } }] };
      const left = () => readFightersKept(floor.run.fighters)[hero]?.corroded;
      const MENDED = 'dは「修繕」でaの長剣を元どおりに直した';

      floor.run.fighters = JSON.stringify(worn);
      rest(floor, 'shortRest');
      expect([left(), readRunTime(floor.run.storyTime)?.now]).toEqual([{ weapons: { Longsword: 2 } }, 9 * HOUR_S]);
      rest(floor, 'longRest');
      expect([left(), readRunTime(floor.run.storyTime)?.now]).toEqual([undefined, 17 * HOUR_S + 60]);
      expect(said.at(-1)).toMatch(/^dは今日、「.+」の代わりに「修繕」を準備した、/);
      expect(said.at(-1)).toContain(MENDED);

      said = [];
      floor.run.fighters = JSON.stringify({ ...worn, [wizard]: knows });
      rest(floor, 'shortRest');
      expect(left()).toBeUndefined();
      expect(said).toEqual([expect.stringMatching(/^短い休憩/), MENDED]);
    });

    it('wastes one away as a long rest is over, and has the adventure lost with the last of them dead of it', async () => {
      const wastes = { at: 'longRest', dice: '1d10' } as const;
      const floor = await ailing([{ name: 'Bite', condition: 'poisoned', ails: undefined, boon: undefined, wastes }]);
      rest(floor, 'longRest');
      expect(kept(floor).sapped).toEqual([{ name: 'Bite', from: 'x', amount: 6, till: 'rest' }]);

      const daily = { at: 'day', dice: '20d10' } as const;
      const [one, two, three] = ['a', 'b', 'c'].map((letter) => floor.piece(letter).sceneKey);
      const rot = { effects: [{ ...CURSE, wastes: { ...daily, left: 100 } }] };
      floor.run.fighters = JSON.stringify({ [one]: rot, [two]: rot, [three]: rot });
      said = [];
      rest(floor, 'shortRest');
      expect([floor.run.isLost, said.some((line) => line.startsWith('短い休憩'))]).toEqual([true, false]);
    });
  });

  it('has a band that is about come upon the party in some hour of a long rest, into its sight, and the fight begin', async () => {
    const floor = await worn(['abc.#..', '....#..', '....#.G', '.......']);
    const foe = floor.piece('G');
    const before = floor.standing(foe);
    draws = [0];
    rest(floor, 'longRest');

    const fight = readRunFight(floor.run.fight);
    expect(fight?.bands).toEqual(['G']);
    expect(floor.standing(foe)).not.toEqual(before);
    const board = TestBed.inject(AdventureBoardService).read(floor.run)!;
    const seen = board.cast.find(({ piece }) => piece === foe)!;
    expect(TestBed.inject(AdventureBoardService).isSeen(board, seen.fighter)).toBe(true);
    expect(said.join('\n')).toContain('休んで5時間目に、Gがやって来ました');
    expect(said.join('\n')).toContain('1時間以上休んだので、短い休憩の効果を受けました');
    expect(['a', 'b'].map(floor.piece).map(hpOf)).toEqual([12, 1]);
    expect(readRunTime(floor.run.storyTime)).toEqual({
      now: 12.5 * HOUR_S,
      broken: { began: 8 * HOUR_S, rested: 4.5 * HOUR_S, cuts: 0, strained: 0, done: [] },
      wakes: {},
    });
  });

  describe('broken off by a band that comes upon the party', () => {
    const ROWS = ['abc.#..', '....#..', '....#.G', '.......'];

    /** The party worn, with its long rest broken off in some hour of it by the only band there is. */
    async function brokenAt(hour: number, edition: RulesEdition = '5.2.1', camp?: RunCamp): Promise<LittleFloor> {
      const floor = await worn(ROWS, edition);
      rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 12;
      floor.piece('b').downed = '';
      if (camp) floor.run.camp = writeRunCamp(camp);
      draws = [0, (hour - 0.5) / 8];
      rest(floor, 'longRest');
      return floor;
    }

    /** The fight over with the band beaten, having taken so many seconds. */
    function wins(floor: LittleFloor, seconds: number): void {
      rulesFieldOf(floor.piece('G'), 'hp')!.currentValue = 0;
      floor.run.fight = '';
      floor.run.fighters = '';
      TestBed.inject(AdventureClockService).pass(readBoard(floor), seconds, { fought: true });
      said = [];
    }

    const readBoard = ({ run }: LittleFloor) => TestBed.inject(AdventureBoardService).read(run)!;
    const markOf = (floor: LittleFloor, letter: string) => floor.piece(letter).sceneKey;
    const asleep = (floor: LittleFloor) =>
      ['a', 'b', 'c'].filter((letter) =>
        readFightersKept(floor.run.fighters)[markOf(floor, letter)]?.effects?.some(({ name }) => name === 'asleep')
      );

    it('has all but the one on watch lie asleep as the fight begins, and says who', async () => {
      const floor = await brokenAt(3);
      expect(asleep(floor)).toEqual(['a', 'c']);
      expect(said.join('\n')).toContain('見張り：b／眠っていた者：a、c');
      expect(floor.piece('a').downed).toBe('');
      expect(readFightersKept(floor.run.fighters)[markOf(floor, 'a')]?.effects?.[0]).toMatchObject({
        condition: 'unconscious',
        until: 'hurt',
        shaken: true,
      });
    });

    it('has whoever chose that watch be the one awake, and nobody where all chose others', async () => {
      const chose = (floor: LittleFloor, watches: readonly number[]) => ({
        watches: Object.fromEntries(['a', 'b', 'c'].map((letter, at) => [markOf(floor, letter), watches[at]])),
      });
      const [first, second] = [await brokenAt(1), await brokenAt(1)];
      expect([asleep(first), asleep(second)]).toEqual([
        ['b', 'c'],
        ['b', 'c'],
      ]);
      const again = async (watches: readonly number[]) => {
        const floor = await worn(ROWS);
        rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 12;
        floor.run.camp = writeRunCamp({ ...readRunCamp(''), ...chose(floor, watches) });
        draws = [0, 0.5 / 8];
        said = [];
        rest(floor, 'longRest');
        return floor;
      };
      expect(asleep(await again([1, 1, 0]))).toEqual(['a', 'b']);
      const unwatched = await again([1, 1, 2]);
      expect(asleep(unwatched)).toEqual(['a', 'b', 'c']);
      expect(said.join('\n')).toContain('見張りはおらず、a、b、cは眠っていました');
      const [foe, hero] = ['G', 'c'].map((letter) => unwatched.standing(unwatched.piece(letter)));
      expect(foe).not.toEqual(hero);
      expect(readRunFight(unwatched.run.fight)?.bands).toEqual(['G']);
    });

    it('is gone on with after by the newer rules, an hour longer for the fight, with no wait', async () => {
      const floor = await brokenAt(5);
      expect(said.join('\n')).toContain('続きから休めば、あと5時間で終わります');
      wins(floor, 60);
      expect(rests.nightOf(readBoard(floor))).toMatchObject({ wait: 0, left: 4.5 * HOUR_S });
      rest(floor, 'longRest');
      expect(said.join('\n')).toContain('途切れた長い休憩を、続きから5時間休みました');
      expect(said.join('\n')).toContain('長い休憩を取りました');
      expect(readRunTime(floor.run.storyTime)).toEqual({
        now: 17 * HOUR_S + 60,
        longBegan: 8 * HOUR_S,
        longEnded: 17 * HOUR_S + 60,
        wakes: {},
      });
    });

    it('is gone on with by the older rules as if nothing had been, till an hour goes by in something else', async () => {
      const floor = await brokenAt(5, '5.1');
      expect(said.join('\n')).toContain('戦いや移動が1時間に届かなければ、続きから休めます（あと4時間）');
      expect(hpOf(floor.piece('a'))).toBe(5);
      wins(floor, 60);
      expect(rests.nightOf(readBoard(floor)).left).toBe(3.5 * HOUR_S);
      TestBed.inject(AdventureClockService).pass(readBoard(floor), HOUR_S);
      expect(rests.nightOf(readBoard(floor))).toEqual({ wait: 0, left: 8 * HOUR_S });
      rest(floor, 'longRest');
      expect(readRunTime(floor.run.storyTime)).toMatchObject({ longBegan: 13.5 * HOUR_S + 60 });
      expect(hpOf(floor.piece('a'))).toBe(12);
    });

    it('has no band come in an hour there is none left of', async () => {
      const floor = await brokenAt(5);
      wins(floor, 60);
      rulesFieldOf(floor.piece('G'), 'hp')!.currentValue = 5;
      floor.run.bands = JSON.stringify(readRunBands(floor.run.bands).map((band) => ({ ...band, roused: false })));
      TestBed.inject(AdventureBoardService).stand(readBoard(floor), floor.piece('G'), 2 * 7 + 6);
      draws = [0, 5.5 / 8];
      rest(floor, 'longRest');
      expect(said.join('\n')).toContain('Gが来る前に休みは終わりました');
      expect(readRunFight(floor.run.fight)).toBeNull();
    });
  });

  /** Has something befall the party every time some of a rest has gone by, so many times. */
  function befalls(times: number, what: () => void): void {
    const clock = TestBed.inject(AdventureClockService);
    const pass = AdventureClockService.prototype.pass.bind(clock);
    vi.spyOn(clock, 'pass').mockImplementation((...how) => {
      const came = pass(...how);
      if (times-- > 0) what();
      return came;
    });
  }

  it('goes on an hour longer by the newer rules for harm taken in it, and never ends for one who keeps taking it', async () => {
    const hurting = async (edition: RulesEdition, times: number) => {
      const floor = await worn(['abc..'], edition);
      const hp = rulesFieldOf(floor.piece('c'), 'hp')!;
      said = [];
      befalls(times, () => (hp.currentValue = Number(hp.currentValue) - 1));
      rest(floor, 'longRest');
      return [readRunTime(floor.run.storyTime).now / HOUR_S, hpOf(floor.piece('c'))];
    };
    expect(await hurting('5.1', 1)).toEqual([16, 12]);
    expect(await hurting('5.2.1', 1)).toEqual([17, 12]);
    expect(said.join('\n')).toContain('休んでいる間に傷を負ったので、1時間長く休みました');
    expect(await hurting('5.2.1', 9)).toEqual([24, 3]);
    expect(said.join('\n')).toContain('cは休んでいる間ずっと傷を負い、長い休憩を終えられませんでした');
  });

  describe('with a fight that begins in it by something else', () => {
    const cut = async (kind: 'shortRest' | 'longRest', edition: RulesEdition = '5.2.1'): Promise<LittleFloor> => {
      const floor = await worn(['abc.#..', '....#.G', '.......'], edition);
      draws = [0.5, 0.5, 0.5];
      said = [];
      befalls(1, () => TestBed.inject(AdventureFightService).begin(floor.run, ['G']));
      rest(floor, kind);
      return floor;
    };

    it('has a short rest give nothing', async () => {
      const floor = await cut('shortRest');
      expect([hpOf(floor.piece('a')), readRunFight(floor.run.fight)?.bands]).toEqual([5, ['G']]);
      expect(said.join('\n')).toContain('戦いになったので、休憩の効果はありませんでした');
      expect(said.join('\n')).not.toContain('短い休憩を取りました');
    });

    it('has a long one give what a short one does by the newer rules alone, to be gone on with by both', async () => {
      const [newer, older] = [await cut('longRest'), await cut('longRest', '5.1')];
      expect([newer, older].map((floor) => hpOf(floor.piece('a')))).toEqual([12, 5]);
      expect([newer, older].map(({ run }) => readRunTime(run.storyTime).broken?.rested)).toEqual([
        8 * HOUR_S,
        8 * HOUR_S,
      ]);
      expect(newer.piece('b').downed).toBe('');
    });
  });

  it('has a rest that a band was to break off go on where nobody of it is left by then', async () => {
    const floor = await worn(['abc.#..', '....#..', '....#.G', '.......']);
    draws = [0, 4.5 / 8];
    befalls(1, () => (rulesFieldOf(floor.piece('G'), 'hp')!.currentValue = 0));
    rest(floor, 'longRest');
    expect(readRunTime(floor.run.storyTime)).toMatchObject({ now: 16 * HOUR_S, longEnded: 16 * HOUR_S });
    expect(readRunFight(floor.run.fight)).toBeNull();
  });

  describe('asking whoever plays them', () => {
    const askOn = ({ run }: LittleFloor) => askGoingOn(run);
    const answers = (floor: LittleFloor, pick: string) => {
      const ask = askOn(floor)!;
      TestBed.inject(AdventureDeedsService).goOn(floor.run, ask, { key: ask.asked.key, pick });
    };

    it('asks for one hit die after another as an hour is over, and tells of the rest once all are asked', async () => {
      const floor = await worn();
      isAskable.mockReturnValue(true);
      rest(floor, 'shortRest');
      const { sceneKey } = floor.piece('a');
      expect(askOn(floor)).toMatchObject({
        asked: { who: sceneKey, about: { is: 'mends', total: 5, dc: 12 }, options: [{ dice: 'd10', left: 1 }] },
        doing: { is: 'rest', kind: 'shortRest', at: 'hour' },
      });
      expect([hpOf(floor.piece('a')), readRunTime(floor.run.storyTime).now]).toEqual([5, 9 * HOUR_S]);
      expect(said).toEqual([]);

      answers(floor, HIT_DIE);
      expect(askOn(floor)).toBeNull();
      expect(hpOf(floor.piece('a'))).toBe(12);
      expect(said).toEqual([expect.stringMatching(/^短い休憩を取りました\na：HP 5→12（ヒットダイス 1個、残り0個）/)]);
    });

    it('spends none where whoever plays it says so, and does not ask again as it waits out the hours after', async () => {
      const floor = await worn(['abc..']);
      rest(floor, 'longRest');
      rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 1;
      isAskable.mockReturnValue(true);
      rest(floor, 'longRest');
      expect(askOn(floor)?.doing).toMatchObject({ is: 'rest', at: 'hour', waits: 16 });
      answers(floor, PASS);
      expect(askOn(floor)?.asked.who).toBe(floor.piece('b').sceneKey);
      answers(floor, PASS);
      expect(askOn(floor)).toBeNull();
      expect(readRunTime(floor.run.storyTime).now).toBe(40 * HOUR_S);
    });

    it('hands the inspiration a long rest gives on, by the newer rules, where whoever has it did not use it', async () => {
      const floor = await worn(['abc..']);
      regainInspiration(floor, 'a');
      isAskable.mockReturnValue(true);
      rest(floor, 'longRest');
      const [a, c] = ['a', 'c'].map((letter) => floor.piece(letter).sceneKey);
      expect(askOn(floor)?.asked).toMatchObject({ who: a, about: { is: 'gives', name: 'Heroic Inspiration' } });
      answers(floor, askOn(floor)!.asked.options[0].id);
      expect(askOn(floor)).toBeNull();
      expect(said.at(-1)).toContain('aは');
      expect(readFightersKept(floor.run.fighters)[c]?.used?.['Heroic Inspiration']).toBeUndefined();
    });
  });

  it('has an elf whose four hours are over by then done with its long rest, and not one the band comes upon before', async () => {
    const rested = async (hour: number) => {
      const floor = littleFloor(['ad..#..', '....#..', '....#.G', '.......']);
      const { sceneKey } = floor.piece('d');
      floor.piece('d').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'wizard', level: 5 });
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      floor.run.fighters = JSON.stringify({ [sceneKey]: { used: { 'slot:3': 2 } } });
      said = [];
      draws = [0, (hour - 0.5) / 8];
      rest(floor, 'longRest');
      return [
        readFightersKept(floor.run.fighters)[sceneKey]?.used ?? {},
        said.join().includes('dは、その前に長い休憩を終えていました'),
      ];
    };
    expect([await rested(5), await rested(4)]).toEqual([
      [{}, true],
      [{ 'Arcane Recovery': 1, 'slot:3': 1 }, false],
    ]);
  });

  describe('with the party sheltered by a spell', () => {
    const ROWS = ['abc.#..', '....#..', '....#.G', '.......'];

    /** The party worn, with a dome over all of them that lasts so many hours more, or a dwelling open to them. */
    async function sheltered(hours: number, as: 'dome' | 'dwelling' = 'dome'): Promise<LittleFloor> {
      const floor = await worn(ROWS);
      const from = floor.piece('a').sceneKey;
      const left = { from, level: 3, turns: hours * 600 };
      const [cells, admits] = [[0, 1, 2, 7, 8, 9], ['a', 'b', 'c'].map((letter) => floor.piece(letter).sceneKey)];
      const standing =
        as === 'dome'
          ? { ...left, spell: 'tiny-hut', centre: 0, cells, admits }
          : { ...left, spell: 'magnificent-mansion', centre: 0, dwelling: true };
      floor.run.standing = JSON.stringify([standing]);
      return floor;
    }

    const NIGHT = '長い休憩を取りました。HP・呪文・ヒットダイスがすべて戻りました';
    const onRest = (floor: LittleFloor) => ({
      bands: readRunFight(floor.run.fight)?.bands,
      now: readRunTime(floor.run.storyTime)?.now,
      hp: hpOf(floor.piece('a')),
    });

    it('has a band that comes to a dome wait outside till the rest is over, and the fight begin then', async () => {
      const floor = await sheltered(8);
      draws = [0, 1.5 / 8];
      rest(floor, 'longRest');
      expect(said.join('\n')).toContain('休んで2時間目にGがやって来ましたが、小さな小屋に阻まれ');
      expect(said.join('\n')).toContain(NIGHT);
      expect(onRest(floor)).toEqual({ bands: ['G'], now: 16 * HOUR_S, hp: 12 });
    });

    it('has the rest cut short as a dome a band waits outside of is over', async () => {
      const floor = await sheltered(5);
      draws = [0, 1.5 / 8];
      rest(floor, 'longRest');
      expect(said.join('\n')).toContain('長い休憩は途中で途切れました。1時間以上休んだので');
      expect(onRest(floor)).toMatchObject({ bands: ['G'], now: 13 * HOUR_S });

      const late = await sheltered(5);
      draws = [0, 6.5 / 8];
      rest(late, 'longRest');
      expect(said.join('\n')).toContain('休んで7時間目に、Gがやって来ました');
      expect(onRest(late)).toMatchObject({ bands: ['G'], now: 14.5 * HOUR_S });
    });

    it('has nobody come upon a party in a dwelling out of the world, with no roll for it', async () => {
      const floor = await sheltered(24, 'dwelling');
      draws = [0];
      rest(floor, 'longRest');
      expect(said.join('\n')).toContain('の中で休みました');
      expect(onRest(floor)).toEqual({ bands: undefined, now: 16 * HOUR_S, hp: 12 });
    });

    it('tells which spell would shelter the party, but for one that is over before the rest is', async () => {
      const told = async (...how: Parameters<typeof sheltered>) => {
        const { run } = await sheltered(...how);
        return rests.shelterOver(TestBed.inject(AdventureBoardService).read(run)!)?.as ?? null;
      };
      expect([await told(8), await told(7), await told(24, 'dwelling')]).toEqual(['dome', null, 'dwelling']);
    });
  });

  it('has a druid in the shape of a beast take its own back before it rests', async () => {
    const floor = littleFloor(['ad..#..', '....#..', '.......']);
    const druid = floor.piece('d');
    druid.rulesKey = writeRulesKey({ edition: '5.1', role: 'druid', level: 5 });
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const form = { id: 'wolf', hp: 3, maxHp: 11, mind: true, keeps: 'people' };
    const effects = [{ name: 'wild-shape-0.5-5', from: druid.sceneKey, shapes: true, turns: 1200 }];
    floor.run.fighters = JSON.stringify({
      [druid.sceneKey]: { form, effects, used: { 'Wild Shape': 2, 'slot:3': 1 } },
    });
    rest(floor, 'shortRest');
    const kept = readFightersKept(floor.run.fighters)[druid.sceneKey];
    expect([kept?.form, kept?.effects ?? [], kept?.used]).toEqual([
      undefined,
      [],
      { 'Natural Recovery': 1, 'slot:3': 0 },
    ]);
  });

  it('rests as it waits out the hours before a long rest, which tells where the long rest is cut short at once', async () => {
    const floor = await worn(['abc.#..', '....#..', '....#.G', '.......']);
    rest(floor, 'longRest');
    rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 1;
    said = [];
    draws = [0.5, 0.5, 0, 0];
    rest(floor, 'longRest');

    expect(said.join('\n')).toContain('長い休憩が取れるまで16時間待ちました');
    expect(said.join('\n')).toContain('長い休憩は途中で途切れ、まだ効果はありません');
    expect(['a', 'b'].map(floor.piece).map(hpOf)).toEqual([9, 9]);
    expect(readRunFight(floor.run.fight)?.bands).toEqual(['G']);
  });

  it('has no band come upon the party that sleeps, nor the one that keeps the floor', async () => {
    const floor = await worn(['abc.#..', '....#..', '....#.G', '.......']);
    const wandering = () => rests.wandering(TestBed.inject(AdventureBoardService).read(floor.run)!);
    const make = (more: Partial<RunBand>) => {
      floor.run.bands = JSON.stringify(readRunBands(floor.run.bands).map((band) => ({ ...band, ...more })));
    };
    expect(wandering()).toBe(1);
    make({ mood: 'asleep' });
    expect(wandering()).toBe(0);
    make({ mood: 'guard', boss: true });
    expect(wandering()).toBe(0);
    make({ boss: false });
    expect(wandering()).toBe(1);
  });

  it('has one with a head awake at all times come upon the party though its band sleeps', async () => {
    const wandering = async (monster: string): Promise<number> => {
      const floor = littleFloor(['abc.#..', '....#..', '....#.G', '.......']);
      floor.run.edition = '5.1';
      for (const letter of ['a', 'b', 'c'])
        floor.piece(letter).rulesKey = writeRulesKey({ edition: '5.1', role: 'fighter', level: 1 });
      floor.piece('G').rulesKey = writeRulesKey({ edition: '5.1', monster });
      floor.run.bands = floor.run.bands.replaceAll('"guard"', '"asleep"');
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      return rests.wandering(TestBed.inject(AdventureBoardService).read(floor.run)!);
    };
    expect([await wandering('ettin'), await wandering('ogre')]).toEqual([1, 0]);
  });

  it('has those with a fever save against it once a long rest is over, and none as a short one is', async () => {
    const floor = littleFloor(['ab....']);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const { sceneKey } = floor.piece('a');
    floor.run.fighters = JSON.stringify({ [sceneKey]: { effects: feverOn(sceneKey, '5.2.1') } });
    const fever = () => readFightersKept(floor.run.fighters)[sceneKey]?.effects?.find(({ sick }) => sick)?.sick;
    rest(floor, 'shortRest');
    expect([fever()?.made, fever()?.failed]).toEqual([undefined, undefined]);
    rest(floor, 'longRest');
    expect((fever()?.made ?? 0) + (fever()?.failed ?? 0)).toBe(1);
  });

  it('has a night hag about haunt one of the party in its sleep, who has nothing of the rest but nightmares', async () => {
    const floor = littleFloor(['abc.#..', '....#..', '....#.G', '.......'], 'night-hag');
    const marks = ['a', 'b', 'c'].map((letter) => floor.piece(letter).sceneKey);
    floor.run.edition = '5.1';
    for (const letter of ['a', 'b', 'c'])
      floor.piece(letter).rulesKey = writeRulesKey({ edition: '5.1', role: 'fighter', level: 1 });
    floor.piece('G').rulesKey = writeRulesKey({ edition: '5.1', monster: 'night-hag' });
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    for (const letter of ['a', 'b', 'c']) rulesFieldOf(floor.piece(letter), 'hp')!.currentValue = 2;
    rest(floor, 'longRest');

    const kept = readFightersKept(floor.run.fighters);
    expect(marks.map((mark) => kept[mark]?.sapped?.map(({ amount, till }) => [amount, till]))).toEqual([
      [[6, 'magic']],
      undefined,
      undefined,
    ]);
    expect(['a', 'b', 'c'].map(floor.piece).map(hpOf)).toEqual([2, 12, 12]);
    expect(kept[marks[0]]?.effects ?? []).toEqual([]);
    expect(said.join('\n')).toMatch(/aは「?悪夢の憑依/);

    floor.run.bands = JSON.stringify(readRunBands(floor.run.bands).map((band) => ({ ...band, mood: 'asleep' })));
    rest(floor, 'longRest');
    expect(['a', 'b', 'c'].map(floor.piece).map(hpOf)).toEqual([6, 12, 12]);
  });

  it('has nobody rest with a foe in sight', async () => {
    const floor = await worn(['abc.G']);
    const board = TestBed.inject(AdventureBoardService).read(floor.run)!;
    expect(rests.barOf(board)).toBe('foesInSight');
    rest(floor, 'shortRest');
    rest(floor, 'longRest');
    expect(hpOf(floor.piece('a'))).toBe(5);
    expect(said).toEqual([]);
    expect(floor.run.storyTime).toBe('');
  });
});
