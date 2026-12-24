import { TestBed } from '@angular/core/testing';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { HandWallService } from '@axe/application/adventure/hand-wall.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { handOrder$, type HandOrderEvent } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readRunFight } from '@axe/domain/adventure/run-records';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Snare } from '@axe/domain/rules5e/snares';
import type { Terrain } from '@axe/domain/tabletop/terrain';
import { ADVENTURE_PROVIDERS, floorInFight, type LittleFloor } from '@axe/testing/adventure-room';
import { seedKnowing } from '@axe/testing/wall-casters';

/** A floor wide enough to draw a wall on, a foe far off and a friend beside the caster. */
const HALL = [
  '..............',
  '..............',
  '.ab...........',
  '..............',
  '........G.....',
  '..............',
];
const COLS = HALL[0].length;
const at = (col: number, row: number): number => row * COLS + col;

describe('HandWallService', () => {
  let store: ObjectStore;
  let floor: LittleFloor;
  let hand: HandTurnService;
  let walls: HandWallService;
  let asked: HandOrderEvent[];
  let unsub: () => void;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    asked = [];
    unsub = handOrder$.subscribe((order) => asked.push(order));
  });

  afterEach(() => {
    unsub();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** Has a caster on the hall take up a spell that raises a wall, in one shape of it. */
  async function takenUp(spell: string, way?: string, rows = HALL): Promise<void> {
    const [role, level] = (
      {
        'wall-of-fire': ['sorcerer', 9],
        'wall-of-stone': ['druid', 9],
        'wall-of-force': ['wizard', 17],
        'wind-wall': ['druid', 9],
        'prismatic-wall': ['wizard', 17],
        gate: ['wizard', 17],
      } as Record<string, [AdventurerRole, number]>
    )[spell];
    floor = await floorInFight(rows, 'a', { role, level, seed: seedKnowing(spell, role, level) });
    choose(spell, way);
  }

  /** Has the caster whose turn it is take up one shape of a spell that raises a wall. */
  function choose(spell: string, way?: string): void {
    hand = TestBed.inject(HandTurnService);
    walls = TestBed.inject(HandWallService);
    TestBed.tick();
    const use = hand.turn()!.uses.find((one) => one.name === spell && one.isReady && one.way === way);
    if (!use)
      throw new Error(
        `no ${spell} ${way} among ${hand
          .turn()!
          .uses.map((one) => one.name)
          .join()}`
      );
    hand.choose(use);
    TestBed.tick();
  }

  const mark = (letter: string) => floor.piece(letter).sceneKey;
  const pointAt = (cell: number | null) => hand.point({ who: null, cell });
  /** Points at a cell and presses it, as a mouse does. */
  const pressAt = (cell: number) => {
    pointAt(cell);
    walls.press({ who: null, cell });
  };

  it('lays nothing out while nothing that raises a wall has been taken up', async () => {
    floor = await floorInFight(HALL);
    walls = TestBed.inject(HandWallService);
    expect([walls.stage(), walls.choices(), walls.drawn(), walls.mayUndo()]).toEqual([null, null, null, false]);
  });

  it('draws a wall on to what is pointed at, with ever less of it left, and lays the straight one at the second press', async () => {
    await takenUp('wall-of-fire', 'straight');
    expect([walls.stage(), walls.choices()?.sides, walls.side()]).toEqual(['start', ['left', 'right'], 'left']);
    expect(walls.starts().has(at(4, 0))).toBe(true);
    pressAt(at(4, 0));
    expect([walls.stage(), walls.pressed(), walls.mayUndo()]).toEqual(['draw', 1, true]);
    const left = [1, 2, 3].map((down) => {
      pointAt(at(4, down));
      return walls.drawn()?.left;
    });
    expect(left).toEqual([50, 45, 40]);
    expect(walls.drawn()?.cells).toEqual([0, 1, 2, 3].map((down) => at(4, down)));
    walls.press({ who: null, cell: at(4, 3) });
    expect(asked).toMatchObject([
      { key: hand.turn() && expect.any(String), wall: { points: [at(4, 0), at(4, 3)], side: 'left' } },
    ]);
  });

  it('turns corners with one that may, and lays it once the last cell is pressed again', async () => {
    await takenUp('wind-wall');
    expect(walls.choices()).toMatchObject({ turns: true, sides: [], lies: false });
    pressAt(at(4, 0));
    pressAt(at(4, 2));
    pressAt(at(6, 2));
    expect([walls.pressed(), asked]).toEqual([3, []]);
    pressAt(at(6, 2));
    expect(asked[0].wall?.points).toEqual([at(4, 0), at(4, 2), at(6, 2)]);
  });

  it('lays out the wall of one that is got ready, for what it is to wait for', async () => {
    await takenUp('wind-wall');
    hand.putDown();
    hand.choose(hand.turn()!.uses.find(({ sort }) => sort === 'poise')!);
    TestBed.tick();
    const { key } = hand.offers().find(({ name }) => name === 'wind-wall')!;
    hand.choose(hand.offers().find((one) => one.key === key)!);
    hand.await('casts');
    TestBed.tick();
    pressAt(at(4, 0));
    pressAt(at(4, 2));
    pressAt(at(4, 2));
    expect(asked).toMatchObject([{ key: `poise/casts/${key}`, wall: { points: [at(4, 0), at(4, 2)] } }]);
  });

  it('lays nothing at a second press where it begins, and one cell of it by the button', async () => {
    await takenUp('wind-wall');
    pressAt(at(4, 0));
    pressAt(at(4, 0));
    expect([walls.stage(), walls.pressed(), asked]).toEqual(['draw', 1, []]);
    pointAt(null);
    walls.settle();
    expect(asked[0].wall?.points).toEqual([at(4, 0)]);
  });

  it('takes back the last corner, and goes on from the one before it', async () => {
    await takenUp('wind-wall');
    pressAt(at(4, 0));
    pressAt(at(4, 2));
    pressAt(at(6, 2));
    walls.undo();
    pointAt(at(5, 3));
    expect([walls.pressed(), walls.drawn()?.laid.points]).toEqual([2, [at(4, 0), at(4, 2), at(5, 3)]]);
    walls.undo();
    walls.undo();
    expect([walls.stage(), walls.mayUndo(), walls.drawn()]).toEqual(['start', false, null]);
  });

  it('lays one that turns corners by itself as there is no more of it', async () => {
    await takenUp('wind-wall');
    pressAt(at(3, 0));
    pressAt(at(12, 0));
    expect(asked[0].wall?.points).toEqual([at(3, 0), at(12, 0)]);
  });

  it('tells why it may not be begun somewhere, or stops short', async () => {
    await takenUp('wind-wall', undefined, [
      '......#.......',
      '..............',
      '.ab...........',
      '..............',
      '........G.....',
      '..............',
    ]);
    pointAt(at(6, 0));
    expect(walls.refusal()).not.toBeNull();
    pressAt(at(6, 0));
    expect(walls.stage()).toBe('start');
    pressAt(at(3, 0));
    pointAt(at(8, 0));
    expect(walls.drawn()).toMatchObject({ stop: 'ground', cells: [3, 4, 5].map((col) => at(col, 0)) });
    expect(walls.refusal()).toBeNull();
  });

  it('goes round a middle through what is pointed at, and burns within or without', async () => {
    await takenUp('wall-of-fire', 'ring');
    expect(walls.choices()).toMatchObject({ isRound: true, sides: ['inside', 'outside'] });
    pressAt(at(8, 3));
    pointAt(at(9, 3));
    expect(walls.drawn()?.across).toBe(10);
    pointAt(at(10, 3));
    expect(walls.drawn()?.across).toBe(20);
    walls.turnTo('outside');
    walls.press({ who: null, cell: at(10, 3) });
    expect(asked[0].wall).toEqual({ points: [at(8, 3), at(10, 3)], side: 'outside' });
  });

  it('begins anew as another shape of it is taken up, and keeps what is pressed as it is cast higher', async () => {
    await takenUp('wall-of-fire', 'straight');
    pressAt(at(4, 0));
    const higher = hand
      .turn()!
      .uses.find(
        (one) => one.name === 'wall-of-fire' && one.way === 'straight' && one.key !== hand.armed()!.key && one.isReady
      );
    if (higher) {
      hand.choose(higher);
      expect(walls.pressed()).toBe(1);
    }
    hand.choose(hand.turn()!.uses.find((one) => one.name === 'wall-of-fire' && one.way === 'ring' && one.isReady)!);
    expect([walls.pressed(), walls.stage()]).toEqual([0, 'start']);
  });

  it('wants a finger to see it before it is cast, and a mouse only where it harms a friend', async () => {
    await takenUp('wall-of-fire', 'straight');
    pressAt(at(5, 0));
    const [clear, over] = [at(5, 3), at(2, 3)];
    expect([
      walls.wantsLook({ who: null, cell: clear }, true),
      walls.wantsLook({ who: null, cell: clear }, false),
    ]).toEqual([true, false]);
    walls.undo();
    pressAt(at(2, 0));
    expect(walls.wantsLook({ who: null, cell: over }, false)).toBe(true);
    pointAt(over);
    expect(walls.caught()).toEqual({ foes: 0, friends: 1 });
  });

  it('asks nothing of one there is room for on one side of it alone', async () => {
    await takenUp('wall-of-force', 'panels', [...HALL.slice(0, 4), '..............', '........G.....']);
    pressAt(at(6, 5));
    pressAt(at(9, 5));
    pressAt(at(9, 5));
    expect([walls.stage() === 'push', asked.length]).toEqual([false, 1]);
  });

  it('asks where each one it cuts is pushed, and casts it once the last is told', async () => {
    await takenUp('wall-of-stone', 'thick');
    const row = 4;
    pressAt(at(6, row));
    pressAt(at(9, row));
    pressAt(at(9, row));
    expect([walls.stage(), walls.pushing()?.who]).toEqual(['push', mark('G')]);
    const { offers } = walls.pushing()!;
    expect([...offers].sort((a, b) => a - b)).toEqual([at(8, row - 1), at(8, row + 1)]);
    expect(walls.takes({ who: null, cell: at(3, 0) })).toBe(false);
    walls.press({ who: null, cell: at(8, row + 1) });
    expect(asked[0].wall?.pushes).toEqual({ [mark('G')]: at(8, row + 1) });
  });

  it('lets a wall of force lie flat, begun anew as it is turned so', async () => {
    await takenUp('wall-of-force', 'panels');
    pressAt(at(5, 0));
    walls.layFlat(true);
    expect([walls.isFlat(), walls.pressed()]).toEqual([true, 0]);
    pressAt(at(5, 0));
    pressAt(at(6, 0));
    pressAt(at(6, 0));
    expect(asked[0].wall).toMatchObject({ flat: true, points: [at(5, 0), at(6, 0)] });
  });

  it('hangs a globe of force about whoever is up over its middle, unless it is told to lie on the ground', async () => {
    floor = await floorInFight(HALL, 'a', {
      role: 'wizard',
      level: 17,
      seed: seedKnowing('wall-of-force', 'wizard', 17),
    });
    const foe = mark('G');
    const kept = JSON.parse(floor.run.fighters) as Record<string, object>;
    floor.run.fighters = JSON.stringify({ ...kept, [foe]: { ...kept[foe], up: 20 } });
    TestBed.tick();
    choose('wall-of-force', 'globe');
    expect([walls.aloft(), walls.isHung()]).toEqual([null, false]);
    expect(walls.starts().has(at(8, 4))).toBe(true);
    pressAt(at(8, 3));
    expect(walls.aloft()).toBeNull();
    walls.undo();
    pressAt(at(8, 4));
    expect([walls.aloft(), walls.isHung()]).toEqual([foe, true]);
    pointAt(at(9, 4));
    expect(walls.rising()).toMatchObject({ as: 'globe', up: 20, run: [at(8, 4)] });
    walls.hang(false);
    expect([walls.isHung(), walls.rising()?.as]).toEqual([false, 'dome']);
    walls.hang(true);
    walls.press({ who: null, cell: at(9, 4) });
    expect(asked[0].wall).toEqual({ points: [at(8, 4), at(9, 4)], about: foe });
  });

  it('hangs a wall of force as high as it is raised, between the ground and as high as it may be', async () => {
    await takenUp('wall-of-force', 'panels');
    const { highest = 0 } = walls.choices()!;
    expect([walls.up(), highest >= 15]).toEqual([0, true]);
    pressAt(at(5, 0));
    walls.raise(10);
    walls.raise(5);
    pointAt(at(6, 0));
    expect([walls.up(), walls.pressed(), walls.rising()?.up]).toEqual([15, 1, 15]);
    walls.raise(highest);
    expect(walls.up()).toBe(highest);
    walls.raise(-highest * 2);
    expect([walls.up(), walls.drawn()?.laid.up, walls.rising()?.up]).toEqual([0, undefined, undefined]);
    walls.raise(15);
    pressAt(at(6, 0));
    pressAt(at(6, 0));
    expect(asked[0].wall).toEqual({ points: [at(5, 0), at(6, 0)], up: 15 });
  });

  it('hangs no higher than the ceiling over its caster, though that comes down', async () => {
    await takenUp('wall-of-force', 'panels', ['#######', '#a...G#', '#######']);
    walls.raise(30);
    expect(walls.up()).toBe(10);
    for (const block of floor.table.terrains) (block as Terrain).height = 1;
    const fight = readRunFight(floor.run.fight)!;
    floor.run.fight = JSON.stringify({ ...fight, nth: fight.nth + 1 });
    TestBed.inject(ObjectChangeService).notifyChanged(floor.run.identifier);
    TestBed.tick();
    expect([walls.choices()?.highest, walls.up()]).toEqual([5, 5]);
  });

  /** Has a wizard on the hall with a wall of force to take up, and a foe so many feet up in the air. */
  async function withFoeAloft(up: number, way: string): Promise<string> {
    const seed = seedKnowing('wall-of-force', 'wizard', 17);
    floor = await floorInFight(HALL, 'a', { role: 'wizard', level: 17, seed });
    const foe = mark('G');
    const kept = JSON.parse(floor.run.fighters) as Record<string, object>;
    floor.run.fighters = JSON.stringify({ ...kept, [foe]: { ...kept[foe], up } });
    TestBed.tick();
    choose('wall-of-force', way);
    return foe;
  }

  it('puts whoever a slab hung in the air cuts to the side of it that is told', async () => {
    const foe = await withFoeAloft(12, 'panels');
    walls.raise(15);
    walls.layFlat(true);
    pressAt(at(7, 4));
    pointAt(at(8, 4));
    expect(walls.lifting()).toEqual([{ who: foe, offers: ['under', 'over'] }]);
    walls.lift(foe, 'over');
    walls.raise(-15);
    expect(walls.drawn()?.laid).toMatchObject({ flat: true, points: [at(7, 4), at(8, 4)] });
    expect(Object.keys(walls.drawn()!.laid)).not.toContain('lifts');
    walls.raise(15);
    walls.press({ who: null, cell: at(8, 4) });
    walls.press({ who: null, cell: at(8, 4) });
    expect(asked[0].wall).toMatchObject({ flat: true, up: 15, lifts: { [foe]: 'over' } });
  });

  it('asks nothing of one that there is room for on one side alone of a slab hung in the air', async () => {
    const seed = seedKnowing('wall-of-force', 'wizard', 17);
    const foes = { G: 'ogre' };
    floor = await floorInFight(HALL, 'a', { role: 'wizard', level: 17, seed, foes });
    choose('wall-of-force', 'panels');
    walls.raise(5);
    walls.layFlat(true);
    pressAt(at(7, 4));
    pointAt(at(8, 4));
    expect(walls.drawn()?.lifted).toEqual([{ who: mark('G'), offers: ['over'] }]);
    expect(walls.lifting()).toEqual([]);
  });

  it('begins anew where those it cuts are pushed as it is raised', async () => {
    await takenUp('wall-of-force', 'panels');
    pressAt(at(6, 4));
    pressAt(at(9, 4));
    pressAt(at(9, 4));
    expect(walls.stage()).toBe('push');
    walls.raise(5);
    expect([walls.stage(), walls.up(), asked.length]).toEqual(['draw', 5, 0]);
  });

  it('hangs a globe as high as it is raised, though it is begun under somebody up in the air', async () => {
    const foe = await withFoeAloft(20, 'globe');
    pressAt(at(8, 4));
    expect(walls.aloft()).toBe(foe);
    walls.raise(5);
    pointAt(at(9, 4));
    expect([walls.aloft(), walls.isHung(), walls.rising()?.as, walls.rising()?.up]).toEqual([null, false, 'globe', 5]);
  });

  it('lays a wall of stone as a ramp from the brink of an open pit', async () => {
    floor = await floorInFight(HALL, 'a', { role: 'druid', level: 9, seed: seedKnowing('wall-of-stone', 'druid', 9) });
    const pit: Snare = { id: 'p', kind: 'pit', cells: [5, 6, 7].map((col) => at(col, 1)), tier: 0, deep: 10 };
    floor.run.snares = JSON.stringify([{ ...pit, sprung: 1, known: true }]);
    TestBed.tick();
    choose('wall-of-stone', 'thick');
    walls.slope();
    expect([walls.choices()?.slopes, walls.isRamp()]).toEqual([true, true]);
    walls.layFlat(true);
    expect(walls.isRamp()).toBe(false);
    walls.slope();
    expect([walls.isRamp(), walls.starts().has(at(4, 1)), walls.starts().has(at(4, 3))]).toEqual([true, true, false]);
    pressAt(at(4, 1));
    pointAt(at(7, 1));
    expect(walls.rising()).toMatchObject({ as: 'steps', run: [5, 6, 7].map((col) => at(col, 1)), from: at(4, 1) });
    walls.press({ who: null, cell: at(7, 1) });
    walls.press({ who: null, cell: at(7, 1) });
    expect(asked[0].wall).toEqual({ points: [at(4, 1), at(7, 1)], slopes: true });
  });

  it('has a gate as wide as it is drawn, upright or as a round lying flat', async () => {
    await takenUp('gate', 'opens');
    expect(walls.choices()).toMatchObject({ isGate: true, lies: true });
    pressAt(at(6, 1));
    const wide = [6, 7, 9].map((col) => {
      pointAt(at(col, 1));
      return [walls.drawn()?.across, walls.rising()?.feet, walls.drawn()?.isReady];
    });
    expect(wide).toEqual([
      [5, 5, true],
      [10, 10, true],
      [20, 20, true],
    ]);
    walls.layFlat(true);
    pressAt(at(6, 1));
    pointAt(at(7, 1));
    expect(walls.drawn()).toMatchObject({ across: 10, isReady: true });
    expect(walls.drawn()?.cells).toHaveLength(4);
    walls.press({ who: null, cell: at(7, 1) });
    expect(asked[0].wall).toMatchObject({ points: [at(6, 1), at(7, 1)], flat: true });
  });

  it('lets by its caster’s side until told whom, and keeps that as it is drawn', async () => {
    await takenUp('prismatic-wall', 'straight');
    expect(walls.spared()).toEqual([
      { who: mark('b'), isFriend: true, isOn: true },
      { who: mark('G'), isFriend: false, isOn: false },
    ]);
    walls.spare(true);
    expect(walls.stage()).toBe('spare');
    walls.press({ who: mark('G'), cell: null });
    walls.press({ who: mark('b'), cell: null });
    walls.spare(false);
    expect(walls.spared().map(({ isOn }) => isOn)).toEqual([false, true]);
    expect(walls.stage()).toBe('start');
  });
});
