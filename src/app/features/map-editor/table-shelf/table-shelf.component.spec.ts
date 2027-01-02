import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FunctionalPaintService } from '@axe/application/tabletop/functional-paint.service';
import { PlacingService } from '@axe/application/tabletop/placing.service';
import { TableGhostService } from '@axe/application/tabletop/table-ghost.service';
import { TableGroundPointService } from '@axe/application/tabletop/table-ground-point.service';
import { TableSetDownService } from '@axe/application/tabletop/table-set-down.service';
import { TransientPlacementService } from '@axe/application/tabletop/transient-placement.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { doorInHand } from '@axe/domain/map-editor/doors';
import { isAsLaid, type LaidThings, type SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { DEFAULT_FUNCTION_SPEC, type TerrainBlock } from '@axe/domain/tabletop/function-paint';
import { GridType } from '@axe/domain/tabletop/game-table';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { storeyTold } from '@axe/domain/tabletop/storeys/storey-tag';
import { blankTableSnapshot } from '@axe/domain/tabletop/table-snapshot';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { TableShelfComponent } from '@axe/features/map-editor/table-shelf/table-shelf.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('TableShelfComponent', () => {
  let fixture: ComponentFixture<TableShelfComponent>;
  let things: MapEditorThings;
  let table: HTMLElement;
  let laid: { things: readonly SceneThing[]; remove: readonly string[] }[];
  /** What the next thing set down waits for on its way to the table, as its model being read; nothing where not told. */
  let onTheWay: Promise<void> | null;
  const onPhone = signal(false);
  /** The storey of the table seen under the hand. */
  let storey: number;

  beforeEach(async () => {
    laid = [];
    onTheWay = null;
    storey = 1;
    vi.spyOn(window, 'fetch').mockResolvedValue(new Response(null, { status: 404 }));
    onPhone.set(false);
    table = document.createElement('div');
    table.id = 'app-table-layer';
    document.body.append(table);
    TestBed.configureTestingModule({
      imports: [TableShelfComponent],
      providers: [
        ...TEST_PROVIDERS,
        { provide: MobileLayoutService, useValue: { isActive: onPhone } },
        {
          provide: TableGroundPointService,
          useValue: { seenAt: (x: number, y: number) => ({ x: x / 10, y: y / 10, storey }) },
        },
        {
          provide: FunctionalPaintService,
          useValue: {
            snapshot: () => blankTableSnapshot({ cols: 20, rows: 15, cellPx: 50, gridType: GridType.SQUARE }),
          },
        },
        {
          provide: TableSetDownService,
          useValue: {
            mayLay: signal(true),
            lay: async (things: readonly SceneThing[], had: LaidThings) => {
              const standing = new Set(things.map(({ id }) => id));
              const gone = Object.entries(had).filter(([id]) => !standing.has(id));
              laid.push({
                things: things.filter((one) => !isAsLaid(one, had)),
                remove: gone.map(([, { identifier }]) => identifier),
              });
              await onTheWay;
              return 'done';
            },
            setDownAt: async (thing: SceneThing) => {
              laid.push({ things: [thing], remove: [] });
              return 'done';
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(TableShelfComponent);
    things = fixture.debugElement.injector.get(MapEditorThings);
    await fixture.whenStable();
  });

  afterEach(() => {
    TestBed.inject(PlacingService).disarm();
    fixture.destroy();
    table.remove();
    vi.restoreAllMocks();
  });

  async function take(model = 'prop_barrel'): Promise<void> {
    things.hold(bundledThing(placeableModelOf(model)!, model));
    await fixture.whenStable();
  }
  function send(type: string, x: number, y: number, init: PointerEventInit = {}): PointerEvent {
    const event = new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, ...init });
    for (const [key, value] of Object.entries({ clientX: x, clientY: y })) Object.defineProperty(event, key, { value });
    table.dispatchEvent(event);
    return event;
  }
  const spots = () => laid.flatMap(({ things: set }) => set.map(({ x, y }) => [x, y]));

  it('sets what is in hand down where the table is pressed, again and again, and shows it there before', async () => {
    await take();
    send('pointermove', 41, 60);
    await fixture.whenStable();
    expect(TestBed.inject(TransientPlacementService).dropPreview()).toMatchObject({ surface: 'floor' });

    for (const x of [41, 91]) {
      const press = send('pointerdown', x, 60, { button: 0 });
      expect(press.defaultPrevented).toBe(true);
      send('pointerup', x, 60);
      await fixture.whenStable();
    }
    expect(spots()).toEqual([
      [4, 6],
      [9, 6],
    ]);
    expect(things.inHand()).not.toBeNull();
  });

  it('leaves the table its presses, its wheel and its keys while the hand is empty', async () => {
    const press = send('pointerdown', 41, 60, { button: 0 });
    expect(press.defaultPrevented).toBe(false);
    await take();
    const key = (name: string) =>
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
    expect(key(']')).toBe(false);
    expect(things.inHand()?.turn).toBe(15);
    const wheel = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true });
    table.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(true);
    expect(things.inHand()?.turn).toBe(30);

    expect(key('Escape')).toBe(false);
    await fixture.whenStable();
    expect(things.inHand()).toBeNull();
    expect(key(']')).toBe(true);
    expect(laid).toEqual([]);
  });

  it('lays things along the way of the hand as one, and none where a second finger comes down for the view', async () => {
    await take('stone_room_wall');
    things.laying.set('row');
    send('pointerdown', 25, 35, { button: 0 });
    send('pointermove', 65, 35, { buttons: 1 });
    send('pointerup', 65, 35);
    await fixture.whenStable();
    expect(laid).toHaveLength(1);
    expect(spots()).toEqual([2.5, 3.5, 4.5, 5.5, 6.5].map((x) => [x, 3.5]));

    send('pointerdown', 25, 75, { button: 0, pointerType: 'touch' });
    send('pointermove', 65, 75, { pointerType: 'touch' });
    send('pointerdown', 90, 75, { button: 0, pointerType: 'touch', pointerId: 2 });
    send('pointerup', 65, 75, { pointerType: 'touch' });
    send('pointerup', 90, 75, { pointerType: 'touch', pointerId: 2 });
    await fixture.whenStable();
    expect(laid).toHaveLength(1);
  });

  it('goes on with a row begun while the thing before it was on its way to the table', async () => {
    await take('stone_room_wall');
    let come = () => {};
    onTheWay = new Promise((resolve) => (come = resolve));
    send('pointerdown', 25, 95, { button: 0 });
    send('pointerup', 25, 95);
    things.laying.set('row');
    send('pointerdown', 25, 35, { button: 0 });
    send('pointermove', 45, 35, { buttons: 1 });
    come();
    await fixture.whenStable();
    send('pointermove', 65, 35, { buttons: 1 });
    send('pointerup', 65, 35);
    await fixture.whenStable();

    expect(laid[1].things.map(({ x, y }) => [x, y])).toEqual([2.5, 3.5, 4.5, 5.5, 6.5].map((x) => [x, 3.5]));
  });

  it('sets a thing down on the storey it was pressed on, though the one before it comes to the table meanwhile', async () => {
    const floor: TerrainBlock = {
      ...{ identifier: 'floor', col: 0, row: 0, width: 20, height: 15 },
      spec: {
        ...DEFAULT_FUNCTION_SPEC.terrain,
        ...{ height: 0.25, altitude: 87.5, storey: storeyTold(2, { cols: 20, rows: 15 }) },
      },
    };
    vi.spyOn(TestBed.inject(FunctionalPaintService), 'snapshot').mockReturnValue({
      ...blankTableSnapshot({ cols: 20, rows: 15, cellPx: 50, gridType: GridType.SQUARE }),
      terrainBlocks: [floor],
    });
    storey = 2;
    await take();
    let come = () => {};
    onTheWay = new Promise((resolve) => (come = resolve));
    send('pointerdown', 41, 60, { button: 0 });
    send('pointerup', 41, 60);
    send('pointerdown', 91, 60, { button: 0 });
    come();
    await fixture.whenStable();
    send('pointerup', 91, 60);
    await fixture.whenStable();

    expect(laid.map(({ things: [one] }) => [one.x, one.storey])).toEqual([
      [4, 2],
      [9, 2],
    ]);
  });

  it('holds what is set down where it stands only where asked to', async () => {
    await take();
    const box = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      '[data-testid="table-shelf-holds-down"]'
    )!;
    for (const holds of [false, true]) {
      if (holds) box.click();
      send('pointerdown', 41, 60, { button: 0 });
      send('pointerup', 41, 60);
      await fixture.whenStable();
    }
    expect(laid.map(({ things: [one] }) => one.look.locked)).toEqual([false, true]);
  });

  it('hangs a door in a wall of the table, what the wall is cut into held as it was', async () => {
    const wall: TerrainBlock = {
      ...{ identifier: 'wall', col: 3, row: 5, width: 5, height: 1 },
      spec: { ...DEFAULT_FUNCTION_SPEC.terrain, height: 2, blocksClimb: true, locked: true },
    };
    vi.spyOn(TestBed.inject(FunctionalPaintService), 'snapshot').mockReturnValue({
      ...blankTableSnapshot({ cols: 20, rows: 15, cellPx: 50, gridType: GridType.SQUARE }),
      terrainBlocks: [wall],
    });
    things.hold(doorInHand('door_pressure', 'ハッチ', 'face'));
    await fixture.whenStable();
    send('pointerdown', 55, 54, { button: 0 });
    send('pointerup', 55, 54);
    await fixture.whenStable();

    const [{ things: set, remove }] = laid;
    expect(remove).toEqual(['wall']);
    expect(set.map(({ x, look }) => [x, look.model, look.height, look.locked]).sort()).toEqual([
      [4, '', 2, true],
      [5.5, 'door_pressure', 2, true],
      [7, '', 2, true],
    ]);
  });

  it('gives way to the table on a phone, which holds the thing ready until it is let go of', async () => {
    const close = vi.spyOn(fixture.debugElement.injector.get(PanelService), 'close').mockImplementation(() => {});
    onPhone.set(true);
    await take();
    expect(close).toHaveBeenCalled();
    expect(things.inHand()).toBeNull();
    const placing = TestBed.inject(PlacingService);
    const held = placing.armed()!;
    expect(held).toMatchObject({ name: 'prop_barrel', staysHeld: true });
    held.make({ x: 100, y: 150, z: 0 });
    held.make({ x: 200, y: 150, z: 0 });
    expect(laid).toHaveLength(2);
  });

  it('leaves nothing drawn over the table once it is closed', async () => {
    await take();
    send('pointermove', 41, 60);
    await fixture.whenStable();
    fixture.destroy();
    expect(TestBed.inject(TableGhostService).models()).toEqual([]);
    expect(TestBed.inject(TransientPlacementService).dropPreview()).toBeNull();
  });
});
