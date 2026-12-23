import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { readRunCamp, writeRunCamp } from '@axe/domain/adventure/run-camp';
import { readRunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { changeRunOptions, readFightersKept, readRunStanding } from '@axe/domain/adventure/run-records';
import { DAY_S, HOUR_S, readRunTime, ROUND_S, RUN_DAWN_S, writeRunTime } from '@axe/domain/adventure/run-time';
import { DEFAULT_GAME_CLOCK, writeGameClock } from '@axe/domain/game-clock/game-clock';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { EffectOn } from '@axe/domain/rules5e/battle';
import { FRESH_LARDER } from '@axe/domain/rules5e/fare';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor, spendInspiration } from '@axe/testing/adventure-room';
import { rolls } from '@axe/testing/rules5e-fights';

describe('AdventureClockService', () => {
  let clock: AdventureClockService;
  let boards: AdventureBoardService;
  let store: ObjectStore;
  let deeds: AdventureDeedsService;
  let said: string[];
  let harmed: (readonly string[])[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    store = TestBed.inject(ObjectStore);
    clock = TestBed.inject(AdventureClockService);
    boards = TestBed.inject(AdventureBoardService);
    clock.draw = () => 0.5;
    harmed = [];
    deeds = TestBed.inject(AdventureDeedsService);
    deeds.handle('harmed', (_, { bands }) => harmed.push(bands));
    said = [];
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
      return null;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    Config.instance.gameClock = DEFAULT_GAME_CLOCK;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function floorOf(rows: readonly string[]): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    await boards.prepare(floor.run);
    return floor;
  }

  const boardOf = ({ run }: LittleFloor) => boards.read(run)!;
  const moveTo = (floor: LittleFloor, letter: string, x: number) => {
    const piece = floor.piece(letter);
    piece.location = { ...piece.location, x: x * 50 };
  };
  /** Has the fallen of a floor seen to, and answers what the room is told of it. */
  const seeToFallen = ({ run }: LittleFloor): string[] => {
    said = [];
    deeds.do(run, { is: 'fallen' });
    return said;
  };

  it('has the party eat and drink of what it carries at the end of a day, where that is seen to', async () => {
    const floor = await floorOf(['ab']);
    const { run } = floor;
    const goods = { rations: 5, waterskin: 2 };
    run.pouch = writeRunPouch({ ...readRunPouch(''), goods });
    const goBy = (seconds: number): void => {
      said = [];
      clock.pass(boardOf(floor), seconds);
    };
    goBy(DAY_S);
    expect([readRunPouch(run.pouch).goods, said]).toEqual([goods, []]);

    run.camp = writeRunCamp({ watches: { a: 1 }, larder: FRESH_LARDER });
    goBy(DAY_S);
    expect(readRunPouch(run.pouch).goods).toEqual({ rations: 3, waterskin: 2 });
    expect(readRunCamp(run.camp)).toEqual({ watches: { a: 1 }, larder: { opened: 0, water: 8 } });
    expect(said).toEqual(['食事：食料2日分を食べ、近くの水を飲んで水袋も満たした。残りは食料3日分']);

    run.options = changeRunOptions(run.options, { supplies: false });
    goBy(DAY_S);
    expect([readRunPouch(run.pouch).goods?.['rations'], said]).toEqual([3, []]);
  });

  it('has no harm of the place borne under a roof, and that of the country where they are abroad in it', async () => {
    const floor = await floorOf(['ab']);
    const { run } = floor;
    run.options = changeRunOptions(run.options, { climate: 'cold' });
    const tired = (away?: 'lodged' | 'abroad'): boolean[] => {
      run.fighters = '';
      spendInspiration(floor);
      clock.draw = () => 0;
      clock.pass(boardOf(floor), HOUR_S, { away });
      return boardOf(floor).cast.map(({ fighter }) =>
        fighter.effects.some(({ condition }) => condition === 'exhaustion')
      );
    };
    expect([tired(), tired('lodged'), tired('abroad')]).toEqual([
      [true, true],
      [false, false],
      [true, true],
    ]);
  });

  it('has each whole day of a long time end in something, told with the rest of it', async () => {
    const floor = await floorOf(['ab']);
    const begun: number[] = [];
    const board = boardOf(floor);
    clock.pass(board, 2 * DAY_S + HOUR_S, {}, () => {
      begun.push(1);
      const [{ id: who }] = board.battle.fighters;
      return [{ is: 'beholds', who, name: 'apparition', at: 0, whom: [who] }];
    });
    expect(begun).toHaveLength(2);
    expect(said.join('').match(/棺から現れた幻影を目の当たりにした/g)).toHaveLength(2);
  });

  it('has the party tire of the hours it walks past the eighth in a day, till a long rest', async () => {
    const floor = await floorOf(['ab' + '.'.repeat(70)]);
    const { run } = floor;
    spendInspiration(floor);
    clock.draw = () => 0;
    const marched = 9 * HOUR_S - 30;
    run.camp = writeRunCamp({ watches: {}, march: { began: RUN_DAWN_S, walked: marched } });
    clock.walked(boardOf(floor));
    moveTo(floor, 'a', 60);
    moveTo(floor, 'b', 61);
    clock.walked(boardOf(floor));
    const worn = () =>
      boardOf(floor).cast.map(({ fighter }) => fighter.effects.some(({ condition }) => condition === 'exhaustion'));
    expect(worn()).toEqual([true, true]);
    expect(said.join('')).toContain('難易度11');
    expect(readRunCamp(run.camp).march).toEqual({ began: RUN_DAWN_S, walked: marched + 60 });
    clock.rested(run, RUN_DAWN_S);
    expect(readRunCamp(run.camp).march).toBeUndefined();
  });

  it('has one of the folk lying dead rise once its time has come, in place of the body, as a foe under nobody', async () => {
    const floor = littleFloor(['a....G'], 'bandit');
    await boards.prepare(floor.run);
    const slain = floor.piece('G');
    slain.setLocation('graveyard');
    const waking = { as: 'shadow', by: 'long-gone', name: 'Draining Swipe', after: 2 * HOUR_S };
    floor.run.fighters = JSON.stringify({ [slain.sceneKey]: { dead: true, waking } });
    clock.pass(boardOf(floor), HOUR_S);
    expect(readFightersKept(floor.run.fighters)[slain.sceneKey]).toMatchObject({ waking: { after: HOUR_S } });
    clock.pass(boardOf(floor), HOUR_S);
    const shades = boardOf(floor).cast.filter(({ fighter }) => fighter.creature.id === 'shadow');
    expect(shades.map(({ band, fighter }) => [band?.roused, fighter.side, fighter.at])).toEqual([[false, 'foes', 5]]);
    expect(readFightersKept(floor.run.fighters)[slain.sceneKey]).toMatchObject({ dead: true, risen: 'body' });
    clock.pass(boardOf(floor), 24 * HOUR_S);
    expect(boardOf(floor).cast.filter(({ fighter }) => fighter.creature.id === 'shadow')).toHaveLength(1);
  });

  it('has the time the one who went furthest took to walk go by, at their pace, and none in a fight', async () => {
    const floor = await floorOf(['ab' + '.'.repeat(70)]);
    clock.walked(boardOf(floor));
    moveTo(floor, 'a', 60);
    moveTo(floor, 'b', 61);
    clock.walked(boardOf(floor));
    expect(readRunTime(floor.run.storyTime).now).toBe(RUN_DAWN_S + 60);

    const kept = JSON.parse(floor.run.fighters || '{}') as Record<string, unknown>;
    floor.run.fighters = JSON.stringify({ ...kept, [floor.piece('b').sceneKey]: { hidden: 10, crept: 10 } });
    moveTo(floor, 'a', 20);
    moveTo(floor, 'b', 21);
    clock.walked(boardOf(floor));
    expect(readRunTime(floor.run.storyTime).now).toBe(RUN_DAWN_S + 60 + 60);
  });

  it('has a party with more on them than they can carry drag it along, five feet a round', async () => {
    const floor = await floorOf(['ab' + '.'.repeat(70)]);
    floor.run.pouch = writeRunPouch({ gold: 0, items: {}, worn: {}, goods: { chain: 45 } });
    clock.walked(boardOf(floor));
    moveTo(floor, 'a', 60);
    clock.walked(boardOf(floor));
    expect(readRunTime(floor.run.storyTime).now).toBe(RUN_DAWN_S + 360);
  });

  it('has what spells have left go on with the time, and hurt whoever walks into it and a band it comes over', async () => {
    const floor = await floorOf(['a' + '.'.repeat(30) + 'G']);
    const { run } = floor;
    const from = floor.piece('a').sceneKey;
    const left = { spell: 'spike-growth', from, cells: [9, 10, 11], level: 2, dc: 13, bonus: 0, plus: 0, turns: 100 };
    run.standing = JSON.stringify([left]);
    spendInspiration(floor);
    const hp = () => Number(rulesFieldOf(floor.piece('a'), 'hp')!.currentValue);
    const was = hp();
    clock.walked(boardOf(floor));
    moveTo(floor, 'a', 10);
    clock.walked(boardOf(floor));
    expect(harmed).toEqual([]);
    expect(hp()).toBeLessThan(was);
    const [{ turns }] = readRunStanding(run.standing);
    expect(turns).toBeCloseTo(100 - 50 / 5 / 6, 0);

    const about = { ...left, spell: 'spirit-guardians', cells: undefined, level: 3 };
    run.standing = JSON.stringify([about]);
    moveTo(floor, 'a', 29);
    clock.walked(boardOf(floor));
    expect(harmed).toEqual([['G']]);
    clock.pass(boardOf(floor), 700);
    expect(run.standing).toBe('');
  });

  it('has what spells have left hurt a foe that walks into it, in no time of the party’s', async () => {
    const floor = await floorOf(['a' + '.'.repeat(30) + 'G']);
    const { run } = floor;
    const from = floor.piece('a').sceneKey;
    const left = { spell: 'spike-growth', from, cells: [19, 20, 21], level: 2, dc: 13, bonus: 0, plus: 0, turns: 100 };
    run.standing = JSON.stringify([left]);
    spendInspiration(floor);
    clock.walked(boardOf(floor));
    moveTo(floor, 'G', 25);
    clock.walked(boardOf(floor));
    expect(harmed).toEqual([]);
    moveTo(floor, 'G', 21);
    clock.walked(boardOf(floor));
    expect(harmed).toEqual([['G']]);
    expect([run.storyTime, readRunStanding(run.standing)[0].turns]).toEqual(['', 100]);
  });

  it('counts no walk across floors, nor one it did not see begin', async () => {
    const floor = await floorOf(['ab' + '.'.repeat(70)]);
    moveTo(floor, 'a', 60);
    clock.walked(boardOf(floor));
    expect(floor.run.storyTime).toBe('');
    floor.run.floor = 2;
    moveTo(floor, 'a', 2);
    clock.walked(boardOf(floor));
    expect(floor.run.storyTime).toBe('');
  });

  it('rolls once for when one who lies fallen comes round, and gets them up with a hit point on time', async () => {
    const floor = await floorOf(['ab...']);
    const down = floor.piece('b');
    rulesFieldOf(down, 'hp')!.currentValue = 0;
    down.downed = '1';
    floor.run.fighters = JSON.stringify({ [down.sceneKey]: { steady: true } });
    expect(seeToFallen(floor)).toHaveLength(1);
    expect(seeToFallen(floor)).toEqual([]);
    expect(readRunTime(floor.run.storyTime).wakes).toEqual({ [down.sceneKey]: RUN_DAWN_S + 3 * HOUR_S });

    clock.pass(boardOf(floor), 2 * HOUR_S);
    expect(Number(rulesFieldOf(down, 'hp')!.currentValue)).toBe(0);
    clock.pass(boardOf(floor), HOUR_S);
    expect([Number(rulesFieldOf(down, 'hp')!.currentValue), down.downed]).toEqual([1, '']);
    expect(said).toEqual(['bが目を覚ましました（HP 1）']);
    expect(readRunTime(floor.run.storyTime)).toEqual({ now: RUN_DAWN_S + 3 * HOUR_S, wakes: {} });
  });

  it('has the rest see to one who lies dying with no fight on, before that one has a time to come round by', async () => {
    const floor = await floorOf(['ab...']);
    const { sceneKey } = floor.piece('b');
    rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 0;
    for (const letter of ['a', 'b']) spendInspiration(floor, letter);
    clock.draw = rolls([2, 20], [3, 20], [12, 20], [1, 4]);
    expect(seeToFallen(floor).at(-1)).toContain('b');
    expect(boardOf(floor).cast.find(({ mark }) => mark === sceneKey)!.fighter).toMatchObject({ steady: true, hp: 0 });
    const now = RUN_DAWN_S + 2 * ROUND_S;
    expect(readRunTime(floor.run.storyTime)).toEqual({ now, wakes: { [sceneKey]: RUN_DAWN_S + HOUR_S } });
    expect(seeToFallen(floor)).toEqual([]);
  });

  it('has one who lies dying alone go on with death saves, the adventure lost where they fail', async () => {
    const floor = await floorOf(['a....']);
    rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 0;
    spendInspiration(floor);
    clock.draw = rolls([2, 20], [3, 20], [1, 20]);
    seeToFallen(floor);
    expect(readFightersKept(floor.run.fighters)[floor.piece('a').sceneKey].dead).toBe(true);
    expect([floor.run.end, readRunTime(floor.run.storyTime).wakes]).toEqual(['lost', {}]);
  });

  it('forgets when one would have come round who has been brought up before', async () => {
    const floor = await floorOf(['ab...']);
    floor.run.storyTime = writeRunTime({ now: RUN_DAWN_S, wakes: { [floor.piece('b').sceneKey]: RUN_DAWN_S + 60 } });
    clock.pass(boardOf(floor), 10);
    expect(readRunTime(floor.run.storyTime).wakes).toEqual({});
  });

  it('wastes away those of the party day by day, and has the adventure lost with the last of them dead of it', async () => {
    const floor = await floorOf(['ab...']);
    const [one, two] = ['a', 'b'].map((letter) => floor.piece(letter).sceneKey);
    const rot = (dice: string) => ({
      effects: [{ name: 'Rotting Fist', from: 'x', until: 'cured', ails: 'curse', wastes: { at: 'day', dice } }],
    });
    floor.run.fighters = JSON.stringify({ [one]: rot('1d4'), [two]: rot('20d10') });
    clock.pass(boardOf(floor), 24 * HOUR_S);
    const kept = readFightersKept(floor.run.fighters);
    expect([kept[one].sapped?.[0].amount, kept[one].dead, kept[two].dead, floor.run.isLost]).toEqual([
      3,
      undefined,
      true,
      false,
    ]);
    floor.run.fighters = JSON.stringify({ [one]: rot('20d10'), [two]: { dead: true } });
    clock.pass(boardOf(floor), 24 * HOUR_S);
    expect(floor.run.isLost).toBe(true);
  });

  it('has the party know whomever they come to see up close as they walk, and keeps that', async () => {
    const floor = await floorOf(['a........G']);
    const met = () => readFightersKept(floor.run.fighters)[floor.piece('a').sceneKey]?.met;
    clock.walked(boardOf(floor));
    expect(met()).toBeUndefined();
    moveTo(floor, 'a', 3);
    clock.walked(boardOf(floor));
    expect(met()).toEqual({ kinds: ['goblin-warrior'], ones: [floor.piece('G').sceneKey] });
  });

  describe('a party none of whom can do anything', () => {
    const laid = async (a: Partial<EffectOn>[], b: Partial<EffectOn>[]) => {
      const floor = await floorOf(['ab...']);
      const kept = (effects: Partial<EffectOn>[]) => ({
        effects: effects.map((one) => ({ name: 'x', from: 'y', ...one })),
      });
      const [one, two] = ['a', 'b'].map((letter) => floor.piece(letter).sceneKey);
      floor.run.fighters = JSON.stringify({ [one]: kept(a), [two]: kept(b) });
      return floor;
    };
    const waited = ({ run }: LittleFloor) => readRunTime(run.storyTime).now - RUN_DAWN_S;
    const say = (lines: string[] | null) => lines?.map((one) => decodeI18nMessage(one, TestBed.inject(TRANSLATE_FN)));

    it('waits for nothing where one of them can', async () => {
      const floor = await laid([{ condition: 'petrified', until: 'cured' }], [{ condition: 'poisoned', turns: 600 }]);
      expect([clock.awaitAble(boardOf(floor)), waited(floor)]).toEqual([[], 0]);
    });

    it('waits till the first of them can again, all that keeps that one from it being over', async () => {
      const floor = await laid(
        [{ condition: 'petrified', turns: 14400 }],
        [
          { condition: 'paralyzed', turns: 10 },
          { condition: 'poisoned', turns: 100 },
          { condition: 'unconscious', while: 'poisoned' },
        ]
      );
      expect(say(clock.awaitAble(boardOf(floor)))).toEqual(['誰も動けないまま10分が過ぎました']);
      expect(waited(floor)).toBe(600);
      expect(clock.awaitAble(boardOf(floor))).toEqual([]);
      const kept = JSON.parse(floor.run.fighters) as Record<string, { effects?: EffectOn[] }>;
      expect(kept[floor.piece('a').sceneKey].effects![0].turns).toBe(14300);
      expect(kept[floor.piece('b').sceneKey].effects).toBeUndefined();
    });

    it('waits for one who lies fallen to come round, and tells of hours', async () => {
      const floor = await laid([{ condition: 'petrified', until: 'cured' }], []);
      floor.run.storyTime = writeRunTime({
        now: RUN_DAWN_S,
        wakes: { [floor.piece('b').sceneKey]: RUN_DAWN_S + 3 * HOUR_S },
      });
      const board = boardOf(floor);
      Object.assign(board.cast.find(({ piece }) => piece === floor.piece('b'))!.fighter, { hp: 0, steady: true });
      expect(say(clock.awaitAble(board))).toEqual(['誰も動けないまま3時間が過ぎました']);
      expect(waited(floor)).toBe(3 * HOUR_S);
    });

    it('waits for ever for one who regains no hit points as it lies fallen, which never comes round', async () => {
      const floor = await laid([{ condition: 'petrified', until: 'cured' }], [{ boon: { unhealed: true } }]);
      const { sceneKey } = floor.piece('b');
      const kept = JSON.parse(floor.run.fighters) as Record<string, object>;
      floor.run.fighters = JSON.stringify({ ...kept, [sceneKey]: { ...kept[sceneKey], steady: true } });
      rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 0;
      expect(seeToFallen(floor)).toEqual([]);
      expect([clock.awaitAble(boardOf(floor)), waited(floor)]).toEqual([null, 0]);
    });

    it('waits till the will of one of them is its own again', async () => {
      const floor = await laid(
        [{ condition: 'petrified', until: 'cured' }],
        [{ condition: 'charmed', sways: true, turns: 20 }]
      );
      expect(say(clock.awaitAble(boardOf(floor)))).toEqual(['誰も動けないまま2分が過ぎました']);
    });

    it('waits for one miles off to walk back, and not for one who has gone to another plane for good', async () => {
      const off = (more: Partial<EffectOn>): Partial<EffectOn> => ({ name: 'gone', from: 'y', ...more });
      const floor = await laid([off({ until: 'cured', turns: 1200 })], [{ condition: 'petrified', until: 'cured' }]);
      const [a, b] = ['a', 'b'].map((letter) => floor.piece(letter).sceneKey);
      const kept = JSON.parse(floor.run.fighters);
      floor.run.fighters = JSON.stringify({ ...kept, [a]: { ...kept[a], gone: true } });
      expect(clock.isAwayAwhile(boardOf(floor))).toBe(true);
      expect(say(clock.awaitAble(boardOf(floor)))).toEqual(['誰も動けないまま2時間が過ぎました']);
      expect(readFightersKept(floor.run.fighters)[a]?.gone).toBeUndefined();

      floor.run.fighters = JSON.stringify({ [a]: { effects: [off({})], gone: true }, [b]: kept[b] });
      expect(clock.isAwayAwhile(boardOf(floor))).toBe(false);
      expect(clock.awaitAble(boardOf(floor))).toBeNull();
    });

    it('waits for ever where none of them ever will, whoever has died left out', async () => {
      const floor = await laid([{ condition: 'petrified', until: 'cured' }], []);
      const board = boardOf(floor);
      board.cast.find(({ piece }) => piece === floor.piece('b'))!.fighter.dead = true;
      expect([clock.awaitAble(board), waited(floor)]).toEqual([null, 0]);
    });
  });

  it('has the plague be fought off at each dawn, and counts the hours one does nothing but rest against it', async () => {
    const floor = await floorOf(['ab...']);
    const { sceneKey } = floor.piece('a');
    const plague = { name: 'Sewer Plague', from: sceneKey, until: 'cured', ails: 'disease' };
    const effects = [
      { ...plague, sick: { id: 'sewer-plague', newer: true } },
      { name: 'Sewer Plague', from: sceneKey, until: 'cured', condition: 'exhaustion', while: 'ailing' },
    ];
    floor.run.fighters = JSON.stringify({ [sceneKey]: { effects } });
    const ails = () => readFightersKept(floor.run.fighters)[sceneKey]?.effects ?? [];
    const quiet = () => ails().find(({ sick }) => sick)?.sick?.quiet;
    const worn = () => ails().filter(({ condition }) => condition === 'exhaustion').length;
    clock.draw = () => 0.1;

    clock.pass(boardOf(floor), 8 * HOUR_S, { rests: true });
    expect(quiet()).toBe((8 * HOUR_S) / ROUND_S);
    clock.pass(boardOf(floor), 2 * HOUR_S);
    expect([quiet(), worn()]).toEqual([undefined, 1]);

    clock.pass(boardOf(floor), 24 * HOUR_S);
    expect(worn()).toBe(2);
    clock.draw = () => 0.95;
    clock.pass(boardOf(floor), 48 * HOUR_S);
    expect(ails()).toEqual([]);
  });

  it('has the room clock tell the hours of the adventure where the adventure took it over, and leaves it alone where not', async () => {
    const floor = await floorOf(['ab...']);
    Config.instance.gameClock = { ...DEFAULT_GAME_CLOCK, day: 5, period: 2, mode: 'periods' };
    clock.pass(boardOf(floor), HOUR_S);
    expect(Config.instance.gameClock).toMatchObject({ day: 5, mode: 'periods' });

    floor.run.before = JSON.stringify({ gameClock: writeGameClock(DEFAULT_GAME_CLOCK) });
    clock.pass(boardOf(floor), 24 * HOUR_S + 30 * 60);
    expect(Config.instance.gameClock).toMatchObject({ day: 2, mode: 'hours', minutes: 9 * 60 + 30, period: 2 });
  });
});
