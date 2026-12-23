import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureIceService } from '@axe/application/adventure/adventure-ice.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

const WIDE = 8;
const at = (col: number, row: number) => row * WIDE + col;

describe('AdventureIceService', () => {
  let floor: LittleFloor;
  let service: AdventureIceService;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    service = TestBed.inject(AdventureIceService);
    floor = littleFloor(['a.......', '........', '........', '........']);
    const lake = TableAmbience.create('湖', 'water', 6, 4);
    lake.location = { name: 'table', x: 100, y: 0 };
    Object.assign(lake, { surfaceHeight: 1, iceCover: 0.8, turbidity: 0.4 });
    floor.table.appendChild(lake);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    const store = TestBed.inject(ObjectStore);
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  const read = () => TestBed.inject(AdventureBoardService).read(floor.run)!;
  const areas = () => floor.table.ambiences;

  it('has the ice that broke be open water with floes in it from then on, and what is about it ice yet', () => {
    const board = read();
    expect(board.battle.ground.ices?.get(at(2, 0))).toEqual({ deep: 5, thin: true });
    expect(board.battle.ground.cells[at(2, 0)] & GROUND.rough).not.toBe(0);
    board.battle.iceBroken = [at(2, 0), at(3, 0), at(2, 1), at(3, 1)];
    service.settle(board);
    expect(board.battle.iceBroken).toBeUndefined();
    const [, hole, ...others] = areas();
    expect(others).toEqual([]);
    expect([hole.width, hole.height, hole.location.x, hole.isLock, hole.turbidity]).toEqual([2, 2, 100, true, 0.4]);
    const { ground } = read().battle;
    expect([ground.waters?.get(at(3, 1)), ground.icy?.has(at(3, 1)), ground.ices?.has(at(3, 1))]).toEqual([
      5,
      true,
      false,
    ]);
    expect([ground.ices?.has(at(4, 1)), ground.cells[at(3, 1)] & GROUND.rough]).toEqual([true, 0]);
  });

  it('does nothing where none broke', () => {
    service.settle(read());
    expect(areas().length).toBe(1);
  });
});
