import { TestBed } from '@angular/core/testing';
import { BundledModelIntakeService } from '@axe/application/tabletop/bundled-model-intake.service';
import { FunctionalPaintService } from '@axe/application/tabletop/functional-paint.service';
import { bundledMapModels } from '@axe/core/storage/bundled-models';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { createScene } from '@axe/domain/map-editor/scene';
import { blockOfThing, type SceneThing, type ThingLook } from '@axe/domain/map-editor/scene-things';
import { serializeScene } from '@axe/domain/map-editor/serialize';
import { TableSnapshot } from '@axe/domain/map-editor/table-import';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { GridType } from '@axe/domain/tabletop/game-table';
import { GROUND_CHUNK_SAMPLE_COUNT } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { MapEditorFilesService } from '@axe/features/map-editor/editor/map-editor-files.service';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorStoreys } from '@axe/features/map-editor/editor/map-editor-storeys';
import type { exportSceneToBlob } from '@axe/infrastructure/map-editor/export-image';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MapEditorFilesService', () => {
  let files: MapEditorFilesService;
  let state: MapEditorState;
  let paint: FunctionalPaintService;

  function table(over: Partial<TableSnapshot> = {}): TableSnapshot {
    return {
      cols: 10,
      rows: 8,
      cellPx: 50,
      gridType: GridType.SQUARE,
      floorImageIdentifier: '',
      blockedCells: [],
      terrainBlocks: [],
      maskBlocks: [],
      moveCostBlocks: [],
      ambienceBlocks: [],
      triggerBlocks: [],
      ...over,
    };
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, MapEditorState, MapEditorStoreys, MapEditorFilesService],
    });
    files = TestBed.inject(MapEditorFilesService);
    state = TestBed.inject(MapEditorState);
    paint = TestBed.inject(FunctionalPaintService);
    state.newScene(10, 8, 50, 'transparent');
  });

  afterEach(() => vi.restoreAllMocks());

  it('opens a scene kept as bare JSON, and refuses a file that holds none', async () => {
    expect(await files.open(new Blob([serializeScene(createScene(7, 6, 48))]))).toBe(true);
    expect(state.current.cols).toBe(7);

    expect(await files.open(new Blob(['not a scene']))).toBe(false);
    expect(state.current.cols).toBe(7);
  });

  it('brings in the table that is out only once the user agrees', async () => {
    vi.spyOn(paint, 'snapshot').mockReturnValue(table({ cols: 12 }));

    expect(await files.bringInTable(() => Promise.resolve(false))).toBe('declined');
    expect(state.current.cols).toBe(10);

    expect(await files.bringInTable(() => Promise.resolve(true))).toBe('done');
    expect(state.current.cols).toBe(12);
  });

  it('calls what it reads off the table by the names the reader knows', async () => {
    vi.spyOn(paint, 'snapshot').mockReturnValue(table({ floorImageIdentifier: 'forest', blockedCells: ['1,1'] }));
    state.layerNameOf = (kind, role) => `${kind}/${role ?? ''}`;

    await files.bringInTable(() => Promise.resolve(true));

    expect(state.current.layers.map(({ name }) => name)).toEqual(['卓の床', 'function/moveCost']);
  });

  it('puts a map out without painting its floor afresh, unless the floor was changed since', async () => {
    vi.spyOn(paint, 'snapshot').mockReturnValue(table({ floorImageIdentifier: 'forest' }));
    vi.spyOn(paint, 'apply').mockReturnValue(new Map());
    const baked = vi.spyOn(files, 'bake').mockResolvedValue(ImageFile.createEmpty('baked'));
    await files.bringInTable(() => Promise.resolve(true));

    await expect(files.putOut(1)).resolves.toBe('done');
    expect(baked).not.toHaveBeenCalled();

    state.paintCell(1, 1);
    await files.putOut(2);
    await files.putOut(2);
    expect(baked.mock.calls).toEqual([[2]]);
  });

  it('paints the floor of a map begun anew, and goes on doing so until it is laid', async () => {
    vi.spyOn(paint, 'snapshot').mockReturnValue(table({ cols: 12 }));
    vi.spyOn(paint, 'apply').mockReturnValue(new Map());
    const baked = vi.spyOn(files, 'bake').mockResolvedValue(ImageFile.createEmpty('baked'));
    state.paintFunctionCell(1, 1);

    await expect(files.putOut(1)).resolves.toBe('gridMismatch');
    vi.mocked(paint.snapshot).mockReturnValue(table());
    await expect(files.putOut(1)).resolves.toBe('done');
    await expect(files.putOut(1)).resolves.toBe('done');
    expect(baked).toHaveBeenCalledTimes(2);
  });

  it('draws the storey in hand as whoever plays sees it, without what is out of sight and with a hidden door as a wall', async () => {
    const painted = vi.fn<typeof exportSceneToBlob>().mockResolvedValue(new Blob(['picture'], { type: 'image/webp' }));
    (files as unknown as { exportScene: typeof exportSceneToBlob }).exportScene = painted;
    vi.spyOn(TestBed.inject(ImageStorage), 'addAsync').mockResolvedValue(ImageFile.createEmpty('painted'));
    const made = (id: string, look: Partial<ThingLook> = {}): SceneThing => {
      const thing = bundledThing(placeableModelOf('plaster_wall')!, id);
      return { ...thing, id, x: 2, y: 2, look: { ...thing.look, ...look } };
    };
    state.addStorey((storey) => {
      const secret = made('secret', { wallLook: 'secret', doorStyle: 'slide' });
      storey.things = [made('seen'), made('unseen'), secret];
    });

    await files.bakeSeen(1, new Set(['unseen']));

    const [scene, , options] = painted.mock.calls[0];
    expect(options!.asSeen).toBe(true);
    expect(scene.things!.map(({ id }) => id)).toEqual(['seen', 'secret']);
    expect(scene.things![1].look).toMatchObject({ wallLook: '', doorStyle: 'none' });
    expect(state.current.things).toHaveLength(3);
  });

  it('says so where there is no table to bring in or lay what was painted on', async () => {
    vi.spyOn(paint, 'snapshot').mockReturnValue(null);

    expect(await files.bringInTable(() => Promise.resolve(true))).toBe('noTable');
    await expect(files.applyFunctions()).resolves.toBe('noTable');
  });

  it('lays nothing painted on a table of another size or grid', async () => {
    vi.spyOn(paint, 'snapshot').mockReturnValue(table({ cols: 12 }));
    const apply = vi.spyOn(paint, 'apply');

    await expect(files.applyFunctions()).resolves.toBe('gridMismatch');
    expect(apply).not.toHaveBeenCalled();
  });

  it('knows which block each thing set down was made as once it is laid, whatever is undone after', async () => {
    const { placement: _placement, altitude: _altitude, ...look } = DEFAULT_FUNCTION_SPEC.terrain;
    const chest = { id: 'chest', x: 2.5, y: 2.5, width: 1, depth: 1, turn: 0, lift: 0, look };
    vi.spyOn(paint, 'snapshot').mockReturnValue(table());
    vi.spyOn(paint, 'apply').mockReturnValue(new Map([['chest', 'made']]));
    state.applyCommitted((scene) => (scene.things = [chest]));

    await expect(files.applyFunctions()).resolves.toBe('done');
    expect(state.current.laid).toEqual({ chest: { identifier: 'made', as: chest } });

    state.undo();
    expect(state.current.things).toBeUndefined();
    expect(state.current.laid).toEqual({ chest: { identifier: 'made', as: chest } });
    state.redo();
    expect(state.current.things).toEqual([chest]);
    expect(Object.keys(state.current.laid!)).toEqual(['chest']);
  });

  it('counts the blocks of another place left on the table, and takes them off it only when told to', async () => {
    const block = (identifier: string, col: number) => ({
      ...{ identifier, col, row: 1, width: 1, height: 1 },
      spec: DEFAULT_FUNCTION_SPEC.terrain,
    });
    vi.spyOn(paint, 'snapshot').mockReturnValue(table({ terrainBlocks: [block('a', 1), block('b', 3)] }));
    vi.spyOn(files, 'bake').mockResolvedValue(ImageFile.createEmpty('baked'));
    const apply = vi.spyOn(paint, 'apply').mockReturnValue(new Map());
    expect(files.strangersOnTable()).toEqual({ blocks: 2, ground: false });

    await files.putOut(1, true);
    expect([...apply.mock.calls[0][0].things!.remove].sort()).toEqual(['a', 'b']);

    await files.bringInTable(() => Promise.resolve(true));
    expect(files.strangersOnTable()).toEqual({ blocks: 0, ground: false });
  });

  it('counts no block as of another place that is a thing of the map, though the table holds its model as a file', async () => {
    const crate = { ...bundledThing(placeableModelOf('prop_crate')!, '木箱'), id: 'c', x: 3.5, y: 3.5 };
    const grid = cellGridOf(10, 8, 50, GridType.SQUARE);
    const held = `${bundledMapModels()['prop_crate']}${'0'.repeat(48)}`;
    const intake = TestBed.inject(BundledModelIntakeService);
    vi.spyOn(intake, 'identifiersOf').mockResolvedValue(new Map([['prop_crate', held]]));
    const block = blockOfThing(crate, grid, () => held)!;
    state.newScene(10, 8, 50, 'transparent');
    state.applyCommitted((scene) => (scene.things = [crate]));
    const terrainBlocks = [{ ...block, identifier: 'own' }];
    vi.spyOn(paint, 'snapshot').mockReturnValue(table({ cols: 10, rows: 8, cellPx: 50, terrainBlocks }));
    vi.spyOn(files, 'bake').mockResolvedValue(ImageFile.createEmpty('baked'));
    const apply = vi.spyOn(paint, 'apply').mockReturnValue(new Map());
    expect(files.strangersOnTable()).toEqual({ blocks: 0, ground: false });

    await files.putOut(1, true);
    expect(apply.mock.calls[0][0].things).toMatchObject({ add: [], remove: [], found: [{ identifier: 'own' }] });
  });

  it('levels the hills of another place only where told to clear, and where the map says nothing of the ground', async () => {
    const hill = { cx: 0, cy: 0, heights: new Int16Array(GROUND_CHUNK_SAMPLE_COUNT).fill(64), paint: null };
    vi.spyOn(paint, 'snapshot').mockReturnValue(table({ groundChunks: [hill] }));
    vi.spyOn(files, 'bake').mockResolvedValue(ImageFile.createEmpty('baked'));
    const apply = vi.spyOn(paint, 'apply').mockReturnValue(new Map());
    expect(files.strangersOnTable()).toEqual({ blocks: 0, ground: true });

    await files.putOut(1, true);
    const [level] = apply.mock.calls[0][0].ground!;
    expect(level.heights.every((height) => height === 0)).toBe(true);

    state.current.paintedRelief = true;
    expect(files.strangersOnTable()).toEqual({ blocks: 0, ground: false });
  });

  describe('laying 3D objects painted', () => {
    function paintObjects(): void {
      state.functionRole.set('object');
      state.paintFunctionCell(1, 1);
      state.endGesture();
    }

    it('reads no model into the room for a table on another grid, or where there is no table', async () => {
      paintObjects();
      const read = vi.spyOn(TestBed.inject(BundledModelIntakeService), 'identifiersOf');
      const snapshot = vi.spyOn(paint, 'snapshot').mockReturnValue(table({ cols: 12 }));

      await expect(files.applyFunctions()).resolves.toBe('gridMismatch');
      snapshot.mockReturnValue(null);
      await expect(files.applyFunctions()).resolves.toBe('noTable');

      expect(read).not.toHaveBeenCalled();
    });

    it('lays nothing at all where a model cannot be read, rather than taking the objects laid before away', async () => {
      paintObjects();
      vi.spyOn(TestBed.inject(BundledModelIntakeService), 'identifiersOf').mockResolvedValue(
        new Map([['tree_oak', '']])
      );
      vi.spyOn(paint, 'snapshot').mockReturnValue(table());
      const apply = vi.spyOn(paint, 'apply');

      await expect(files.applyFunctions()).resolves.toBe('modelMissing');
      expect(apply).not.toHaveBeenCalled();
    });

    it('lays the objects drawn as the model the room holds them under', async () => {
      paintObjects();
      vi.spyOn(TestBed.inject(BundledModelIntakeService), 'identifiersOf').mockResolvedValue(
        new Map([['tree_oak', 'held-oak']])
      );
      vi.spyOn(paint, 'snapshot').mockReturnValue(table());
      const apply = vi.spyOn(paint, 'apply').mockReturnValue(new Map());

      await expect(files.applyFunctions()).resolves.toBe('done');
      expect(apply.mock.calls[0][0].terrain.add.every((block) => block.spec.model === 'held-oak')).toBe(true);
    });
  });
});
