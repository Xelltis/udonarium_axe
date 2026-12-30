import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { SCENE_IMAGE_EXPORTER } from '@axe/application/file/scene-image-exporter';
import { TABLE_3D_ENGINES, TABLE_GRAPHICS } from '@axe/application/tabletop/table-3d.service';
import { TableCoverService } from '@axe/application/tabletop/table-cover.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import type { TableWorld } from '@axe/domain/tabletop/world/table-world';
import { MapEditorPanelComponent } from '@axe/features/map-editor/editor/map-editor-panel.component';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { MapEditorView3dComponent } from '@axe/features/map-editor/editor/map-editor-view-3d.component';
import type { Table3dFloorCanvas } from '@axe/infrastructure/table-3d/table-3d-port';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('the map editor in three dimensions', () => {
  let fixture: ComponentFixture<MapEditorPanelComponent>;
  let host: HTMLElement;
  let state: MapEditorState;
  let things: MapEditorThings;
  let told: { name: string; args: unknown[] }[];
  let canDraw: boolean;

  /** Something to draw on that takes everything asked of it and draws nothing. */
  function context(): CanvasRenderingContext2D {
    const kept: Record<string, unknown> = {};
    return new Proxy(kept, {
      get: (_, name: string) => kept[name] ?? (() => ({ width: 10, addColorStop: () => {} })),
    }) as unknown as CanvasRenderingContext2D;
  }

  /** An engine that writes down what it is told and draws nothing. */
  function engine(): unknown {
    const answers: Record<string, unknown> = { framesInHand: 0, advance: false, isLoading: false };
    return new Proxy(
      {},
      {
        get: (_, name: string) =>
          name === 'then'
            ? undefined
            : (...args: unknown[]) => {
                told.push({ name, args });
                return answers[name];
              },
      }
    );
  }

  const toldLast = <T>(name: string) => told.filter((one) => one.name === name).at(-1)?.args[0] as T;
  const settle = async () => {
    for (let turn = 0; turn < 6; turn++) {
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  };

  beforeEach(async () => {
    told = [];
    canDraw = true;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context() as never);
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: SCENE_IMAGE_EXPORTER, useValue: () => Promise.resolve(new Blob(['floor'])) },
        { provide: TABLE_GRAPHICS, useValue: () => Promise.resolve({ webgpu: false, webgl2: canDraw }) },
        {
          provide: TABLE_3D_ENGINES,
          useValue: () => Promise.resolve({ createTable3dEngine: () => Promise.resolve(engine()) }),
        },
      ],
    });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    fixture = TestBed.createComponent(MapEditorPanelComponent);
    host = fixture.nativeElement as HTMLElement;
    state = fixture.debugElement.injector.get(MapEditorState);
    things = fixture.debugElement.injector.get(MapEditorThings);
    await settle();
    state.newScene(20, 15, 50, 'transparent');
    await settle();
  });

  afterEach(() => {
    fixture.destroy();
    PeerCursor.myCursor = null!;
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    vi.restoreAllMocks();
  });

  async function see(three: boolean): Promise<void> {
    host.querySelectorAll<HTMLButtonElement>('[data-testid="map-editor-view"] button')[three ? 1 : 0].click();
    await settle();
  }

  const view = () =>
    fixture.debugElement.query(By.directive(MapEditorView3dComponent))?.componentInstance as MapEditorView3dComponent;

  function setDown(model: string, x: number, y: number): void {
    things.hold(bundledThing(placeableModelOf(model)!, model));
    things.bring({ x, y });
    things.setDown();
    things.hold(null);
  }

  /** A pointer over the point of the map given, in cells, as it shows in three dimensions. */
  function over(x: number, y: number, z: number, init: PointerEventInit = {}): PointerEventInit {
    const at = view().placeOf(x * 50, y * 50, z * 50);
    return { bubbles: true, cancelable: true, pointerId: 1, clientX: at.x, clientY: at.y, ...init };
  }

  it('hands the map to the engine the table is drawn by, and comes to rest once it has', async () => {
    setDown('prop_crate', 4, 5);

    await see(true);

    expect(toldLast<TableWorld>('setWorld').board).toMatchObject({ widthPx: 1000, depthPx: 750 });
    expect(toldLast<Table3dFloorCanvas[]>('setFloorCanvases')[0].box).toEqual({ x: 0, y: 0, width: 1000, height: 750 });
    const times = told.filter(({ name }) => name === 'setFloorCanvases').length;
    await settle();
    expect(told.filter(({ name }) => name === 'setFloorCanvases').length).toBe(times);
    expect(times).toBeLessThan(10);
  });

  it('keeps the tool in hand and what is picked as it goes from one view to the other and back', async () => {
    setDown('prop_crate', 4, 5);
    const picked = things.picked();

    await see(true);
    expect(things.picked()).toEqual(picked);
    expect(host.querySelector('[data-testid="map-editor-thing-bar"]')).not.toBeNull();
    host.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', code: 'KeyQ', bubbles: true }));
    await settle();

    expect(view()).toBeUndefined();
    expect(things.picked()).toEqual(picked);
    expect(state.tool()).toBe('select');
  });

  it('takes hold of a tree by its crown and carries it over the floor, as one step to be undone', async () => {
    setDown('tree_oak', 5, 8);
    things.pick([]);
    await see(true);
    const canvas = host.querySelector('map-editor-view-3d canvas')!;

    canvas.dispatchEvent(new PointerEvent('pointerdown', over(5, 8, 2.6, { button: 0, buttons: 1 })));
    document.dispatchEvent(new PointerEvent('pointermove', over(9, 10, 2.6, { buttons: 1 })));
    document.dispatchEvent(new PointerEvent('pointerup', over(9, 10, 2.6)));

    const [oak] = things.all();
    expect(oak.x).toBeGreaterThan(7.5);
    expect(things.picked()).toEqual([oak]);
    state.undo();
    expect(things.all()[0].x).toBe(5);
  });

  it('paints the floor where the pointer lands on it, by the tool that paints it from above', async () => {
    await see(true);
    state.tool.set('cellPaint');
    const canvas = host.querySelector('map-editor-view-3d canvas')!;

    canvas.dispatchEvent(new PointerEvent('pointerdown', over(6.5, 7.5, 0, { button: 0, buttons: 1 })));
    document.dispatchEvent(new PointerEvent('pointerup', over(6.5, 7.5, 0)));

    const [layer] = state.current.layers;
    expect(layer.kind === 'cell' && Object.keys(layer.cells)).toEqual(['6,7']);
  });

  it('looks round with the right button and moves nothing on the map by it', async () => {
    setDown('prop_crate', 10, 7);
    await see(true);
    const before = view().view();
    const canvas = host.querySelector('map-editor-view-3d canvas')!;

    canvas.dispatchEvent(new PointerEvent('pointerdown', { ...over(10, 7, 0), button: 2, buttons: 2 }));
    document.dispatchEvent(new PointerEvent('pointermove', { ...over(14, 7, 0), buttons: 2 }));
    document.dispatchEvent(new PointerEvent('pointerup', over(14, 7, 0)));

    expect(view().view().rotateZ).not.toBe(before.rotateZ);
    expect(things.all().map(({ x, y }) => [x, y])).toEqual([[10, 7]]);
  });

  it('has the table behind it draw nothing for itself meanwhile, and says so where it cannot draw at all', async () => {
    const cover = TestBed.inject(TableCoverService);
    canDraw = false;

    await see(true);
    expect(cover.covered()).toBe(true);
    expect(host.querySelector('map-editor-view-3d p')).not.toBeNull();
    await see(false);
    expect(cover.covered()).toBe(false);
  });
});
