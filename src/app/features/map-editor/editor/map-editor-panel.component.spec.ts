import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RASTER_IMAGE_LOADER } from '@axe/application/file/raster-image-loader';
import { SCENE_IMAGE_EXPORTER } from '@axe/application/file/scene-image-exporter';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { ShortcutScopeService } from '@axe/application/ui/shortcut-scope.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { pointToCell } from '@axe/domain/map-editor/grid-cells';
import { sceneReliefChunks } from '@axe/domain/map-editor/relief';
import { cellKey, createScene, ImageLayer, ShapeLayer, StampLayer, TextLayer } from '@axe/domain/map-editor/scene';
import { serializeScene } from '@axe/domain/map-editor/serialize';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GridType } from '@axe/domain/tabletop/game-table';
import { groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { MapEditorGesture } from '@axe/features/map-editor/editor/map-editor-gesture';
import {
  buildShapeKindPoints,
  lineKindSvgMarkup,
  MapEditorPanelComponent,
  shapeKindSvgMarkup,
} from '@axe/features/map-editor/editor/map-editor-panel.component';
import { MapEditorPointer } from '@axe/features/map-editor/editor/map-editor-pointer';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import type { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { exportSceneToBlob } from '@axe/infrastructure/map-editor/export-image';
import { loadRasterImage } from '@axe/infrastructure/map-editor/raster-image';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { PanelBody } from '@axe/ui/components/ui-panel/panel-body';

/** The gesture is private; the tests borrow its name to reach it. */
function gestureOf(component: MapEditorPanelComponent): MapEditorGesture {
  return (component as unknown as { gesture: MapEditorGesture }).gesture;
}

/** What the pointer does on the board, private too, reached the same way. */
function pointerOf(component: MapEditorPanelComponent): MapEditorPointer {
  return (component as unknown as { pointer: MapEditorPointer }).pointer;
}

/**
 * A board laid at the top left of the page, which takes the pointer without asking the page and is
 * a canvas the panel can draw the map on, as the one in its template is.
 */
function boardAtTopLeft(): { nativeElement: HTMLCanvasElement } {
  const canvas = document.createElement('canvas');
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0 }) as DOMRect;
  canvas.setPointerCapture = () => {};
  canvas.releasePointerCapture = () => {};
  return { nativeElement: canvas };
}

describe('MapEditorPanelComponent', () => {
  let fixture: ComponentFixture<MapEditorPanelComponent>;
  let component: MapEditorPanelComponent;
  let imageStorage: { addAsync: ReturnType<typeof vi.fn>; get: ReturnType<typeof vi.fn> };
  let table: { imageIdentifier: string; width: number; height: number; gridSize: number; gridType: GridType };
  let exportStub: ReturnType<typeof vi.fn<typeof exportSceneToBlob>>;
  let loadImage: ReturnType<typeof vi.fn<typeof loadRasterImage>>;
  let modalService: {
    option: unknown;
    title: string;
    resolve: ReturnType<typeof vi.fn>;
    open: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    imageStorage = { addAsync: vi.fn(), get: vi.fn() };
    table = { imageIdentifier: '', width: 0, height: 0, gridSize: 0, gridType: GridType.SQUARE };
    modalService = { option: undefined, title: '', resolve: vi.fn(), open: vi.fn().mockResolvedValue(null) };
    await TestBed.configureTestingModule({
      imports: [MapEditorPanelComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    TestBed.overrideProvider(PanelService, { useValue: { title: '' } });
    TestBed.overrideProvider(ImageStorage, { useValue: imageStorage });
    TestBed.overrideProvider(TabletopService, {
      useValue: { currentTable: table, currentTableFields: () => table, currentTableMembers: () => table },
    });
    TestBed.overrideProvider(ModalService, { useValue: modalService });
    exportStub = vi.fn(exportSceneToBlob);
    loadImage = vi.fn(loadRasterImage);
    TestBed.overrideProvider(SCENE_IMAGE_EXPORTER, { useValue: exportStub });
    TestBed.overrideProvider(RASTER_IMAGE_LOADER, { useValue: loadImage });
    fixture = TestBed.createComponent(MapEditorPanelComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    ImageStorage.instance.images.forEach((image) => ImageStorage.instance.delete(image.identifier));
    PeerCursor.myCursor = null!;
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('puts its keys first on the cheat sheet while it is open', () => {
    const scopes = TestBed.inject(ShortcutScopeService);
    expect(scopes.scopes()).toContain('mapEditor');
    fixture.destroy();
    expect(scopes.scopes()).not.toContain('mapEditor');
  });

  it('shows only the game-master notice to anyone else', () => {
    TestBed.inject(ObjectChangeService);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
    fixture.detectChanges();
    expect((component as unknown as { isGameMaster: () => boolean }).isGameMaster()).toBe(false);
    expect(fixture.nativeElement.querySelector('canvas')).toBeNull();
  });

  it('shows the canvas to the game master', () => {
    TestBed.inject(ObjectChangeService);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    fixture.detectChanges();
    expect((component as unknown as { isGameMaster: () => boolean }).isGameMaster()).toBe(true);
    expect(fixture.nativeElement.querySelector('canvas')).not.toBeNull();
  });

  describe('the one tool the function pen and eraser live under', () => {
    interface Railed {
      tools: { tool: string; key: string; label?: string; covers?: readonly string[] }[];
      toolLabelKey: (def: { tool: string; label?: string }) => string;
      isToolInHand: (def: { tool: string; covers?: readonly string[] }) => boolean;
      state: MapEditorState;
    }

    function railed(): Railed {
      return component as unknown as Railed;
    }

    it('puts one entry on the rail rather than two', () => {
      const functions = railed().tools.filter((def) => def.tool.startsWith('function'));

      expect(functions.map((def) => def.tool)).toEqual(['functionPaint']);
    });

    it('names that entry for the tool rather than for the pen', () => {
      const def = railed().tools.find((held) => held.tool === 'functionPaint')!;

      expect(railed().toolLabelKey(def)).toBe('feature.mapEditor.tools.function');
    });

    it('leaves no tool on the rail without a key to reach it by', () => {
      expect(railed().tools.every((def) => def.key.length > 0)).toBe(true);
    });

    it('keeps the rail lit while the eraser is the one in hand', () => {
      const def = railed().tools.find((held) => held.tool === 'functionPaint')!;
      railed().state.tool.set('functionErase');

      expect(railed().isToolInHand(def)).toBe(true);
    });

    it('does not light the rail for a tool of another kind', () => {
      const def = railed().tools.find((held) => held.tool === 'functionPaint')!;
      railed().state.tool.set('cellErase');

      expect(railed().isToolInHand(def)).toBe(false);
    });
  });

  it('sets the exported image as the table background', async () => {
    const blob = new Blob([new Uint8Array([1])], { type: 'image/webp' });
    exportStub.mockResolvedValue(blob);
    imageStorage.addAsync.mockResolvedValue({ identifier: 'img-1' });

    await (component as unknown as { setAsTable: () => Promise<void> }).setAsTable();

    expect(exportStub).toHaveBeenCalledOnce();
    expect(imageStorage.addAsync).toHaveBeenCalledWith(blob, { putBack: true });
    expect(table.imageIdentifier).toBe('img-1');
    expect(table.width).toBe(component['state'].current.cols);
    expect(table.height).toBe(component['state'].current.rows);
    expect(table.gridSize).toBe(component['state'].current.cellPx);
  });

  it('saves the exported image', async () => {
    const blob = new Blob([new Uint8Array([1])], { type: 'image/webp' });
    exportStub.mockResolvedValue(blob);
    imageStorage.addAsync.mockResolvedValue({ identifier: 'img-2' });

    await (component as unknown as { saveImage: () => Promise<void> }).saveImage();

    expect(imageStorage.addAsync).toHaveBeenCalledWith(blob, { putBack: true });
  });

  it('draws what stands on the map into the picture saved of it, until it is told not to', async () => {
    exportStub.mockResolvedValue(new Blob([new Uint8Array([1])], { type: 'image/webp' }));
    imageStorage.addAsync.mockResolvedValue({ identifier: 'img-3' });
    const panel = component as unknown as {
      saveImage: () => Promise<void>;
      setAsTable: () => Promise<void>;
      exportsThings: { set: (draws: boolean) => void };
    };
    const drawn = () => exportStub.mock.lastCall![2]!.asSeen;

    await panel.saveImage();
    expect(drawn()).toBe(true);
    await panel.setAsTable();
    expect(drawn()).toBe(false);
    panel.exportsThings.set(false);
    await panel.saveImage();
    expect(drawn()).toBe(false);
  });

  it('starts with the select tool', () => {
    expect(component['state'].tool()).toBe('select');
  });

  it('starts a new scene on a transparent background', () => {
    expect(component['state'].current.background).toBe('transparent');
  });

  it('toggles the background between transparent and the last colour', () => {
    const c = component as unknown as {
      toggleBackgroundTransparent: (transparent: boolean) => void;
      backgroundTransparent: () => boolean;
      backgroundColorValue: () => string;
    };
    component['state'].setBackground('#445566');
    expect(c.backgroundTransparent()).toBe(false);

    c.toggleBackgroundTransparent(true);
    expect(component['state'].current.background).toBe('transparent');
    expect(c.backgroundTransparent()).toBe(true);
    expect(c.backgroundColorValue()).toBe('#445566');

    c.toggleBackgroundTransparent(false);
    expect(component['state'].current.background).toBe('#445566');
    expect(c.backgroundTransparent()).toBe(false);
  });

  it('writes the grid type onto the table', async () => {
    const blob = new Blob([new Uint8Array([1])], { type: 'image/webp' });
    exportStub.mockResolvedValue(blob);
    imageStorage.addAsync.mockResolvedValue({ identifier: 'img-3' });
    component['state'].setGridType(GridType.HEX_VERTICAL);

    await (component as unknown as { setAsTable: () => Promise<void> }).setAsTable();

    expect(table.gridType).toBe(GridType.HEX_VERTICAL);
  });

  it('drags out a pentagon scaled to five vertices', () => {
    component['state'].shapeKind.set('pentagon');
    gestureOf(component).draftStart = { x: 0, y: 0 };
    (component as unknown as { draftCurrent: { x: number; y: number } }).draftCurrent = { x: 100, y: 80 };
    (
      pointerOf(component) as unknown as { commitShape: (x: number, y: number, w: number, h: number) => void }
    ).commitShape(0, 0, 100, 80);
    const layer = component['state'].current.layers.find((l) => l.kind === 'shape') as ShapeLayer;
    expect(layer.items[0].shape).toBe('polygon');
    expect(layer.items[0].points.length).toBe(10);
  });

  it('makes a stroke-only polyline of three vertices on its own layer', () => {
    component['state'].tool.set('line');
    component['state'].lineKind.set('polyline');
    component['state'].strokeDash.set('dashed');
    gestureOf(component).draftPoints = [0, 0, 50, 0, 50, 50];
    (pointerOf(component) as unknown as { commitDraftPolyline: () => void }).commitDraftPolyline();
    const shapeLayers = component['state'].current.layers.filter((l) => l.kind === 'shape') as ShapeLayer[];
    expect(shapeLayers.length).toBe(1);
    const item = shapeLayers[0].items[0];
    expect(item.shape).toBe('polyline');
    expect(item.fill).toBeNull();
    expect(item.stroke!.dash).toBe('dashed');
    expect(item.points).toEqual([0, 0, 50, 0, 50, 50]);
  });

  it('offers four kinds of line', () => {
    TestBed.inject(ObjectChangeService);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    component['state'].tool.set('line');
    fixture.detectChanges();
    const t = (component as unknown as { t: (k: string) => string }).t;
    const expected = ['straight', 'polyline', 'curve', 'closedCurve'].map((k) =>
      t('feature.mapEditor.props.lineKinds.' + k)
    );
    const titles = Array.from(fixture.nativeElement.querySelectorAll('button[title]')).map((b) =>
      (b as HTMLElement).getAttribute('title')
    );
    const kindTitles = titles.filter((title) => expected.includes(title as string));
    expect(kindTitles.length).toBe(4);
  });

  it('hands the same icon for a kind every time it is asked, so the page is not written again', () => {
    const icons = component as unknown as {
      shapeKinds: string[];
      lineKinds: string[];
      shapeKindSvg(kind: string): unknown;
      lineKindSvg(kind: string): unknown;
    };

    for (const kind of icons.shapeKinds) {
      expect(icons.shapeKindSvg(kind)).toBeTruthy();
      expect(icons.shapeKindSvg(kind)).toBe(icons.shapeKindSvg(kind));
    }
    for (const kind of icons.lineKinds) {
      expect(icons.lineKindSvg(kind)).toBeTruthy();
      expect(icons.lineKindSvg(kind)).toBe(icons.lineKindSvg(kind));
    }
  });

  it('makes a curve from clicked vertices and a press of enter', () => {
    component['state'].tool.set('line');
    component['state'].lineKind.set('curve');
    gestureOf(component).draftPoints = [0, 0, 50, 0, 50, 50];
    (pointerOf(component) as unknown as { commitDraftPolyline: () => void }).commitDraftPolyline();
    const shapeLayers = component['state'].current.layers.filter((l) => l.kind === 'shape') as ShapeLayer[];
    const item = shapeLayers[0].items[0];
    expect(item.shape).toBe('curve');
    expect(item.fill).toBeNull();
    expect(item.points).toEqual([0, 0, 50, 0, 50, 50]);
  });

  it('makes a closed curve of three vertices with the current fill', () => {
    component['state'].tool.set('line');
    component['state'].lineKind.set('closedCurve');
    component['state'].fillMode.set('solid');
    component['state'].solidColor.set('#123456');
    gestureOf(component).draftPoints = [0, 0, 50, 0, 50, 50];
    (pointerOf(component) as unknown as { commitDraftPolyline: () => void }).commitDraftPolyline();
    const shapeLayers = component['state'].current.layers.filter((l) => l.kind === 'shape') as ShapeLayer[];
    const item = shapeLayers[0].items[0];
    expect(item.shape).toBe('closedCurve');
    expect(item.fill).toEqual({ type: 'solid', color: '#123456' });
  });

  it('cancels the draft when the kind of line changes', () => {
    component['state'].tool.set('line');
    component['state'].lineKind.set('polyline');
    gestureOf(component).draftPoints = [0, 0, 50, 0];
    (component as unknown as { setLineKind: (k: string) => void }).setLineKind('straight');
    expect(gestureOf(component).draftPoints.length).toBe(0);
    expect(component['state'].lineKind()).toBe('straight');
  });

  it('resizes an image about its opposite corner and records one step of history', () => {
    component['state'].placeImage(
      { id: '', imageIdentifier: 'img', x: 100, y: 100, w: 80, h: 60, rotation: 0, opacity: 1 },
      '画像 1'
    );
    const layer = component['state'].current.layers.find((l) => l.kind === 'image') as ImageLayer;
    const id = layer.items[0].id;
    component['state'].selection.set({ layerId: layer.id, itemId: id });

    const c = pointerOf(component) as unknown as { resizeImageTo: (x: number, y: number) => void };
    const gesture = gestureOf(component);
    gesture.imageResize = { item: layer.items[0], anchorX: 60, anchorY: 70 };
    c.resizeImageTo(200, 170);
    c.resizeImageTo(260, 270);
    component['state'].endGesture();
    gesture.imageResize = null;

    expect(layer.items[0].w).toBe(200);
    expect(layer.items[0].h).toBe(200);
    expect(layer.items[0].x).toBe(160);
    expect(layer.items[0].y).toBe(170);

    component['state'].undo();
    const after = (component['state'].current.layers.find((l) => l.kind === 'image') as ImageLayer).items[0];
    expect(after.w).toBe(80);
    expect(after.h).toBe(60);
  });

  it('clamps a resize to eight pixels', () => {
    component['state'].placeImage(
      { id: '', imageIdentifier: 'img', x: 100, y: 100, w: 80, h: 60, rotation: 0, opacity: 1 },
      '画像 1'
    );
    const layer = component['state'].current.layers.find((l) => l.kind === 'image') as ImageLayer;
    component['state'].selection.set({ layerId: layer.id, itemId: layer.items[0].id });
    const c = pointerOf(component) as unknown as { resizeImageTo: (x: number, y: number) => void };
    const gesture = gestureOf(component);
    gesture.imageResize = { item: layer.items[0], anchorX: 60, anchorY: 70 };
    c.resizeImageTo(62, 71);
    expect(layer.items[0].w).toBe(8);
    expect(layer.items[0].h).toBe(8);
  });

  it('always exports without the grid', async () => {
    const blob = new Blob([new Uint8Array([1])], { type: 'image/webp' });
    exportStub.mockResolvedValue(blob);
    imageStorage.addAsync.mockResolvedValue({ identifier: 'img-grid' });

    await (component as unknown as { saveImage: () => Promise<void> }).saveImage();

    expect(exportStub).toHaveBeenCalledOnce();
    expect(exportStub.mock.calls[0][2]).toMatchObject({ drawGrid: false });
  });

  it('places an image on its own layer and keeps it pending', async () => {
    imageStorage.get.mockReturnValue({ url: 'blob:test' });
    const image = { naturalWidth: 256, naturalHeight: 128, width: 256, height: 128 } as HTMLImageElement;
    loadImage.mockResolvedValue(image);
    component['state'].pendingImageId.set('img-id');

    await (component as unknown as { placeImageAt: (x: number, y: number) => Promise<void> }).placeImageAt(200, 150);

    const layer = component['state'].current.layers.find((l) => l.kind === 'image') as ImageLayer;
    expect(layer.items.length).toBe(1);
    expect(layer.items[0].imageIdentifier).toBe('img-id');
    expect(layer.items[0].x).toBe(200);
    expect(layer.items[0].y).toBe(150);
    expect(component['state'].pendingImageId()).toBe('img-id');
  });

  it('paints the hex the point falls in', () => {
    component['state'].setGridType(GridType.HEX_VERTICAL);
    const scene = component['state'].current;
    const cell = pointToCell(scene.gridType, 130, 110, scene.cellPx);
    (pointerOf(component) as unknown as { paintSampleAt: (x: number, y: number, tool: string) => void }).paintSampleAt(
      130,
      110,
      'cellPaint'
    );
    const layer = component['state'].current.layers.find((l) => l.kind === 'cell') as {
      cells: Record<string, unknown>;
    };
    expect(Object.keys(layer.cells)).toEqual([cellKey(cell.col, cell.row)]);
  });

  it('recolours the selected stamp', () => {
    component['state'].stampId.set('door-single');
    component['state'].stampColor.set(null);
    component['state'].placeStamp(100, 100, 'スタンプ 1');
    const layer = component['state'].current.layers.find((l) => l.kind === 'stamp') as StampLayer;
    const id = layer.items[0].id;
    component['state'].selection.set({ layerId: layer.id, itemId: id });

    component['state'].updateSelectedStamp({ color: '#ff0000' });

    expect(layer.items[0].color).toBe('#ff0000');
  });

  it('puts the stamp colour back to automatic', () => {
    component['state'].stampId.set('door-single');
    component['state'].stampColor.set('#ff0000');
    component['state'].placeStamp(100, 100, 'スタンプ 1');
    const layer = component['state'].current.layers.find((l) => l.kind === 'stamp') as StampLayer;
    const id = layer.items[0].id;
    component['state'].selection.set({ layerId: layer.id, itemId: id });

    component['state'].updateSelectedStamp({ color: null });

    expect(layer.items[0].color).toBeNull();
  });

  it('commits a line with the current pattern when the stroke is set to use one', () => {
    component['state'].strokeFillMode.set('texture');
    component['state'].textureId.set('image:stroke-tex');
    component['state'].addShapeItem('line', [0, 0, 40, 40], null);
    const layer = component['state'].current.layers.find((l) => l.kind === 'shape') as ShapeLayer;
    expect(layer.items[0].stroke?.fill).toEqual({
      type: 'texture',
      textureId: 'image:stroke-tex',
      scale: component['state'].textureScale(),
      rotation: component['state'].textureRotation(),
    });
  });

  it('commits a line with no pattern when the stroke is set to a colour', () => {
    component['state'].strokeFillMode.set('color');
    component['state'].addShapeItem('line', [0, 0, 40, 40], null);
    const layer = component['state'].current.layers.find((l) => l.kind === 'shape') as ShapeLayer;
    expect(layer.items[0].stroke?.fill).toBeNull();
  });

  it('starts editing new text on a press with the text tool', () => {
    component['state'].tool.set('text');
    const c = component as unknown as {
      onPointerDown: (e: PointerEvent) => void;
      editingText: () => { itemId: string | null } | null;
      board: () => { nativeElement: HTMLCanvasElement } | undefined;
    };
    const board = boardAtTopLeft();
    (c as unknown as { board: () => { nativeElement: HTMLCanvasElement } }).board = () => board;
    c.onPointerDown({ button: 0, pointerId: 1, clientX: 64, clientY: 64 } as unknown as PointerEvent);
    expect(c.editingText()).not.toBeNull();
    expect(c.editingText()!.itemId).toBeNull();
  });

  it('raises the ground under a press and a drag of the relief brush, and keeps the stroke as one step', () => {
    component['state'].tool.set('relief');
    component['state'].reliefBrush.set({ kind: 'raise', radius: 1, strength: 0.5, layer: 'grass' });
    const c = component as unknown as {
      onPointerDown: (e: PointerEvent) => void;
      onPointerMove: (e: PointerEvent) => void;
      onPointerUp: (e: PointerEvent) => void;
      board: () => { nativeElement: HTMLCanvasElement } | undefined;
      tools: { tool: string }[];
    };
    const board = boardAtTopLeft();
    (c as unknown as { board: () => { nativeElement: HTMLCanvasElement } }).board = () => board;
    const cellPx = component['state'].current.cellPx;
    const at = (cells: number) => ({ button: 0, pointerId: 1, clientX: cells * cellPx, clientY: 4 * cellPx });

    c.onPointerDown(at(4) as unknown as PointerEvent);
    c.onPointerMove(at(4.1) as unknown as PointerEvent);
    c.onPointerMove(at(6) as unknown as PointerEvent);
    c.onPointerUp(at(6) as unknown as PointerEvent);

    const ground = groundSurfaceOf(sceneReliefChunks(component['state'].current));
    expect(ground.heightAt(4, 4)).toBe(0.5);
    expect(ground.heightAt(6, 4)).toBe(0.5);
    expect(ground.heightAt(5, 4)).toBe(0);
    expect(c.tools.some((def) => def.tool === 'relief')).toBe(true);

    component['state'].undo();

    expect(component['state'].current.layers.some((layer) => layer.kind === 'relief')).toBe(false);
  });

  it('sets a thing carried off the shelf down where it is let go of, and nowhere where it is taken away from the hand', () => {
    const { things } = component as unknown as { things: MapEditorThings };
    const setDown = vi.spyOn(things, 'setDown').mockReturnValue(true as never);
    (component as unknown as { stage: () => unknown }).stage = () => ({ nativeElement: document.body });
    const press = { button: 0, pointerId: 1, clientX: 0, clientY: 0 } as PointerEvent;
    const send = (type: string) => {
      const event = new PointerEvent(type, { bubbles: true, pointerId: 1 });
      Object.defineProperty(event, 'clientX', { value: 90 });
      document.body.dispatchEvent(event);
    };
    for (const [end, times] of [
      ['pointercancel', 0],
      ['pointerup', 1],
    ] as const) {
      component['carryFromShelf'](press);
      send('pointermove');
      send(end);
      expect(setDown).toHaveBeenCalledTimes(times);
    }
  });

  describe('as something else is taken up in the middle of a drag', () => {
    const at = (x: number, y: number) =>
      ({ button: 0, buttons: 1, pointerId: 1, clientX: x, clientY: y, preventDefault: () => {} }) as PointerEvent;

    /** Draws a terrace as far as a corner, without letting go of it. */
    function drawsTerrace(): void {
      const { cellPx } = component['state'].current;
      (component as unknown as { board: () => unknown }).board = () => boardAtTopLeft();
      component['setTool']('steps');
      TestBed.tick();
      component['onPointerDown'](at(1.5 * cellPx, 1.5 * cellPx));
      component['onPointerMove'](at(7.5 * cellPx, 7.5 * cellPx));
      expect(component['handling']()).toBe(true);
    }
    const raised = () => component['state'].whole.layers.filter(({ kind }) => kind === 'relief').length;

    it('has the hand let go of it first, whatever it is that is taken up', () => {
      const { state } = component as unknown as { state: MapEditorState };
      state.addStorey();
      state.toStorey(1);
      for (const takeUp of [() => state.toStorey(2), () => component['see3d'](true)]) {
        drawsTerrace();
        takeUp();
        expect([component['handling'](), component['steps'].move({ x: 9, y: 9 }), raised()]).toEqual([false, false, 1]);
        component['see3d'](false);
        state.toStorey(1);
        state.undo();
        expect(raised()).toBe(0);
      }
    });

    it('takes back what was being drawn, and nothing before it, with a step taken back', () => {
      const { state } = component as unknown as { state: MapEditorState };
      state.applyCommitted((scene) => void (scene.gridVisible = false));
      drawsTerrace();
      state.undo();
      expect([raised(), state.current.gridVisible, component['handling']()]).toEqual([0, false, false]);
    });
  });

  it('names the same cell while the pointer crosses one, and another when it leaves', () => {
    // The stamp tool is the shortest way through the move: it marks a draft and comes back.
    component['state'].tool.set('stamp');
    const c = component as unknown as {
      onPointerMove: (e: PointerEvent) => void;
      cursorCell: () => { col: number; row: number } | null;
      board: () => { nativeElement: HTMLCanvasElement } | undefined;
    };
    const board = boardAtTopLeft();
    (c as unknown as { board: () => { nativeElement: HTMLCanvasElement } }).board = () => board;
    const cellPx = component['state'].current.cellPx;

    c.onPointerMove({ clientX: 2, clientY: 2 } as unknown as PointerEvent);
    const first = c.cursorCell();
    c.onPointerMove({ clientX: 5, clientY: 5 } as unknown as PointerEvent);

    expect(first).not.toBeNull();
    expect(c.cursorCell()).toBe(first);

    c.onPointerMove({ clientX: cellPx * 2 + 2, clientY: cellPx * 2 + 2 } as unknown as PointerEvent);

    expect(c.cursorCell()).not.toBe(first);
  });

  describe('the view of the map', () => {
    /** The panel opened for the game master in a view of a size, laid out and drawn once. */
    async function openedIn(width: number, height: number): Promise<HTMLElement> {
      TestBed.inject(ObjectChangeService);
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      const sizes = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(height);
      fixture.detectChanges();
      await fixture.whenStable();
      sizes.mockRestore();
      return fixture.nativeElement as HTMLElement;
    }

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('opens with the whole map in view, a map smaller than the view at its own size', async () => {
      const scene = component['state'].current;
      const mapWidth = scene.cols * scene.cellPx;
      const mapHeight = scene.rows * scene.cellPx;

      await openedIn(mapWidth / 2 + 80, mapHeight + 80);

      expect(component['state'].zoom()).toBeCloseTo(0.5, 5);
      fixture.destroy();
    });

    it('does not blow a small map up as it opens, and fits it to the view from the button', async () => {
      const scene = component['state'].current;
      const host = await openedIn(scene.cols * scene.cellPx * 4, scene.rows * scene.cellPx * 4);
      expect(component['state'].zoom()).toBe(1);

      const sizes = vi
        .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
        .mockReturnValue(scene.cols * scene.cellPx * 2 + 80);
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(scene.rows * scene.cellPx * 4);
      (host.querySelector('[data-testid="map-editor-zoom-fit"]') as HTMLButtonElement).click();
      sizes.mockRestore();

      expect(component['state'].zoom()).toBeCloseTo(2, 5);
    });

    it('names a layer made for new work after its kind, or its role, in the reader language', async () => {
      await openedIn(800, 600);
      const state = component['state'];

      state.ensureLayerFor('cell');
      state.ensureFunctionLayerFor('moveCost');

      expect(state.current.layers.map((layer) => layer.name)).toEqual(['セル 1', '移動コスト 1']);
    });

    it('draws a map zoomed out at the size it is shown, and one zoomed in at its own size', async () => {
      const host = await openedIn(800, 600);
      const scene = component['state'].current;
      const board = host.querySelector('canvas')!;

      component['state'].zoom.set(0.5);
      fixture.detectChanges();
      await fixture.whenStable();
      expect([board.width, board.height]).toEqual([(scene.cols * scene.cellPx) / 2, (scene.rows * scene.cellPx) / 2]);

      component['state'].zoom.set(2);
      fixture.detectChanges();
      await fixture.whenStable();
      expect([board.width, board.height]).toEqual([scene.cols * scene.cellPx, scene.rows * scene.cellPx]);
    });

    it('forgets the cell the pointer was over once it leaves the map', async () => {
      const host = await openedIn(800, 600);
      component['cursorCell'].set({ col: 4, row: 2 });
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="map-editor-cursor-cell"]')?.textContent?.trim()).toBe('列4・行2');

      host.querySelector('canvas')!.dispatchEvent(new PointerEvent('pointerleave'));
      fixture.detectChanges();

      expect(host.querySelector('[data-testid="map-editor-cursor-cell"]')).toBeNull();
    });
  });

  it('adds a text item when there is text to add', () => {
    const c = component as unknown as {
      startTextEdit: (x: number, y: number, l: string | null, i: string | null, t: string) => void;
      commitTextEdit: () => void;
    };
    c.startTextEdit(40, 50, null, null, '');
    component['textDraft'].set('hello');
    c.commitTextEdit();
    const layer = component['state'].current.layers.find((l) => l.kind === 'text') as TextLayer;
    expect(layer.items.length).toBe(1);
    expect(layer.items[0].text).toBe('hello');
    expect(layer.items[0].x).toBe(40);
    expect(layer.items[0].y).toBe(50);
  });

  it('keeps the line breaks in multi-line text', () => {
    const c = component as unknown as {
      startTextEdit: (x: number, y: number, l: string | null, i: string | null, t: string) => void;
      commitTextEdit: () => void;
    };
    c.startTextEdit(0, 0, null, null, '');
    component['textDraft'].set('line1\nline2\nline3');
    c.commitTextEdit();
    const layer = component['state'].current.layers.find((l) => l.kind === 'text') as TextLayer;
    expect(layer.items[0].text).toBe('line1\nline2\nline3');
  });

  it('shows the inline editor while text is being edited', () => {
    TestBed.inject(ObjectChangeService);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    component['state'].tool.set('text');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[contenteditable]')).toBeNull();
    (
      component as unknown as {
        startTextEdit: (x: number, y: number, l: string | null, i: string | null, t: string) => void;
      }
    ).startTextEdit(10, 20, null, null, '');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[contenteditable]')).not.toBeNull();
  });

  it('adds nothing for an empty draft', () => {
    const c = component as unknown as {
      startTextEdit: (x: number, y: number, l: string | null, i: string | null, t: string) => void;
      commitTextEdit: () => void;
    };
    c.startTextEdit(40, 50, null, null, '');
    component['textDraft'].set('   ');
    c.commitTextEdit();
    const layer = component['state'].current.layers.find((l) => l.kind === 'text');
    expect(layer).toBeUndefined();
  });

  it('updates the text of an existing item', () => {
    component['state'].addTextItem(10, 20, 'old');
    const layer = component['state'].current.layers.find((l) => l.kind === 'text') as TextLayer;
    const item = layer.items[0];
    const c = component as unknown as {
      startTextEdit: (x: number, y: number, l: string | null, i: string | null, t: string) => void;
      commitTextEdit: () => void;
    };
    c.startTextEdit(item.x, item.y, layer.id, item.id, item.text);
    component['textDraft'].set('new');
    c.commitTextEdit();
    const after = component['state'].current.layers.find((l) => l.kind === 'text') as TextLayer;
    expect(after.items[0].text).toBe('new');
  });

  it('deletes an existing item emptied by an edit', () => {
    component['state'].addTextItem(10, 20, 'old');
    const layer = component['state'].current.layers.find((l) => l.kind === 'text') as TextLayer;
    const item = layer.items[0];
    const c = component as unknown as {
      startTextEdit: (x: number, y: number, l: string | null, i: string | null, t: string) => void;
      commitTextEdit: () => void;
    };
    c.startTextEdit(item.x, item.y, layer.id, item.id, item.text);
    component['textDraft'].set('');
    c.commitTextEdit();
    const after = component['state'].current.layers.find((l) => l.kind === 'text') as TextLayer;
    expect(after.items.length).toBe(0);
  });

  it('throws the edit away on cancel', () => {
    component['state'].addTextItem(10, 20, 'keep');
    const layer = component['state'].current.layers.find((l) => l.kind === 'text') as TextLayer;
    const item = layer.items[0];
    const c = component as unknown as {
      startTextEdit: (x: number, y: number, l: string | null, i: string | null, t: string) => void;
      cancelTextEdit: () => void;
      editingText: () => unknown;
    };
    c.startTextEdit(item.x, item.y, layer.id, item.id, item.text);
    component['textDraft'].set('changed');
    c.cancelTextEdit();
    expect(c.editingText()).toBeNull();
    const after = component['state'].current.layers.find((l) => l.kind === 'text') as TextLayer;
    expect(after.items[0].text).toBe('keep');
  });

  it('reads an older json file', async () => {
    const json = serializeScene(createScene(7, 6, 48));
    const file = { arrayBuffer: () => Promise.resolve(new TextEncoder().encode(json).buffer) };
    const input = { files: [file], value: 'x' };
    const event = { target: input } as unknown as Event;

    await (component as unknown as { onFileSelected: (e: Event) => Promise<void> }).onFileSelected(event);

    expect(component['state'].current.cols).toBe(7);
    expect(component['state'].current.rows).toBe(6);
  });
});

describe('MapEditorPanelComponent in the panel it is drawn in', () => {
  it('asks for the shelf to stand under the map where it has no room beside it, as on a phone', async () => {
    const askNarrowBelow = vi.fn((_width: number) => () => {});
    await TestBed.configureTestingModule({
      imports: [MapEditorPanelComponent],
      providers: [
        ...TEST_PROVIDERS,
        { provide: PanelBody, useValue: { fit: signal({ narrow: false, low: false }), askNarrowBelow } },
      ],
    }).compileComponents();

    TestBed.createComponent(MapEditorPanelComponent).detectChanges();

    const [[below]] = askNarrowBelow.mock.calls;
    expect(below).toBeGreaterThan(430);
    expect(below).toBeLessThan(1000);
  });
});

describe('buildShapeKindPoints', () => {
  function vertexCount(pts: string): number {
    return pts.trim() === '' ? 0 : pts.trim().split(' ').length;
  }

  it('returns points for all seven kinds', () => {
    const kinds = ['rect', 'ellipse', 'triangle', 'pentagon', 'hexagon', 'star5', 'star6'] as const;
    for (const kind of kinds) {
      if (kind === 'rect' || kind === 'ellipse') {
        expect(buildShapeKindPoints(kind as never)).toBe('');
      } else {
        expect(buildShapeKindPoints(kind)).not.toBe('');
      }
    }
  });

  it('gives a triangle three vertices', () => {
    expect(vertexCount(buildShapeKindPoints('triangle'))).toBe(3);
  });

  it('gives a pentagon five', () => {
    expect(vertexCount(buildShapeKindPoints('pentagon'))).toBe(5);
  });

  it('gives a hexagon six', () => {
    expect(vertexCount(buildShapeKindPoints('hexagon'))).toBe(6);
  });

  it('gives a five-pointed star ten', () => {
    expect(vertexCount(buildShapeKindPoints('star5'))).toBe(10);
  });

  it('gives a six-pointed star twelve', () => {
    expect(vertexCount(buildShapeKindPoints('star6'))).toBe(12);
  });

  it('alternates the outer and inner radius of a five-pointed star about its centre', () => {
    const pts = buildShapeKindPoints('star5')
      .trim()
      .split(' ')
      .map((p) => p.split(',').map(Number));
    for (let i = 0; i < pts.length; i += 1) {
      const d = Math.hypot(pts[i][0] - 12, pts[i][1] - 12);
      if (i % 2 === 0) {
        expect(d).toBeCloseTo(9, 1);
      } else {
        expect(d).toBeCloseTo(9 * 0.382, 1);
      }
    }
  });
});

describe('the icons of the kinds of shape and line', () => {
  it('draws a rectangle, an ellipse, and a polygon of the shape’s own points', () => {
    expect(shapeKindSvgMarkup('rect')).toContain('<rect ');
    expect(shapeKindSvgMarkup('ellipse')).toContain('<ellipse ');
    expect(shapeKindSvgMarkup('star5')).toContain(`<polygon points="${buildShapeKindPoints('star5')}"`);
  });

  it('draws each kind of line its own way, in the same box', () => {
    const drawn = (['straight', 'polyline', 'curve', 'closedCurve'] as const).map((kind) => lineKindSvgMarkup(kind));

    expect(drawn[0]).toContain('<line ');
    expect(drawn[1]).toContain('<polyline ');
    expect(drawn[2]).toContain('<path d="M3 18');
    expect(drawn[3]).toContain(' Z"');
    for (const markup of drawn) expect(markup).toContain('viewBox="0 0 24 24"');
  });
});
