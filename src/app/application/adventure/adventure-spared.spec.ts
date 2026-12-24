import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { AdventureTallyService } from '@axe/application/adventure/adventure-tally.service';
import { dressFighter } from '@axe/application/adventure/battle-dress';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { keepFighters } from '@axe/domain/adventure/run-board';
import { readFightersKept, readRunBands } from '@axe/domain/adventure/run-records';
import { HOUR_S, readRunTime } from '@axe/domain/adventure/run-time';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { Fighter } from '@axe/domain/rules5e/battle';
import { isUp } from '@axe/domain/rules5e/battle';
import { bring, FALLEN } from '@axe/domain/rules5e/harm';
import { isKnockedOut } from '@axe/domain/rules5e/knocked-out';
import { OUT_COLD } from '@axe/domain/rules5e/knocking-out';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor, spendAllInspiration } from '@axe/testing/adventure-room';

const EDITIONS = ['5.1', '5.2.1'] as const;

describe.each(EDITIONS)('a foe knocked out in place of killed, %s', (edition) => {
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
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  const boardOf = ({ run }: LittleFloor) => boards.read(run)!;
  const foeOf = (floor: LittleFloor): Fighter =>
    boardOf(floor).cast.find(({ mark }) => mark === floor.piece('G').sceneKey)!.fighter;
  const hpOf = (floor: LittleFloor): number => Number(rulesFieldOf(floor.piece('G'), 'hp')!.currentValue);

  /** A fight won with the only foe in it knocked out. */
  async function won(): Promise<LittleFloor> {
    const floor = littleFloor(['ab.G...................'], 'ogre');
    floor.run.edition = edition;
    spendAllInspiration(floor.run);
    await boards.prepare(floor.run);
    fights.begin(floor.run, ['G']);
    const { battle, run } = boardOf(floor);
    const foe = battle.fighters.find(({ id }) => id === floor.piece('G').sceneKey)!;
    if (edition === '5.1') {
      Object.assign(foe, { hp: 0, steady: true });
      foe.effects.push({ name: FALLEN, from: foe.id, condition: 'unconscious' });
    } else {
      foe.hp = 1;
      bring(battle, foe, OUT_COLD.given, { name: OUT_COLD.name, by: 'a' });
    }
    keepFighters(run, battle.fighters);
    dressFighter(floor.piece('G'), foe, () => true, boardOf(floor).words);
    fights.finish(run, 'party');
    return floor;
  }

  it('is beaten, worth what it is and counted as felled, and lies there alive', async () => {
    const floor = await won();
    const { sceneKey } = floor.piece('G');
    expect(readRunBands(floor.run.bands)[0]).toMatchObject({ id: 'G', spared: [sceneKey] });
    expect(Number(floor.run.xp)).toBeGreaterThan(0);
    expect(TestBed.inject(AdventureTallyService).now(floor.run)).toMatchObject({ foes: 1 });
    expect(foeOf(floor).dead).toBeFalsy();
    fights.settleWoken(boardOf(floor));
    expect(readRunBands(floor.run.bands)).toHaveLength(1);
  });

  it('comes round on time, and is a foe again that notices the party, worth nothing more', async () => {
    const floor = await won();
    const experience = Number(floor.run.xp);
    TestBed.inject(AdventureDeedsService).do(floor.run, { is: 'fallen' });
    said = [];
    clock.pass(boardOf(floor), HOUR_S / 2);
    expect(isKnockedOut(foeOf(floor)) || !isUp(foeOf(floor))).toBe(true);
    clock.pass(boardOf(floor), 4 * HOUR_S);
    expect([isUp(foeOf(floor)), isKnockedOut(foeOf(floor)), hpOf(floor) > 0]).toEqual([true, false, true]);
    expect(hpOf(floor) > 1).toBe(edition !== '5.1');

    fights.settleWoken(boardOf(floor));
    const [band] = readRunBands(floor.run.bands);
    expect(band).toMatchObject({ id: 'G', roused: false, woken: true });
    expect(TestBed.inject(AdventureTallyService).now(floor.run)).toMatchObject({ foes: 1 });
    expect(TestBed.inject(AdventureLookoutService).noticing(boardOf(floor))).toEqual(['G']);
    fights.begin(floor.run, ['G']);
    rulesFieldOf(floor.piece('G'), 'hp')!.currentValue = 0;
    fights.finish(floor.run, 'party');
    expect(Number(floor.run.xp)).toBe(experience);
    expect(readFightersKept(floor.run.fighters)[floor.piece('G').sceneKey]).toBeDefined();
    expect(TestBed.inject(AdventureTallyService).now(floor.run)).toMatchObject({ foes: 1 });
  });

  it.each(['leave', 'desist'] as const)(
    'is a foe again a day after it was talked out of the fight, to %s',
    async (to) => {
      const floor = littleFloor(['ab.G...................'], 'ogre');
      floor.run.edition = edition;
      spendAllInspiration(floor.run);
      await boards.prepare(floor.run);
      fights.begin(floor.run, ['G']);
      const { battle, run } = boardOf(floor);
      const foe = battle.fighters.find(({ id }) => id === floor.piece('G').sceneKey)!;
      foe.effects.push({ name: 'Influence', from: floor.piece('a').sceneKey, turns: 14400, boon: { obeys: to } });
      keepFighters(run, battle.fighters);
      fights.finish(run, 'party');
      expect(readRunBands(run.bands)[0]).toMatchObject({ id: 'G', spared: [foe.id] });
      expect(TestBed.inject(AdventureTallyService).now(run)).toMatchObject({ foes: 1 });
      expect(foeOf(floor).gone === true).toBe(to === 'leave');
      fights.settleWoken(boardOf(floor));
      expect(readRunBands(run.bands)[0].woken).toBeUndefined();

      clock.pass(boardOf(floor), 24 * HOUR_S);
      expect([foeOf(floor).gone === true, foeOf(floor).effects]).toEqual([false, []]);
      fights.settleWoken(boardOf(floor));
      expect(readRunBands(run.bands)[0]).toMatchObject({ id: 'G', roused: false, woken: true });
    }
  );

  it('has the time it comes round by written down by the older rules alone, and the room told of none of the hours', async () => {
    const floor = await won();
    said = [];
    TestBed.inject(AdventureDeedsService).do(floor.run, { is: 'fallen' });
    expect(said).toEqual([]);
    const { wakes } = readRunTime(floor.run.storyTime);
    expect(Object.keys(wakes)).toEqual(edition === '5.1' ? [floor.piece('G').sceneKey] : []);
  });
});
