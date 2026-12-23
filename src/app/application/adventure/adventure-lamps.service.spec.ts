import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureLampsService } from '@axe/application/adventure/adventure-lamps.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { keepCarried } from '@axe/domain/adventure/run-board';
import { readRunCamp, writeRunCamp } from '@axe/domain/adventure/run-camp';
import { readRunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { NO_LIGHTS } from '@axe/domain/rules5e/lamps';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

const WIDE = 6;
const at = (col: number, row: number) => row * WIDE + col;

describe('AdventureLampsService', () => {
  let floor: LittleFloor;
  let lamps: AdventureLampsService;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    lamps = TestBed.inject(AdventureLampsService);
    floor = littleFloor(['a.....', '......', '......']);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    keep({ lying: [{ id: 'torch', left: 40, at: at(2, 1), by: 'a' }] });
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    const store = TestBed.inject(ObjectStore);
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  function keep(lights: Partial<typeof NO_LIGHTS>): void {
    const { run } = floor;
    run.pouch = writeRunPouch({ ...readRunPouch(run.pouch), goods: {} });
    run.camp = writeRunCamp({ ...readRunCamp(run.camp), lights: { ...NO_LIGHTS, ...lights } });
  }

  const read = () => TestBed.inject(AdventureBoardService).read(floor.run)!;
  const standing = () => TestBed.inject(ObjectStore).getObjects(LightSource) as LightSource[];

  /** Settles the lights of the board as it is read, some of them changed, and writes them down. */
  function settle(change: Partial<typeof NO_LIGHTS> = {}): void {
    const board = read();
    board.battle.lights = { ...board.battle.lights!, ...change };
    lamps.settle(board);
    keepCarried(floor.run, board.battle);
  }

  it('stands a light on the table for each left on the floor, where it lies, and only once', () => {
    settle();
    const [first] = standing();
    settle();
    const [light, ...others] = standing();
    expect([light, others]).toEqual([first, []]);
    expect([light.location.x / 50, light.location.y / 50, light.isLock]).toEqual([2, 1, true]);
    expect([light.lightEnabled, light.lightBrightRadius, light.lightDimRadius]).toEqual([true, 4, 8]);
    expect(floor.table.children).toContain(light);
    expect(readRunCamp(floor.run.camp).lights?.lying[0].seat).toBe(light.identifier);
  });

  it('takes it off again once it burns there no more', () => {
    settle();
    settle({ lying: [] });
    expect(standing()).toEqual([]);
  });

  it('has none of them stay on a floor the party leaves, what was put out being kept', () => {
    settle({ begun: { torch: [7] } });
    lamps.leave(floor.run);
    expect(standing()).toEqual([]);
    expect(readRunCamp(floor.run.camp).lights).toEqual({ lying: [], begun: { torch: [7] } });
    expect(() => lamps.leave(floor.run)).not.toThrow();
  });

  it('does nothing in a game of before, which has no lights', () => {
    floor.run.camp = '';
    floor.run.pouch = '';
    const board = read();
    expect(board.battle.lights).toBeUndefined();
    lamps.settle(board);
    expect([board.battle.lights, standing()]).toEqual([undefined, []]);
  });
});
