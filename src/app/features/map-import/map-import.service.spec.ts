import { TestBed } from '@angular/core/testing';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { emitMapFileDropped, selectGameTable$ } from '@axe/core/event/domain-events';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameTable } from '@axe/domain/tabletop/game-table';
import {
  type MapImportChoice,
  type MapImportQuestion,
  MapImportService,
} from '@axe/features/map-import/map-import.service';
import { MapImportEventHandlerService } from '@axe/features/map-import/map-import-event-handler.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** The first bytes of a PNG, which is all that tells what a picture is. */
const PNG = btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82));
const MAP = {
  resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: 6, y: 5 }, pixels_per_grid: 70 },
  line_of_sight: [
    [
      { x: 0, y: 1 },
      { x: 4, y: 1 },
    ],
  ],
  portals: [],
  lights: [],
  image: PNG,
};
const CHOICE: MapImportChoice = {
  name: '洞窟',
  walls: true,
  things: true,
  doors: true,
  lights: true,
  standing: false,
  dark: false,
};

describe('MapImportService', () => {
  let told: { message: string; run?: () => void }[];
  let ask: ReturnType<
    typeof vi.fn<(component: unknown, question: MapImportQuestion) => Promise<MapImportChoice | null>>
  >;

  const fileOf = (map: unknown, name = '洞窟.dd2vtt') => new File([JSON.stringify(map)], name);
  const tables = () => ObjectStore.instance.getObjects(GameTable).filter((table) => table.name === '洞窟');

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    told = [];
    vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation((message, options) => {
      told.push({ message, run: options?.action?.run });
    });
    ask = vi.fn(async () => CHOICE);
    vi.spyOn(TestBed.inject(ModalService), 'open').mockImplementation(ask as never);
    vi.spyOn(TestBed.inject(ImageStorage), 'addAsync').mockResolvedValue({ identifier: 'map-picture' } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('asks what of the map is wanted, makes a table of it, and turns to it only once told to', async () => {
    const turned: string[] = [];
    const stop = selectGameTable$.subscribe(({ identifier }) => turned.push(identifier));

    await TestBed.inject(MapImportService).take(fileOf(MAP));
    expect(ask.mock.calls[0][1]).toMatchObject({ name: '洞窟', map: { cols: 6, rows: 5 } });
    expect(ask.mock.calls[0][1].picture?.type).toBe('image/png');
    const [table] = tables();
    expect([table.width, table.imageIdentifier, table.terrains.length]).toEqual([6, 'map-picture', 1]);
    expect(turned).toEqual([]);

    told.at(-1)!.run!();
    stop();
    expect(turned).toEqual([table.identifier]);
  });

  it('makes nothing once the map is left alone', async () => {
    ask.mockResolvedValue(null);

    await TestBed.inject(MapImportService).take(fileOf(MAP));

    expect(tables()).toEqual([]);
    expect(told).toEqual([]);
  });

  it('says so of a file it cannot read as a map', async () => {
    await TestBed.inject(MapImportService).take(fileOf({ image: PNG }));

    expect(ask).not.toHaveBeenCalled();
    expect(told.map(({ message }) => message)).toEqual(['「洞窟.dd2vtt」は、地図として読めませんでした']);
  });

  it.each(['', 'modules/maps/ballroom.webp', 'これは絵ではない'])(
    'makes a table with an empty floor of a map whose picture is %j',
    async (image) => {
      await TestBed.inject(MapImportService).take(fileOf({ ...MAP, image }));

      expect(ask.mock.calls[0][1].picture).toBeNull();
      expect(tables().map((table) => [table.imageIdentifier, table.terrains.length])).toEqual([['', 1]]);
    }
  );

  it('is asked for by a map dropped, but not where the seat may not change the board', async () => {
    const take = vi.spyOn(TestBed.inject(MapImportService), 'take').mockResolvedValue();
    const mayEdit = vi.spyOn(TestBed.inject(RolePermissionService), 'canEditBoard').mockReturnValue(false);
    TestBed.inject(MapImportEventHandlerService);
    const file = fileOf(MAP);

    emitMapFileDropped({ file });
    expect(told).toHaveLength(1);
    mayEdit.mockReturnValue(true);
    emitMapFileDropped({ file });

    await vi.waitFor(() => expect(take).toHaveBeenCalledWith(file));
    expect(take).toHaveBeenCalledTimes(1);
  });
});
