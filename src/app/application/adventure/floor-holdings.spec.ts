import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { holdingOf } from '@axe/application/adventure/floor-holdings';
import { ObjectStore } from '@axe/core/sync/object-store';
import { isOpenable, readRunThings } from '@axe/domain/adventure/run-things';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { FloorFacts } from '@axe/domain/rules5e/floor-facts';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('floor-holdings', () => {
  let store: ObjectStore;
  let floor: LittleFloor;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    store = TestBed.inject(ObjectStore);
    floor = littleFloor(['ab.$.+', '~.&.!.', '......']);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  const read = () => TestBed.inject(AdventureBoardService).read(floor.run)!;
  const facts = (): FloorFacts => read().battle.floor!;

  it('tells a spell what stands where on the floor, what of it is hallowed and what is worked by hand', () => {
    const { things, doors } = facts();
    expect([...doors]).toEqual([5]);
    expect(
      things().map(({ kind, cells, hallowed, handy }) => [kind, cells[0], hallowed ?? false, handy ?? false])
    ).toEqual([
      ['treasureChest', 3, false, true],
      ['holyFountain', 6, true, false],
      ['shrine', 8, true, false],
      ['lever', 10, false, true],
    ]);
  });

  it('tells which water is tainted, and of none that is not', () => {
    expect(
      facts()
        .things()
        .filter(({ foul }) => foul)
    ).toEqual([]);
    const tainted = readRunThings(floor.run.things).map((one) =>
      one.kind === 'holyFountain' ? { ...one, foul: true } : one
    );
    floor.run.things = JSON.stringify(tainted);
    expect(
      facts()
        .things()
        .flatMap(({ kind, foul }) => (foul ? [kind] : []))
    ).toEqual(['holyFountain']);
  });

  it('tells of what is in a chest just what whoever opens it finds there, and nothing once it is open', () => {
    const board = read();
    const chest = readRunThings(floor.run.things).filter(isOpenable)[0];
    const { gold, items } = holdingOf(board, chest);
    const told = facts()
      .things()
      .find(({ kind }) => kind === 'treasureChest')!;
    expect([told.riches ?? false, told.magic === 'within']).toEqual([gold > 0 || items.length > 0, items.length > 0]);

    const opened = readRunThings(floor.run.things).map((one) => (one.id === chest.id ? { ...one, done: true } : one));
    floor.run.things = JSON.stringify(opened);
    expect(
      facts()
        .things()
        .some(({ kind }) => kind === 'treasureChest')
    ).toBe(false);
  });
});
