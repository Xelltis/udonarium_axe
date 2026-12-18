import { TestBed } from '@angular/core/testing';
import { FloorCanvasesService } from '@axe/application/tabletop/floor-canvases.service';
import { MoveWardenService } from '@axe/application/tabletop/move-warden.service';
import { aimTaken$ } from '@axe/core/event/domain-events';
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
    const floor = littleFloor(['a..G']);
    TestBed.inject(DungeonRunEventHandlerService);
    await lazyLoadsSettled();
    TestBed.tick();
    expect(warden.current).not.toBeNull();

    const pieces = ['a', 'G'].map((letter) => floor.piece(letter).identifier);
    aimTaken$.emit({ by: pieces[0], at: [pieces[1]], ms: 100 });
    TestBed.tick();
    const marks = TestBed.inject(FloorCanvasesService).all();
    expect(marks.some(({ id }) => id.startsWith('aims'))).toBe(true);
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
