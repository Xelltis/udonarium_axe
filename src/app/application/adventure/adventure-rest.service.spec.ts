import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureRestService } from '@axe/application/adventure/adventure-rest.service';
import { AdventureRollsService } from '@axe/application/adventure/adventure-rolls.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { readFightersKept, readRunBands, readRunFight, type RunBand } from '@axe/domain/adventure/run-records';
import { HOUR_S, readRunTime } from '@axe/domain/adventure/run-time';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { createDefaultEffectPresets } from '@axe/domain/effect/builtin-effect-presets';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('AdventureRestService', () => {
  let rests: AdventureRestService;
  let store: ObjectStore;
  let said: string[];
  let draws: number[];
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

  async function worn(rows = ['abc..#G']): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const [hurt, down] = ['a', 'b'].map(floor.piece);
    rulesFieldOf(hurt, 'hp')!.currentValue = 5;
    rulesFieldOf(down, 'hp')!.currentValue = 0;
    down.downed = '1';
    floor.run.fighters = JSON.stringify({ [hurt.sceneKey]: { used: { 'Second Wind': 2 } } });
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
    expect(readFightersKept(floor.run.fighters)[hurt.sceneKey]).toEqual({ used: { hitDice: 1, 'Second Wind': 1 } });
    expect(readRunTime(floor.run.storyTime)).toEqual({ now: 9 * HOUR_S, wakes: { [down.sceneKey]: 11 * HOUR_S } });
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
    expect(readFightersKept(floor.run.fighters)[hurt.sceneKey]).toEqual({});
    expect(readRunTime(floor.run.storyTime)).toEqual({
      now: 16 * HOUR_S,
      longBegan: 8 * HOUR_S,
      longEnded: 16 * HOUR_S,
      wakes: {},
    });
  });

  it('waits out the hours before the next long rest may be had, resting as it waits', async () => {
    const floor = await worn();
    rest(floor, 'longRest');
    rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 1;
    said = [];
    expect(rests.waitOf(TestBed.inject(AdventureBoardService).read(floor.run)!)).toBe(16 * HOUR_S);
    rest(floor, 'longRest');

    expect(said.at(-1)).toMatch(/^長い休憩が取れるまで16時間待ちました\nうろつく敵の判定は4で/);
    expect(said.at(-1)).toMatch(/2日目 16:00になりました$/);
    expect(hpOf(floor.piece('a'))).toBe(12);
    expect(readRunTime(floor.run.storyTime)).toMatchObject({ longBegan: 32 * HOUR_S, longEnded: 40 * HOUR_S });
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
    expect(readRunTime(floor.run.storyTime)).toEqual({ now: 12.5 * HOUR_S, wakes: {} });
  });

  it('rests as it waits out the hours before a long rest, which tells where the long rest is cut short at once', async () => {
    const floor = await worn(['abc.#..', '....#..', '....#.G', '.......']);
    rest(floor, 'longRest');
    rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 1;
    said = [];
    draws = [0.5, 0.5, 0, 0];
    rest(floor, 'longRest');

    expect(said.join('\n')).toContain('長い休憩が取れるまで16時間待ちました');
    expect(said.join('\n')).toContain('長い休憩は途中で終わり、効果はありませんでした');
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
