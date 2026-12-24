import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { MOVE_STEP_MS, PieceStepService } from '@axe/application/tabletop/piece-step.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { spring } from '@axe/domain/rules5e/snares';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';
import { rolls } from '@axe/testing/rules5e-fights';

describe('AdventureLookoutService', () => {
  let lookout: AdventureLookoutService;
  let store: ObjectStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
    lookout = TestBed.inject(AdventureLookoutService);
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function floorOf(...rows: string[]): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    return floor;
  }

  it('has only those close by make somebody out while a fight goes on', async () => {
    const floor = await floorOf('B.......a....C');
    const boards = TestBed.inject(AdventureBoardService);
    const noticing = () => lookout.noticing(boards.read(floor.run)!);
    expect(noticing()).toEqual(['B', 'C']);
    floor.run.fight = JSON.stringify({ bands: ['C'], order: [floor.piece('a').sceneKey] });
    expect(noticing()).toEqual(['C']);
  });

  it('tells of the bands in sight of the party that have not noticed them, with those of each that are seen', async () => {
    const floor = await floorOf('a.........BC#D', '............#.');
    const bands = JSON.parse(floor.run.bands) as { id: string; pieces: string[] }[];
    bands[0].pieces.push(...bands[2].pieces);
    floor.run.bands = JSON.stringify(bands.slice(0, 2));
    const unaware = () =>
      lookout
        .unaware(TestBed.inject(AdventureBoardService).read(floor.run)!)
        .map(({ id, seen }) => [id, seen.map(({ piece }) => piece.name)]);
    expect(unaware()).toEqual([
      ['B', ['B']],
      ['C', ['C']],
    ]);
    floor.run.bands = floor.run.bands.replace('"id":"B"', '"roused":true,"id":"B"');
    expect(unaware()).toEqual([['C', ['C']]]);
    floor.run.bands = floor.run.bands.replace('"id":"C"', '"stung":true,"id":"C"');
    expect(unaware()).toEqual([]);
  });

  it('takes twice as long over every cell for one who goes quietly', async () => {
    const floor = await floorOf('a....');
    const boards = TestBed.inject(AdventureBoardService);
    const stepped = vi.spyOn(TestBed.inject(PieceStepService), 'step').mockResolvedValue(0);
    const walker = () => {
      const board = boards.read(floor.run)!;
      return { board, one: board.cast.find(({ piece }) => piece === floor.piece('a'))! };
    };
    const { board, one } = walker();
    const way = [0, 1, 2];

    vi.useFakeTimers();
    try {
      const gone: string[] = [];
      void lookout.walk(board, one, way).then(() => gone.push('openly'));
      await vi.advanceTimersByTimeAsync(0);
      expect([gone, stepped.mock.calls.length]).toEqual([['openly'], 2]);

      void lookout
        .walk(board, { ...one, fighter: { ...one.fighter, hidden: 12 } }, way)
        .then(() => gone.push('quietly'));
      await vi.advanceTimersByTimeAsync(2 * MOVE_STEP_MS - 1);
      expect(gone).toEqual(['openly']);
      await vi.advanceTimersByTimeAsync(1);
      expect(gone).toEqual(['openly', 'quietly']);
    } finally {
      vi.useRealTimers();
    }
  });

  describe('what putting one of the party down would come to, told before it is done', () => {
    async function foreseen(rows: readonly string[], col: number, row: number, snares: object[] = []) {
      const floor = await floorOf(...rows);
      floor.run.snares = JSON.stringify(snares.map((one, nth) => ({ id: `t${nth}`, kind: 'pit', tier: 0, ...one })));
      const board = TestBed.inject(AdventureBoardService).read(floor.run)!;
      const one = board.cast.find(({ piece }) => piece === floor.piece('a'))!;
      const plan = lookout.foresee(board, one, one.fighter.at)(row * rows[0].length + col);
      const at = plan && plan.way[plan.steps];
      return {
        floor,
        plan,
        at: at === undefined || at === null ? null : [at % rows[0].length, Math.floor(at / rows[0].length)],
      };
    }

    it('tells of a walk that goes all the way', async () => {
      const { plan, at } = await foreseen(['a.....'], 5, 0);
      expect(plan).toEqual(expect.objectContaining({ stop: null, door: null, isNoticed: false }));
      expect(at).toEqual([5, 0]);
    });

    it('tells nothing of putting it down where it was taken up', async () => {
      const { plan } = await foreseen(['a.....'], 0, 0);
      expect(plan).toBeNull();
    });

    it('tells of the shut door it would stop at and open, and opens nothing', async () => {
      const { floor, plan, at } = await foreseen(['a.#...', '..+...', '..#...'], 4, 1);
      expect(plan).toEqual(expect.objectContaining({ stop: 'door', door: 8 }));
      expect(at).toEqual([1, 1]);
      expect(floor.doors[0].isDoorOpen).toBe(false);
    });

    it('tells of the end of the floor the party has seen', async () => {
      vi.spyOn(TestBed.inject(VisionService), 'isCellShown').mockImplementation((_, cell) => cell < 4);
      const { plan, at } = await foreseen(['a.......'], 7, 0);
      expect(plan?.stop).toBe('unseen');
      expect(at).toEqual([3, 0]);
    });

    it('tells of there being no way there', async () => {
      const { plan, at } = await foreseen(['a.#...', '..#...'], 4, 0);
      expect(plan?.stop).toBe('noWay');
      expect(at).toBeNull();
    });

    it('tells of a foe the party sees making it out on the way', async () => {
      const { plan } = await foreseen(['a..................B'], 15, 0);
      expect(plan).toEqual(expect.objectContaining({ stop: 'noticed', isNoticed: true }));
    });

    it('tells nothing of a foe the party has not seen, nor of a trap nobody knows of', async () => {
      const unseen = await foreseen(['a#B#......', '.#.#......', '..........'], 9, 2);
      expect(unseen.plan).toEqual(expect.objectContaining({ stop: null, isNoticed: false }));
      const trap = await foreseen(['a.....'], 5, 0, [{ cells: [3], look: [1, 1] }]);
      expect(trap.plan).toEqual(expect.objectContaining({ stop: null }));
      expect(trap.at).toEqual([5, 0]);
    });
  });

  describe('on ground with traps', () => {
    const boards = () => TestBed.inject(AdventureBoardService);
    const dropped = async (snares: object[], from: number, to: number, ...rows: string[]) => {
      const floor = await floorOf(...rows);
      floor.run.snares = JSON.stringify(snares.map((one, nth) => ({ id: `t${nth}`, kind: 'pit', tier: 0, ...one })));
      const { piece } = floor;
      piece('a').location = { ...piece('a').location, x: to * 50 };
      const board = boards().read(floor.run)!;
      const one = board.cast.find((other) => other.piece === piece('a'))!;
      return { floor, board, put: () => lookout.setDown(board, [{ ...one, from }]) };
    };

    it('has one go round filth, and stop in it where there is no other way or it is put down there', async () => {
      const filth = { kind: 'filth', known: true };
      const round = await dropped([{ ...filth, cells: [3] }], 0, 5, 'a.....', '......');
      round.put();
      expect(round.floor.standing(round.floor.piece('a'))).toEqual([5, 0]);
      const through = await dropped([{ ...filth, cells: [2, 3] }], 0, 5, 'a.....');
      through.put();
      expect(through.floor.standing(through.floor.piece('a'))).toEqual([2, 0]);
      const into = await dropped([{ ...filth, cells: [2, 3, 8, 9] }], 0, 3, 'a.....', '......', '......');
      into.put();
      expect(into.floor.standing(into.floor.piece('a'))).toEqual([3, 0]);
    });

    it('stops one carried across a trap on it, and one who sees it there before it', async () => {
      const blind = await dropped([{ cells: [3], look: [1, 1] }], 0, 5, 'a.....');
      blind.put();
      expect(blind.floor.standing(blind.floor.piece('a'))).toEqual([3, 0]);
      for (const faces of [
        { look: [1, 1], pored: [20, 20] },
        { kind: 'statue', look: [20, 20] },
      ]) {
        const sharp = await dropped([{ cells: [3], ...faces }], 0, 5, 'a.....');
        sharp.put();
        expect(sharp.floor.standing(sharp.floor.piece('a')), JSON.stringify(faces)).toEqual([2, 0]);
      }
    });

    it('takes one round a trap they know of, or leaves them where there is no way round it', async () => {
      const round = await dropped([{ cells: [3], known: true }], 0, 5, 'a.....', '......');
      round.put();
      expect(round.floor.standing(round.floor.piece('a'))).toEqual([5, 0]);
      const stuck = await dropped([{ cells: [3], known: true }], 0, 5, 'a.....');
      stuck.put();
      expect(stuck.floor.standing(stuck.floor.piece('a'))).toEqual([0, 0]);
    });

    it('moves nobody who is caught, and says so', async () => {
      const show = vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => undefined);
      const { floor, board, put } = await dropped([], 0, 3, 'a.....');
      const { fighter } = board.cast[0];
      const { draw } = { draw: rolls([1, 20], [1, 20]) };
      spring(board.battle, { id: 'n', kind: 'net', cells: [], tier: 0 }, fighter, draw);
      put();
      expect(floor.standing(floor.piece('a'))).toEqual([0, 0]);
      expect(show.mock.calls).toEqual([['網にかかっていて動けません。もうすぐ抜け出しを試します']]);
      vi.restoreAllMocks();
    });
  });

  it('tells which bands make out somebody, those already roused and whoever is carried left out', async () => {
    const floor = await floorOf('a..B#C', '....#.');
    const boards = TestBed.inject(AdventureBoardService);
    const noticing = () => lookout.noticing(boards.read(floor.run)!);
    expect(noticing()).toEqual(['B']);

    PeerCursor.myCursor.carrying = floor.piece('a').sceneKey;
    expect(noticing()).toEqual([]);
    PeerCursor.myCursor.carrying = '';

    floor.run.bands = floor.run.bands.replace('"id":"B"', '"roused":true,"id":"B"');
    expect(noticing()).toEqual([]);
  });
});
