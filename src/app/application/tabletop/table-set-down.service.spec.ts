import { TestBed } from '@angular/core/testing';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { BundledModelIntakeService } from '@axe/application/tabletop/bundled-model-intake.service';
import { FunctionalPaintService } from '@axe/application/tabletop/functional-paint.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { TableSetDownService } from '@axe/application/tabletop/table-set-down.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { doorInHand } from '@axe/domain/map-editor/doors';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { layUpperFloor } from '@axe/testing/upper-storey';

describe('TableSetDownService', () => {
  let service: TableSetDownService;
  let table: GameTable;
  let held: (name: string) => string;

  beforeEach(() => {
    held = (name) => `held-${name}`;
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        {
          provide: BundledModelIntakeService,
          useValue: { identifiersOf: async (names: string[]) => new Map(names.map((name) => [name, held(name)])) },
        },
      ],
    });
    const rolePermission = TestBed.inject(RolePermissionService);
    vi.spyOn(rolePermission, 'canEditBoard').mockReturnValue(true);
    vi.spyOn(rolePermission, 'canMake').mockReturnValue(true);
    table = new GameTable();
    [table.width, table.height, table.gridSize] = [20, 15, 50];
    table.initialize();
    service = TestBed.inject(TableSetDownService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  const terrains = () => table.children.filter((child): child is Terrain => child instanceof Terrain);
  const thing = (model: string) => bundledThing(placeableModelOf(model)!, model);

  it('sets a thing down where it would come to stand, drawn as the model the room holds, as one action', async () => {
    const record = vi.spyOn(TestBed.inject(TableHistoryService), 'record');
    expect(await service.setDownAt(thing('prop_barrel'), { x: 4.1, y: 6.4 })).toBe('done');

    const [barrel] = terrains();
    expect(barrel.name).toBe('prop_barrel');
    expect(barrel.modelIdentifier).toBe('held-prop_barrel');
    expect(barrel.location.x + (barrel.width * 50) / 2).toBeCloseTo(4 * 50, 6);
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('stands a thing with a back against a wall of the table', async () => {
    await service.setDownAt(thing('stone_room_wall'), { x: 5.5, y: 4.5 });
    await service.setDownAt(thing('prop_bookshelf'), { x: 5.5, y: 5.7 });
    const shelf = terrains().find(({ name }) => name === 'prop_bookshelf')!;
    expect(shelf.location.y / 50).toBeCloseTo(4.72, 2);
  });

  it('sets nothing down whose model cannot be read, for a seat that may not, or with no table out', async () => {
    held = () => '';
    expect(await service.setDownAt(thing('prop_barrel'), { x: 4, y: 6 })).toBe('modelMissing');

    held = (name) => name;
    vi.spyOn(TestBed.inject(RolePermissionService), 'canMake').mockReturnValue(false);
    const barred = TestBed.runInInjectionContext(() => new TableSetDownService());
    expect(barred.mayLay()).toBe(false);
    expect(await barred.setDownAt(thing('prop_barrel'), { x: 4, y: 6 })).toBe('notAllowed');
    expect(terrains()).toEqual([]);

    vi.spyOn(TestBed.inject(FunctionalPaintService), 'snapshot').mockReturnValue(null);
    expect(await service.setDownAt(thing('prop_barrel'), { x: 4, y: 6 })).toBe('noTable');
  });

  it('takes the blocks named off the table in the same action', async () => {
    await service.setDownAt(thing('prop_barrel'), { x: 4, y: 6 });
    const [barrel] = terrains();
    const as = { ...thing('prop_barrel'), id: 'a', x: 4, y: 6 };
    expect(await service.lay([], { a: { identifier: barrel.identifier, as } })).toBe('done');
    expect(terrains()).toEqual([]);
  });

  it('hangs a door in the wall it is set down on, and puts another in its place as the very block it is', async () => {
    const door = (kind: 'door_wood' | 'door_iris') => doorInHand(kind, kind, '');
    await service.setDownAt(thing('stone_room_wall'), { x: 5.5, y: 4.5 });
    await service.setDownAt(door('door_wood'), { x: 5.4, y: 4.6 });
    const [hung, ...others] = terrains();
    expect(others).toEqual([]);
    expect(hung.name).toBe('door_wood');
    hung.isDoorLocked = true;
    await service.setDownAt(door('door_iris'), { x: 5.4, y: 4.6 });
    expect(terrains()).toEqual([hung]);
    expect([hung.name, hung.modelIdentifier, hung.isDoorLocked]).toEqual(['door_iris', 'held-door_iris', true]);
  });

  it('sets a thing down on the floor seen where it is let go, on the ground beside the house', async () => {
    layUpperFloor(table, { col: 3, row: 3, width: 6, height: 5 });
    await service.setDownAt(thing('prop_barrel'), { x: 5, y: 5 });
    await service.setDownAt(thing('prop_barrel'), { x: 15, y: 5 });
    const barrels = terrains().filter(({ name }) => name === 'prop_barrel');
    expect(barrels.map(({ altitude, storey }) => [Math.round(altitude * 10) / 10, storey])).toEqual([
      [2, '2'],
      [0, ''],
    ]);
  });
});
