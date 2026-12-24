import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventurePartyService } from '@axe/application/adventure/adventure-party.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { AdventureSnareService } from '@axe/application/adventure/adventure-snare.service';
import { AdventureTurnService, HAND_ANSWER } from '@axe/application/adventure/adventure-turn.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { askGoingOn, type RunDeed } from '@axe/domain/adventure/run-asks';
import { readFightersKept, readRunFight } from '@axe/domain/adventure/run-records';
import { HANDLING_S } from '@axe/domain/adventure/run-time';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { markProtocols } from '@axe/domain/peer/protocol-marks';
import { decide, PASS } from '@axe/domain/rules5e/asking';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor, regainInspiration } from '@axe/testing/adventure-room';
import { seedKnowing } from '@axe/testing/wall-casters';

describe('AdventureDeedsService', () => {
  let deeds: AdventureDeedsService;
  let store: ObjectStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    markProtocols(PeerCursor.myCursor);
    store = TestBed.inject(ObjectStore);
    deeds = TestBed.inject(AdventureDeedsService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** A floor whose rules are read, run by the seat under test. */
  async function laid(rows: readonly string[]): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    TestBed.inject(AdventureSeatService).claim(floor.run);
    TestBed.tick();
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    return floor;
  }

  const asked = ({ run }: LittleFloor) => askGoingOn(run);

  function answer({ run }: LittleFloor, pick: string, over: object = {}): Promise<void> {
    const { asked: one, nth } = askGoingOn(run)!;
    const order = { who: one.who, nth, key: HAND_ANSWER, answer: { key: one.key, pick }, ...over };
    return TestBed.inject(AdventureTurnService).obey(run, order, PeerCursor.myCursor);
  }

  describe('one deed after another', () => {
    it('does what one leads to once that is over, and before what was to come already', async () => {
      const { run } = await laid(['a']);
      const done: string[] = [];
      deeds.handle('walk', () => {
        deeds.do(run, { is: 'look' });
        deeds.do(run, { is: 'struggle' });
        done.push('walk');
      });
      deeds.handle('look', () => {
        deeds.do(run, { is: 'broken' });
        done.push('look');
      });
      deeds.handle('broken', () => done.push('broken'));
      deeds.handle('struggle', () => done.push('struggle'));
      deeds.do(run, { is: 'walk', from: {} });
      expect(done).toEqual(['walk', 'look', 'broken', 'struggle']);
    });

    it('does nothing more once the adventure is lost', async () => {
      const { run } = await laid(['a']);
      const done: string[] = [];
      deeds.handle('look', () => {
        run.over = 'lost';
        deeds.do(run, { is: 'broken' });
      });
      deeds.handle('broken', () => done.push('broken'));
      deeds.do(run, { is: 'look' });
      expect(done).toEqual([]);
    });
  });

  describe('somebody asked in the middle of one', () => {
    let floor: LittleFloor;
    let done: unknown[];

    /** Has a look round ask `a` what to do after a draw, and tell what came of it, before something else is seen to. */
    beforeEach(async () => {
      floor = await laid(['ab']);
      done = [];
      TestBed.inject(AdventureTurnService);
      const boards = TestBed.inject(AdventureBoardService);
      const draws = [0.25, 0.5, 0.75];
      deeds.handle('look', (run) => {
        const { battle, cast } = boards.read(run)!;
        const drawn = [deeds.drawing(() => draws.shift()!)()];
        const { fighter } = cast.find(({ piece }) => piece.name === 'a')!;
        const pick = decide(
          battle,
          fighter,
          { is: 'check', who: fighter.id },
          [{ id: 'yes', name: 'Yes' }],
          () => 'self'
        );
        drawn.push(deeds.drawing(() => draws.shift()!)());
        done.push([pick, ...drawn]);
      });
      deeds.handle('broken', () => done.push('broken'));
      deeds.handle('struggle', () => done.push('struggle'));
    });

    it('waits for them with nothing come of it, and goes on from the same draws with what was to follow', async () => {
      deeds.do(floor.run, { is: 'look' });
      deeds.do(floor.run, { is: 'broken' });
      expect(done).toEqual([]);
      expect(asked(floor)).toMatchObject({ doing: { is: 'look' }, then: [{ is: 'broken' }], nth: -1, tape: [0.25] });
      await answer(floor, 'yes');
      expect(done).toEqual([['yes', 0.25, 0.5], 'broken']);
      expect(floor.run.asks).toBe('');
    });

    it('asks nobody who is not there to answer, nor one who acts by itself', async () => {
      floor.piece('a').autoPlay = '1';
      deeds.do(floor.run, { is: 'look' });
      expect(done).toEqual([['self', 0.25, 0.5]]);
    });

    it('goes on by itself once nobody is there any more', async () => {
      deeds.do(floor.run, { is: 'look' });
      await TestBed.inject(AdventureTurnService).play(floor.run);
      expect(done).toEqual([]);
      floor.piece('a').autoPlay = '1';
      await TestBed.inject(AdventureTurnService).play(floor.run);
      expect(done).toEqual([['self', 0.25, 0.5]]);
    });

    it('hears no answer to anything else, nor while the adventure is stopped', async () => {
      deeds.do(floor.run, { is: 'look' });
      await answer(floor, 'yes', { nth: 0 });
      await answer(floor, 'yes', { who: floor.piece('b').sceneKey });
      await answer(floor, 'yes', { answer: { key: 'else', pick: 'yes' } });
      floor.run.paused = '1';
      await answer(floor, 'yes');
      expect(done).toEqual([]);
      floor.run.paused = '';
      await answer(floor, 'yes');
      expect(done).toHaveLength(1);
    });

    it('asks nobody of what is worked out with nobody asked', async () => {
      const look = (run: LittleFloor['run']) => {
        const { battle, cast } = TestBed.inject(AdventureBoardService).read(run)!;
        done.push([battle.asking !== undefined, cast.length]);
      };
      deeds.handle('walk', (run) => {
        deeds.unasked(() => look(run));
        look(run);
        deeds.unasked(() => deeds.unasked(() => undefined));
      });
      deeds.do(floor.run, { is: 'walk', from: {} });
      expect(done).toEqual([
        [false, 2],
        [true, 2],
      ]);
    });

    it('lets what goes wrong in one be heard of, and asks nobody for it', () => {
      deeds.handle('broken', () => {
        throw new Error('it broke');
      });
      expect(() => deeds.do(floor.run, { is: 'broken' })).toThrow('it broke');
      expect(asked(floor)).toBeNull();
    });

    it('hands back what somebody is to do in their turn after it, for the turn to go on with', async () => {
      const { run } = floor;
      const step = { is: 'step', who: floor.piece('a').sceneKey } as const;
      expect(deeds.waits(run, step)).toBe(false);
      deeds.do(run, { is: 'look' });
      expect(deeds.waits(run, step)).toBe(true);
      const ask = asked(floor)!;
      expect(deeds.goOn(run, ask, { key: ask.asked.key, pick: PASS })).toEqual(step);
      expect(done).toEqual([[PASS, 0.25, 0.5]]);
    });
  });

  describe('what the party does while it goes about', () => {
    /** Has `a`, a human rogue, pick the lock beside it, the better of two d20s counting, with the faces there are. */
    async function picks(...faces: number[]): Promise<LittleFloor> {
      const floor = await laid(['a=.']);
      const picks = { people: 'human' };
      regainInspiration(floor);
      floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'rogue', level: 1, seed: 's', picks });
      let at = 0;
      TestBed.inject(AdventureFightService).draw = () => (faces[Math.min(at++, faces.length - 1)] - 0.5) / 20;
      const order = { doing: 'unlock' as const, who: floor.piece('a').sceneKey, what: '1' };
      TestBed.inject(AdventurePartyService).obey(floor.run, order, PeerCursor.myCursor);
      return floor;
    }
    const nowOf = ({ run }: LittleFloor) => TestBed.inject(AdventureClockService).timeOf(run).now;

    it('asks them whether to roll a check that failed again, and is over with the time it takes only then', async () => {
      const floor = await picks(2, 2, 19);
      expect(asked(floor)).toMatchObject({
        doing: { is: 'party', doing: 'unlock' },
        asked: { about: { is: 'check', made: false }, options: [{ id: 'Heroic Inspiration' }] },
      });
      const began = nowOf(floor);
      expect(floor.doors[0].isDoorLocked).toBe(true);
      await answer(floor, 'Heroic Inspiration');
      expect(floor.doors[0].isDoorLocked).toBe(false);
      expect(nowOf(floor) - began).toBe(HANDLING_S);
      const kept = readFightersKept(floor.run.fighters)[floor.piece('a').sceneKey];
      expect(kept.used).toMatchObject({ 'Heroic Inspiration': 1 });
    });

    it('has nothing else done meanwhile', async () => {
      const floor = await picks(2);
      const { sceneKey } = floor.piece('a');
      const was = floor.run.asks;
      TestBed.inject(AdventurePartyService).obey(floor.run, { doing: 'sneak', who: sceneKey }, PeerCursor.myCursor);
      TestBed.inject(AdventurePartyService).obey(floor.run, { doing: 'longRest' }, PeerCursor.myCursor);
      expect([floor.run.asks, readFightersKept(floor.run.fighters)[sceneKey]?.hidden]).toEqual([was, undefined]);
      expect(
        TestBed.inject(AdventureBoardService).isExplored(TestBed.inject(AdventureBoardService).read(floor.run)!)
      ).toBe(false);
    });
  });

  it('asks a friend with a spell to catch whoever goes into a trap, which goes off once they have answered', async () => {
    const floor = littleFloor(['ab.']);
    const seed = seedKnowing('feather-fall', 'wizard', 3);
    floor.piece('b').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'wizard', level: 3, seed });
    floor.run.snares = JSON.stringify([{ id: 't0', kind: 'pit', tier: 0, cells: [0] }]);
    TestBed.inject(AdventureSeatService).claim(floor.run);
    TestBed.tick();
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    TestBed.inject(AdventureSnareService);
    const hp = () => Number(rulesFieldOf(floor.piece('a'), 'hp')!.currentValue);
    const [before, snares] = [hp(), floor.run.snares];
    deeds.do(floor.run, { is: 'look' });
    expect(asked(floor)).toMatchObject({
      doing: { is: 'look' },
      asked: { who: floor.piece('b').sceneKey, about: { is: 'plunges', who: floor.piece('a').sceneKey } },
    });
    expect([hp(), floor.run.snares]).toEqual([before, snares]);
    await answer(floor, PASS);
    expect(asked(floor)).toBeNull();
    expect(hp()).toBeLessThan(before);
    expect(floor.run.snares).toContain('"sprung":1');
  });

  it('has a fight that begins in the middle of a deed wait for it to be over', async () => {
    const floor = await laid(['a..G']);
    const fights = TestBed.inject(AdventureFightService);
    const seen: unknown[] = [];
    deeds.handle('look', (run) => {
      fights.begin(run, ['G']);
      seen.push(readRunFight(run.fight));
    });
    deeds.do(floor.run, { is: 'look' } satisfies RunDeed);
    expect(seen).toEqual([null]);
    expect(readRunFight(floor.run.fight)).not.toBeNull();
  });
});
