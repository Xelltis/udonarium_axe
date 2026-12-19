import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureWardenService } from '@axe/application/adventure/adventure-warden.service';
import { FloorCanvasesService } from '@axe/application/tabletop/floor-canvases.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { CarryWayService } from '@axe/features/dungeon-run/carry-way.service';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

const CELL = 50;

describe('CarryWayService', () => {
  let store: ObjectStore;
  let warden: AdventureWardenService;
  let carryWay: CarryWayService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...ADVENTURE_PROVIDERS, CarryWayService] });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
    warden = TestBed.inject(AdventureWardenService);
    carryWay = TestBed.inject(CarryWayService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function floorOf(...rows: string[]): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    return floor;
  }

  /** Takes a piece up and carries it over a cell, the pointer somewhere over the table. */
  async function carry(floor: LittleFloor, letter: string, across: number, down: number): Promise<void> {
    const piece = floor.piece(letter);
    warden.lifted(piece);
    piece.location = { ...piece.location, x: across * CELL, y: down * CELL };
    await new Promise<void>((done) => queueMicrotask(done));
    document.dispatchEvent(new PointerEvent('pointermove', { clientX: 300, clientY: 200, bubbles: true }));
    TestBed.tick();
  }

  /** The first and the last column the marks laid reach over. */
  const laid = () => {
    TestBed.tick();
    return TestBed.inject(FloorCanvasesService)
      .all()
      .filter(({ id }) => id.startsWith('carry-way'))
      .map(({ box }) => [Math.floor(box.x / CELL), Math.floor((box.x + box.width) / CELL)]);
  };

  it('tells beside the pointer how far it would walk and what stops it, and lays the way on to where it is held', async () => {
    const floor = await floorOf('a.#...', '..+...', '..#...');
    await carry(floor, 'a', 4, 1);
    expect(carryWay.tip()).toEqual({
      spot: { x: 300, y: 200, isFinger: false, isPressed: false },
      title: '1マス歩く',
      lines: ['扉を開けて止まります'],
      warning: '',
    });
    expect(laid()).toEqual([[0, 4]]);
  });

  it('tells of there being no way there', async () => {
    const floor = await floorOf('a.#...', '..#...');
    await carry(floor, 'a', 4, 0);
    expect(carryWay.tip()).toMatchObject({ title: 'そこへは歩いて行けません', lines: [], warning: '' });
    expect(laid()).toEqual([[0, 4]]);
  });

  it('tells of a foe in sight that would notice it on the way', async () => {
    const floor = await floorOf('a..................B');
    await carry(floor, 'a', 15, 0);
    expect(carryWay.tip()).toMatchObject({
      title: expect.stringMatching(/^\d+マス歩く$/),
      warning: '敵に気づかれて止まります',
    });
  });

  it('tells nothing of a foe carried, and takes everything up once it is let go', async () => {
    const floor = await floorOf('a.....B');
    await carry(floor, 'B', 3, 0);
    expect([carryWay.tip(), laid()]).toEqual([null, []]);
    warden.released();

    await carry(floor, 'a', 3, 0);
    expect(laid()).not.toEqual([]);
    warden.setDown([floor.piece('a')]);
    warden.released();
    expect([carryWay.tip(), laid()]).toEqual([null, []]);
  });
});
