import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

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
