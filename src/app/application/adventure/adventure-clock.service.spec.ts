import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { HOUR_S, readRunTime, RUN_DAWN_S, writeRunTime } from '@axe/domain/adventure/run-time';
import { DEFAULT_GAME_CLOCK, writeGameClock } from '@axe/domain/game-clock/game-clock';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('AdventureClockService', () => {
  let clock: AdventureClockService;
  let boards: AdventureBoardService;
  let store: ObjectStore;
  let said: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    store = TestBed.inject(ObjectStore);
    clock = TestBed.inject(AdventureClockService);
    boards = TestBed.inject(AdventureBoardService);
    clock.draw = () => 0.5;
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
    expect(clock.fallen(boardOf(floor))).toHaveLength(1);
    expect(clock.fallen(boardOf(floor))).toEqual([]);
    expect(readRunTime(floor.run.storyTime).wakes).toEqual({ [down.sceneKey]: RUN_DAWN_S + 3 * HOUR_S });

    clock.pass(boardOf(floor), 2 * HOUR_S);
    expect(Number(rulesFieldOf(down, 'hp')!.currentValue)).toBe(0);
    clock.pass(boardOf(floor), HOUR_S);
    expect([Number(rulesFieldOf(down, 'hp')!.currentValue), down.downed]).toEqual([1, '']);
    expect(said).toEqual(['bが目を覚ましました（HP 1）']);
    expect(readRunTime(floor.run.storyTime)).toEqual({ now: RUN_DAWN_S + 3 * HOUR_S, wakes: {} });
  });

  it('forgets when one would have come round who has been brought up before', async () => {
    const floor = await floorOf(['ab...']);
    floor.run.storyTime = writeRunTime({ now: RUN_DAWN_S, wakes: { [floor.piece('b').sceneKey]: RUN_DAWN_S + 60 } });
    clock.pass(boardOf(floor), 10);
    expect(readRunTime(floor.run.storyTime).wakes).toEqual({});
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
