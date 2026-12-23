import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureDeskService, LOOK_MS } from '@axe/application/adventure/adventure-desk.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { AdventureTallyService } from '@axe/application/adventure/adventure-tally.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { LAST_FLOOR } from '@axe/domain/adventure/adventure-zone';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { escapedOf, keepFighters } from '@axe/domain/adventure/run-board';
import { readFightersKept, readRunBands } from '@axe/domain/adventure/run-records';
import { HOUR_S } from '@axe/domain/adventure/run-time';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { markProtocols } from '@axe/domain/peer/protocol-marks';
import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import { hurt } from '@axe/domain/rules5e/harm';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('a vampire that gets away as mist', () => {
  let boards: AdventureBoardService;
  let fights: AdventureFightService;
  let clock: AdventureClockService;
  let store: ObjectStore;
  let said: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    store = TestBed.inject(ObjectStore);
    boards = TestBed.inject(AdventureBoardService);
    fights = TestBed.inject(AdventureFightService);
    clock = TestBed.inject(AdventureClockService);
    fights.draw = clock.draw = () => 0.5;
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

  /** A floor with a vampire on it whose resting place is at a cell, the keeper of the floor. */
  async function laid(rows: readonly string[], rests: number): Promise<LittleFloor> {
    const floor = littleFloor(rows, 'vampire');
    await boards.prepare(floor.run);
    floor.run.bands = JSON.stringify(readRunBands(floor.run.bands).map((band) => ({ ...band, boss: band.id === 'G' })));
    const { sceneKey } = floor.piece('G');
    const kept = readFightersKept(floor.run.fighters);
    floor.run.fighters = JSON.stringify({ ...kept, [sceneKey]: { ...kept[sceneKey], rests } });
    return floor;
  }

  const boardOf = ({ run }: LittleFloor) => boards.read(run)!;
  const vampireOf = (floor: LittleFloor): Fighter =>
    boardOf(floor).cast.find(({ mark }) => mark === floor.piece('G').sceneKey)!.fighter;

  /** Has the vampire dealt more than it has left, as somebody of the party strikes it down. */
  function strike(floor: LittleFloor): readonly Beat[] {
    const { battle, run } = boardOf(floor);
    const foe = battle.fighters.find(({ id }) => id === floor.piece('G').sceneKey)!;
    const thrown = { sides: 0, faces: [], plus: 400, total: 400 };
    const dealt = [{ type: 'force' as const, amount: 400, thrown }];
    const beats = hurt(battle, foe, dealt, { by: floor.piece('a').sceneKey, name: 'x' }, () => 0.5);
    keepFighters(run, battle.fighters);
    rulesFieldOf(floor.piece('G'), 'hp')!.currentValue = 0;
    return beats;
  }

  /** Has the party win a fight in which the vampire got away. */
  function won(floor: LittleFloor): void {
    fights.begin(floor.run, ['G']);
    expect(strike(floor)).toContainEqual(expect.objectContaining({ is: 'escapes', as: 'away' }));
    expect([...escapedOf(floor.run)]).toEqual([floor.piece('G').sceneKey]);
    fights.finish(floor.run, 'party');
  }

  const HALL = ['a.........................G'];
  const FAR = HALL[0].length - 1;

  it('is neither beaten nor worth anything as the fight is won, the floor kept by it still', async () => {
    const floor = await laid(HALL, 3);
    floor.run.floor = LAST_FLOOR;
    won(floor);
    expect(readRunBands(floor.run.bands)).toMatchObject([{ id: 'G', fled: true, roused: false, boss: true }]);
    expect([Number(floor.run.xp), floor.run.end, floor.run.fight]).toEqual([0, null, '']);
    expect(TestBed.inject(AdventureTallyService).now(floor.run)).toMatchObject({ foes: 0, bosses: 0 });
    expect(said.join('\n')).toContain('戦闘に勝ちました');
    expect(said.join('\n')).not.toContain('経験点');
  });

  it('comes to its resting place with the time that goes by, and has a hit point an hour after that', async () => {
    const floor = await laid(HALL, 3);
    won(floor);
    expect(vampireOf(floor)).toMatchObject({ shift: 'mist', hp: 0 });

    clock.pass(boardOf(floor), 600);
    expect(floor.standing(floor.piece('G'))).toEqual([3, 0]);
    expect(vampireOf(floor)).toMatchObject({ hp: 0, escaped: { lain: expect.any(Number) } });
    expect(vampireOf(floor).shift).toBeUndefined();

    clock.pass(boardOf(floor), HOUR_S);
    expect(vampireOf(floor)).toMatchObject({ hp: 1 });
    expect(vampireOf(floor).escaped).toBeUndefined();
    expect(vampireOf(floor).dead).toBeFalsy();
    expect(escapedOf(floor.run).size).toBe(0);
    fights.settleFled(floor.run);
    expect(readRunBands(floor.run.bands)[0]).toMatchObject({ fled: true });
    expect(readRunBands(floor.run.bands)[0].stung).toBeFalsy();
  });

  it('is told of as it comes to its resting place in sight of the party alone', async () => {
    const toldOf = async (isSeen: boolean): Promise<string> => {
      const floor = await laid(HALL, 3);
      won(floor);
      said = [];
      const isKnown = vi.spyOn(boards, 'isKnown').mockReturnValue(isSeen);
      clock.pass(boardOf(floor), 600);
      isKnown.mockRestore();
      expect(vampireOf(floor).escaped).toMatchObject({ lain: expect.any(Number) });
      return said.join('\n');
    };
    expect(await toldOf(false)).toBe('');
    expect(await toldOf(true)).toContain('休む場所');
  });

  it('is worth nothing yet as it gets away with no fight on', async () => {
    const floor = await laid(HALL, 3);
    strike(floor);
    fights.harmed(floor.run, ['G']);
    expect([Number(floor.run.xp), readRunBands(floor.run.bands).map(({ id }) => id)]).toEqual([0, ['G']]);
  });

  it('goes unheard of by the party where it is out of their sight, till it is destroyed', async () => {
    const shut = await laid(['a.G######', '....#...#', '....#...#', '#########'], 9 + 6);
    won(shut);
    said = [];
    const isKnown = vi.spyOn(boards, 'isKnown').mockReturnValue(false);
    clock.pass(boardOf(shut), 600);
    expect(said).toEqual([]);

    clock.pass(boardOf(shut), 2 * HOUR_S);
    expect(readFightersKept(shut.run.fighters)[shut.piece('G').sceneKey].dead).toBe(true);
    expect(shut.piece('G').location.name).toBe('graveyard');
    expect(said.join('\n')).toContain('休む場所に戻れないまま、時間が尽きた');
    isKnown.mockRestore();
  });

  it('is beaten once it is destroyed, worth what it is then, and the last floor is won with it', async () => {
    const floor = await laid(['a.G######', '....#...#', '....#...#', '#########'], 9 + 6);
    floor.run.floor = LAST_FLOOR;
    won(floor);
    fights.settleFled(floor.run);
    expect([Number(floor.run.xp), floor.run.end]).toEqual([0, null]);

    clock.pass(boardOf(floor), 2 * HOUR_S);
    fights.settleFled(floor.run);
    expect([Number(floor.run.xp), floor.run.end]).toEqual([10_000, 'won']);
    expect(readRunBands(floor.run.bands)[0].fled).toBeUndefined();
    fights.settleFled(floor.run);
    expect(Number(floor.run.xp)).toBe(10_000);
  });

  it('is found to be beaten as the seat that runs the adventure looks the floor over', async () => {
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    markProtocols(PeerCursor.myCursor);
    const floor = await laid(['a.G######', '....#...#', '....#...#', '#########'], 9 + 6);
    won(floor);
    TestBed.inject(AdventureSeatService).claim(floor.run);
    clock.pass(boardOf(floor), 2 * HOUR_S);
    expect(Number(floor.run.xp)).toBe(0);
    vi.useFakeTimers();
    TestBed.inject(AdventureDeskService);
    for (let turn = 0; turn < 3; turn++) {
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(LOOK_MS);
    }
    expect(Number(floor.run.xp)).toBe(10_000);
  });

  it('is there to be come upon where it lies helpless in its resting place, and beaten there', async () => {
    const floor = await laid(HALL, 3);
    won(floor);
    clock.pass(boardOf(floor), 600);
    const board = boardOf(floor);
    const seen = { ...board, seen: new Set([floor.piece('G').sceneKey]) };
    expect(TestBed.inject(AdventureLookoutService).unaware(seen)).toMatchObject([{ id: 'G' }]);

    fights.begin(floor.run, ['G']);
    expect(floor.run.fight).not.toBe('');
    const now = strike(floor);
    expect(now).toContainEqual(expect.objectContaining({ is: 'dead' }));
    fights.finish(floor.run, 'party');
    expect(Number(floor.run.xp)).toBe(10_000);
  });

  it('has where it stands as a fight begins for its resting place, where none is kept for it', async () => {
    const floor = littleFloor(HALL, 'vampire');
    await boards.prepare(floor.run);
    fights.begin(floor.run, ['G']);
    expect(vampireOf(floor).rests).toBe(FAR);
    expect(strike(floor)).not.toContainEqual(expect.objectContaining({ is: 'escapes' }));
  });
});
