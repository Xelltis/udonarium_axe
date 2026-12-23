import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureLoosenedService } from '@axe/application/adventure/adventure-loosened.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readRunThings } from '@axe/domain/adventure/run-things';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { Beat } from '@axe/domain/rules5e/battle';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('AdventureLoosenedService', () => {
  let store: ObjectStore;
  let floor: LittleFloor;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    floor = littleFloor(['a$....', '......', '......']);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  const settle = (...beats: Beat[]) => TestBed.inject(AdventureLoosenedService).settle(floor.run, beats);
  const boxes = () => floor.table.terrains.map(({ location }) => [location.x / 50, location.y / 50]);
  const things = () => readRunThings(floor.run.things).map(({ id, x, y }) => [id, x, y]);

  it('moves what was pushed to where it came to rest, for the table and the run alike', () => {
    expect([boxes(), things()]).toEqual([[[1, 0]], [['t0', 1, 0]]]);
    const chest = { id: 't0', kind: 'treasureChest' as const, from: 1, to: 9 };
    settle({ is: 'shoves', who: 'a', name: 'thunderwave', things: [chest, { arm: 'Club', from: 2, to: 4 }] });
    expect([boxes(), things()]).toEqual([[[3, 1]], [['t0', 3, 1]]]);
  });

  it('has a plant that withered stand there dead, and leaves all else as it was', async () => {
    const [tree, stone] = ['tree_oak', 'prop_barrel'].map((model, nth) => {
      const block = Terrain.create('物', 1, 1, 1, '', '');
      block.location = { name: 'table', x: 100 + nth * 100, y: 100 };
      block.modelIdentifier = model;
      floor.table.appendChild(block);
      return block;
    });
    const board = TestBed.inject(AdventureBoardService).read(floor.run)!;
    expect(board.battle.ground.plants).toEqual([{ at: 14, span: 1 }]);
    settle({ is: 'works', who: 'a', name: 'blight', wrought: { is: 'withered', at: 16 } });
    await Promise.resolve();
    expect([tree, stone].map(({ modelIdentifier }) => modelIdentifier)).toEqual(['tree_oak', 'prop_barrel']);
    settle({ is: 'works', who: 'a', name: 'blight', wrought: { is: 'withered', at: 14 } });
    await Promise.resolve();
    expect([tree, stone].map(({ modelIdentifier }) => modelIdentifier)).toEqual(['held tree_dead', 'prop_barrel']);
    expect(TestBed.inject(AdventureBoardService).read(floor.run)!.battle.ground.plants).toEqual([]);
  });
});
