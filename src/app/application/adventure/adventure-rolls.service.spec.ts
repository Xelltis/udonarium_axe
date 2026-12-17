import { TestBed } from '@angular/core/testing';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureRollsService, ROLL_TEMPOS } from '@axe/application/adventure/adventure-rolls.service';
import type { RollsShownEvent } from '@axe/core/event/rolls-shown';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { RollSeen } from '@axe/domain/adventure/rolls-seen';
import { changeRunOptions, type RunPace } from '@axe/domain/adventure/run-records';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('AdventureRollsService', () => {
  let service: AdventureRollsService;
  let store: ObjectStore;
  let shown: RollsShownEvent[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    service = TestBed.inject(AdventureRollsService);
    shown = [];
    vi.spyOn(Network.instance, 'send').mockImplementation((sent) => {
      const { eventName, data } = sent as { eventName: string; data: unknown };
      if (eventName === 'ROLLS_SHOWN') shown.push(data as RollsShownEvent);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function laid(pace: RunPace, ...rows: string[]): Promise<{ floor: LittleFloor; board: AdventureBoard }> {
    const floor = littleFloor(rows);
    floor.run.options = changeRunOptions('', { pace });
    const boards = TestBed.inject(AdventureBoardService);
    await boards.prepare(floor.run);
    return { floor, board: boards.read(floor.run)! };
  }

  const rollOf = (who: string, at?: string): RollSeen => ({
    who,
    to: 'attack',
    name: 'Longsword',
    ...(at === undefined ? {} : { at }),
    dice: [{ sides: 20, face: 14 }],
    plus: 5,
    total: 19,
    against: 13,
    came: 'hit',
  });

  it('shows the dice of those in sight, and says how long they are to be watched', async () => {
    const { floor, board } = await laid('plain', 'aG....');
    const [hero, foe] = [floor.piece('a'), floor.piece('G')];
    const { test, read, sum, readMany } = ROLL_TEMPOS.plain!;
    expect(service.test(board, [rollOf(hero.sceneKey, foe.sceneKey)])).toBe(test + read);
    expect(shown[0]).toMatchObject({ goesOn: false, ms: test });
    expect(shown[0].rolls[0]).toMatchObject({ who: hero.identifier, at: foe.identifier, isFoe: false });

    expect(service.sum(board, [rollOf(foe.sceneKey, hero.sceneKey)], true)).toBe(sum);
    expect(shown[1]).toMatchObject({ goesOn: true, ms: sum });
    expect(shown[1].rolls[0]).toMatchObject({ who: foe.identifier, isFoe: true });

    expect(service.test(board, [rollOf(hero.sceneKey), rollOf(foe.sceneKey)])).toBe(test + readMany);
  });

  it('gives away nothing of one out of sight but that somebody rolled', async () => {
    const { floor, board } = await laid('plain', 'a.#.G..');
    const [hero, foe] = [floor.piece('a'), floor.piece('G')];
    service.test(board, [rollOf(foe.sceneKey, hero.sceneKey)]);
    expect(shown[0].rolls[0]).toMatchObject({ who: '', at: hero.identifier, isFoe: true });
    expect(JSON.stringify(shown)).not.toContain(foe.identifier);
    expect(JSON.stringify(shown)).not.toContain(foe.sceneKey);

    expect(service.test(board, [rollOf(foe.sceneKey)])).toBe(0);
    service.test(board, [rollOf(hero.sceneKey), rollOf(foe.sceneKey)]);
    expect(shown.map(({ rolls }) => rolls.length)).toEqual([1, 1]);
  });

  it('lays them down at a quick pace, and shows none where nothing is to take time or nobody is looking', async () => {
    const quick = await laid('quick', 'aG....');
    const mark = quick.floor.piece('a').sceneKey;
    expect(service.test(quick.board, [rollOf(mark)])).toBe(ROLL_TEMPOS.quick!.read);
    expect(shown[0].ms).toBe(0);

    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    expect(service.test(quick.board, [rollOf(mark)])).toBe(0);
    hidden.mockRestore();
    quick.floor.run.options = changeRunOptions('', { pace: 'instant' });
    expect(service.sum(quick.board, [rollOf(mark)], false)).toBe(0);
    expect(service.test(quick.board, [])).toBe(0);
    expect(shown).toHaveLength(1);
  });
});
