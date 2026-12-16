import { TestBed } from '@angular/core/testing';
import { MoveWardenService } from '@axe/application/tabletop/move-warden.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { lazyLoadsSettled } from '@axe/core/util/lazy-loads';
import { DungeonRunEventHandlerService } from '@axe/features/dungeon-run/dungeon-run-event-handler.service';
import { ADVENTURE_PROVIDERS, littleFloor } from '@axe/testing/adventure-room';

describe('DungeonRunEventHandlerService', () => {
  let store: ObjectStore;
  let warden: MoveWardenService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    warden = TestBed.inject(MoveWardenService);
  });

  afterEach(() => {
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  it('keeps an adventure already in the room going', async () => {
    littleFloor(['a..']);
    TestBed.inject(DungeonRunEventHandlerService);
    await lazyLoadsSettled();
    TestBed.tick();
    expect(warden.current).not.toBeNull();
  });

  it('takes on nothing in a room on none, until there is one', async () => {
    TestBed.inject(DungeonRunEventHandlerService);
    await lazyLoadsSettled();
    TestBed.tick();
    expect(warden.current).toBeNull();

    const { run } = littleFloor(['a..']);
    run.floor = 2;
    await vi.waitFor(() => {
      TestBed.tick();
      expect(warden.current).not.toBeNull();
    });

    run.destroy();
    await vi.waitFor(() => {
      TestBed.tick();
      expect(warden.current).toBeNull();
    });
  });
});
