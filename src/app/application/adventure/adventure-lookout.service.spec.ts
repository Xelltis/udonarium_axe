import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { PieceStepService } from '@axe/application/tabletop/piece-step.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DEFAULT_RUN_OPTIONS } from '@axe/domain/adventure/run-records';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { pieceCornerOn } from '@axe/domain/tabletop/move/piece-on-grid';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('AdventureLookoutService', () => {
  let lookout: AdventureLookoutService;
  let store: ObjectStore;
  let told: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
    lookout = TestBed.inject(AdventureLookoutService);
    told = [];
    vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation((text) => void told.push(`${text}`));
    vi.spyOn(TestBed.inject(PieceStepService), 'step').mockImplementation((piece, table, grid, cell) => {
      piece.location = { ...piece.location, ...pieceCornerOn(grid, piece, table.gridSize, cell) };
      return Promise.resolve(0);
    });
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

  /** Carries a piece by hand to a cell and lets go of it there. */
  function carry(piece: GameCharacter, col: number, row: number): void {
    lookout.lifted(piece);
    piece.location = { ...piece.location, x: col * 50, y: row * 50 };
    lookout.setDown([piece]);
    lookout.released();
  }

  const way = (...cells: [number, number][]) => cells.map(([col, row]) => ({ x: col * 50 + 25, y: row * 50 + 25 }));

  it('leaves a piece put down where it could have walked to', async () => {
    const floor = await floorOf('a.....', '.###..', '......');
    carry(floor.piece('a'), 5, 2);
    expect(floor.standing(floor.piece('a'))).toEqual([5, 2]);
    expect(told).toEqual([]);
  });

  it('puts one back that was carried through a wall to where there is no way', async () => {
    const floor = await floorOf('a.#...', '..#...');
    carry(floor.piece('a'), 4, 0);
    expect(floor.standing(floor.piece('a'))).toEqual([0, 0]);
    expect(told).toEqual(['そこへは歩いて行けません']);
  });

  it('stops one at a shut door on its way and opens it, and lets it by once it stands open', async () => {
    const floor = await floorOf('a.#...', '..+...', '..#...');
    carry(floor.piece('a'), 4, 1);
    expect(floor.standing(floor.piece('a'))).toEqual([1, 1]);
    expect(floor.doors[0].isDoorOpen).toBe(true);

    carry(floor.piece('a'), 4, 1);
    expect(floor.standing(floor.piece('a'))).toEqual([4, 1]);
  });

  it('stops one where a foe first makes it out, rather than where it was put down', async () => {
    const floor = await floorOf('a#B#......', '.#.#......', '..........');
    carry(floor.piece('a'), 9, 2);
    expect(floor.standing(floor.piece('a'))).toEqual([1, 2]);
  });

  it('lets it go on where the room has it not stopped', async () => {
    const floor = await floorOf('a#B#......', '.#.#......', '..........');
    floor.run.options = JSON.stringify({ ...DEFAULT_RUN_OPTIONS, stopsAtNotice: false });
    carry(floor.piece('a'), 9, 2);
    expect(floor.standing(floor.piece('a'))).toEqual([9, 2]);
  });

  it('puts nobody on top of another', async () => {
    const floor = await floorOf('a..b..');
    carry(floor.piece('a'), 3, 0);
    expect(floor.standing(floor.piece('a'))).toEqual([2, 0]);
  });

  it('goes no farther than the party has seen of the floor', async () => {
    const floor = await floorOf('a.......');
    vi.spyOn(TestBed.inject(VisionService), 'isCellShown').mockImplementation((_, cell) => cell < 4);
    carry(floor.piece('a'), 7, 0);
    expect(floor.standing(floor.piece('a'))).toEqual([3, 0]);
  });

  it('has no say in a foe, nor in what a master who leads the adventure moves', async () => {
    const floor = await floorOf('a.#B..', '..#...');
    carry(floor.piece('B'), 0, 1);
    expect(floor.standing(floor.piece('B'))).toEqual([0, 1]);

    floor.run.options = JSON.stringify({ ...DEFAULT_RUN_OPTIONS, masterExplores: false });
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    carry(floor.piece('a'), 4, 1);
    expect(floor.standing(floor.piece('a'))).toEqual([4, 1]);
  });

  it('says on this seat which piece is carried for as long as it is', async () => {
    const floor = await floorOf('a..');
    const piece = floor.piece('a');
    lookout.lifted(piece);
    expect(PeerCursor.myCursor.carrying).toBe(piece.sceneKey);
    lookout.released();
    expect(PeerCursor.myCursor.carrying).toBe('');
  });

  it('walks a piece as far along a way as it may go, and has no say in a foe', async () => {
    const floor = await floorOf('a#B#......', '.#.#......', '..........');
    const all = way([0, 0], [0, 1], [1, 2], [2, 2], [3, 2], [4, 2]);
    await lookout.walk(floor.piece('a'), all);
    expect(floor.standing(floor.piece('a'))).toEqual([1, 2]);
    expect(lookout.walk(floor.piece('B'), all)).toBeNull();
  });

  it('stops walking as a fight begins, and has no say in a piece put down in one', async () => {
    const floor = await floorOf('a.....', '..#...');
    const fight = JSON.stringify({ bands: [], order: ['x'], standing: [], who: '', round: 0 });
    let steps = 0;
    vi.spyOn(TestBed.inject(PieceStepService), 'step').mockImplementation(() => {
      if (++steps === 2) floor.run.fight = fight;
      return Promise.resolve(0);
    });
    await lookout.walk(floor.piece('a'), way([0, 0], [1, 0], [2, 0], [3, 0], [4, 0]));
    expect(steps).toBe(2);
  });

  it('has only those close by make somebody out while a fight goes on', async () => {
    const floor = await floorOf('B.......a....C');
    const boards = TestBed.inject(AdventureBoardService);
    const noticing = () => lookout.noticing(boards.read(floor.run)!);
    expect(noticing()).toEqual(['B', 'C']);
    floor.run.fight = JSON.stringify({ bands: ['C'], order: [floor.piece('a').sceneKey] });
    expect(noticing()).toEqual(['C']);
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
