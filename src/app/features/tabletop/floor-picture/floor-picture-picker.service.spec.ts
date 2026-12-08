import { TestBed } from '@angular/core/testing';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import {
  FLOOR_PICTURE_PICKER_LOADER,
  FloorPicturePickerService,
} from '@axe/features/tabletop/floor-picture/floor-picture-picker.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('FloorPicturePickerService', () => {
  let table: GameTable;
  let picture: FloorPicture;
  let asking: AbortSignal | undefined;
  let openLazy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: FLOOR_PICTURE_PICKER_LOADER, useValue: () => Promise.resolve(class {}) },
      ],
    });
    asking = undefined;
    openLazy = vi.spyOn(TestBed.inject(ModalService), 'openLazy').mockImplementation(
      (_load, _option, _layer, signal) =>
        new Promise((resolve) => {
          asking = signal;
          signal?.addEventListener('abort', () => resolve(null));
        })
    );
    table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    picture = FloorPicture.create('地図', 'map', 4, 4);
    table.appendChild(picture);
    const seat = new PeerCursor();
    seat.userId = 'p1';
    seat.role = PeerRole.Player;
    seat.initialize();
    PeerCursor.myCursor = seat;
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
    vi.restoreAllMocks();
  });

  it('lets the dialogue for changing a laid picture go unanswered once the master puts that picture out of sight', async () => {
    const picking = TestBed.inject(FloorPicturePickerService).pick(picture);
    expect(asking?.aborted).toBe(false);

    TestBed.inject(ConcealmentService).conceal(picture);
    await Promise.resolve();
    TestBed.tick();

    expect(asking?.aborted).toBe(true);
    await expect(picking).resolves.toBeNull();
  });

  it('opens nothing to change a picture already out of sight, and asks for a new one about nothing', async () => {
    TestBed.inject(ConcealmentService).conceal(picture);

    await expect(TestBed.inject(FloorPicturePickerService).pick(picture)).resolves.toBeNull();
    expect(openLazy).not.toHaveBeenCalled();

    void TestBed.inject(FloorPicturePickerService).pick();
    expect(openLazy).toHaveBeenCalledOnce();
    expect(asking).toBeUndefined();
  });
});
