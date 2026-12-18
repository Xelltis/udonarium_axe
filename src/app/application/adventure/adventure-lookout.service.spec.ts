import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { MOVE_STEP_MS, PieceStepService } from '@axe/application/tabletop/piece-step.service';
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

    it('stops one carried across a trap on it, and one who sees it there before it', async () => {
      const blind = await dropped([{ cells: [3], look: [1, 1] }], 0, 5, 'a.....');
      blind.put();
      expect(blind.floor.standing(blind.floor.piece('a'))).toEqual([3, 0]);
      const sharp = await dropped([{ cells: [3], look: [20, 20] }], 0, 5, 'a.....');
      sharp.put();
      expect(sharp.floor.standing(sharp.floor.piece('a'))).toEqual([2, 0]);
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
