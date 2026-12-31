import { TestBed } from '@angular/core/testing';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { MapDraftStore } from '@axe/core/storage/map-draft-store';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { MapEditorDraftsService } from '@axe/features/map-editor/editor/map-editor-drafts.service';
import { MapEditorFilesService } from '@axe/features/map-editor/editor/map-editor-files.service';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorStoreys } from '@axe/features/map-editor/editor/map-editor-storeys';
import { MemoryDatabases } from '@axe/testing/memory-database';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const { placement: _placement, altitude: _altitude, ...look } = DEFAULT_FUNCTION_SPEC.terrain;

function chest(id: string, x = 5.5): SceneThing {
  return { id, x, y: 5.5, width: 1, depth: 1, turn: 0, lift: 0, look: { ...look, name: '宝箱', height: 1 } };
}

describe('MapEditorDraftsService', () => {
  let table: GameTable;

  /** An editor opened anew, as the panel opens one: the table read, and then what was put by for it. */
  async function open() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, MapEditorState, MapEditorStoreys, MapEditorFilesService, MapEditorDraftsService],
    });
    const editor = {
      state: TestBed.inject(MapEditorState),
      files: TestBed.inject(MapEditorFilesService),
      drafts: TestBed.inject(MapEditorDraftsService),
      isResumed: false,
    };
    await editor.files.bringInTable(() => Promise.resolve(true));
    editor.isResumed = await editor.drafts.takeUp();
    return editor;
  }

  /** Lets what was changed come to rest and be kept. */
  async function rest(): Promise<void> {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(500);
  }

  function block(name: string, x: number): Terrain {
    const terrain = Terrain.create(name, 1, 1, 1, '', '');
    terrain.location = { name: 'table', x, y: 100 };
    table.appendChild(terrain);
    return terrain;
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.stubGlobal('indexedDB', new MemoryDatabases());
    MapDraftStore.instance.reset();
    table = new GameTable();
    table.name = '地下1階';
    table.width = 20;
    table.height = 15;
    table.gridSize = 50;
    table.imageIdentifier = 'forest';
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    table.destroy();
    MapDraftStore.instance.reset();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('waits for nothing on a table just read, and keeps nothing of it', async () => {
    block('木箱', 100);
    const { drafts } = await open();
    await rest();

    expect(drafts.waiting()).toBe(0);
    expect(drafts.mayPutOut()).toBe(false);
    expect(await MapDraftStore.instance.list()).toEqual([]);
  });

  it('goes on with what was set down and never put out once the editor is opened again', async () => {
    block('木箱', 100);
    const first = await open();
    await rest();
    first.state.applyCommitted((scene) => (scene.things = [...scene.things!, chest('made')]));
    await rest();
    expect(first.drafts.waiting()).toBe(1);
    expect(first.drafts.kept()).toBe('kept');

    const second = await open();
    await rest();
    expect(second.isResumed).toBe(true);
    expect(second.drafts.resumed()).not.toBeNull();
    expect(second.state.current.things!.map(({ look: { name } }) => name)).toEqual(['木箱', '宝箱']);
    expect(second.drafts.waiting()).toBe(1);
  });

  it('keeps a change made the very moment before the editor is closed', async () => {
    block('木箱', 100);
    const first = await open();
    await rest();
    first.state.applyCommitted((scene) => (scene.things = [...scene.things!, chest('made')]));
    TestBed.tick();

    const second = await open();
    expect(second.state.current.things).toHaveLength(2);
  });

  it('takes the table as it stands by now, with only what was changed in the map laid over it', async () => {
    const crate = block('木箱', 100);
    const first = await open();
    await rest();
    first.state.applyCommitted((scene) => (scene.things = [...scene.things!, chest('made')]));
    await rest();
    crate.location = { name: 'table', x: 400, y: 100 };
    block('樽', 600);

    const second = await open();
    expect(second.state.current.things!.map(({ look: { name }, x }) => [name, x])).toEqual([
      ['木箱', 8.5],
      ['宝箱', 5.5],
      ['樽', 12.5],
    ]);
    await rest();
    expect(second.drafts.waiting()).toBe(1);
  });

  it('knows the table again in a room read from a file, where everything goes by another identifier', async () => {
    block('木箱', 100);
    const first = await open();
    await rest();
    first.state.applyCommitted((scene) => (scene.things = [...scene.things!, chest('made')]));
    await rest();

    const old = table;
    table = new GameTable();
    Object.assign(table, { name: old.name, width: 20, height: 15, gridSize: 50, imageIdentifier: 'forest' });
    table.initialize();
    old.destroy();
    block('木箱', 100);
    TableSelecter.instance.viewTableIdentifier = table.identifier;

    const second = await open();
    expect(second.isResumed).toBe(true);
    await rest();
    expect(second.drafts.waiting()).toBe(1);
  });

  it('offers what was put by for a table that looks nothing like it any more, and drops it when told to', async () => {
    const crate = block('木箱', 100);
    const first = await open();
    await rest();
    first.state.applyCommitted((scene) => (scene.things = [...scene.things!, chest('made')]));
    await rest();
    crate.destroy();

    const second = await open();
    expect(second.isResumed).toBe(false);
    expect(second.drafts.offered()).not.toBeNull();
    expect(second.state.current.things).toBeUndefined();
    await second.drafts.takeOffered();
    expect(second.state.current.things).toHaveLength(2);
    await rest();

    const third = await open();
    await third.drafts.dropOffered();
    expect(await MapDraftStore.instance.list()).toEqual([]);
  });

  it('lets go of what it kept once the table has all of it, or the change was undone', async () => {
    block('木箱', 100);
    const { state, files, drafts } = await open();
    await rest();
    state.applyCommitted((scene) => (scene.things = [...scene.things!, chest('made')]));
    await rest();
    state.undo();
    await rest();
    expect(await MapDraftStore.instance.list()).toEqual([]);

    state.redo();
    await rest();
    expect(await MapDraftStore.instance.list()).toHaveLength(1);
    await expect(files.applyFunctions()).resolves.toBe('done');
    await rest();
    expect(drafts.waiting()).toBe(0);
    expect(await MapDraftStore.instance.list()).toEqual([]);
  });

  it('says so where this device keeps nothing', async () => {
    block('木箱', 100);
    const { state, drafts } = await open();
    await rest();
    vi.spyOn(MapDraftStore.instance, 'put').mockResolvedValue(false);
    state.applyCommitted((scene) => (scene.things = [...scene.things!, chest('made')]));
    await rest();
    expect(drafts.kept()).toBe('refused');
  });

  it('waits again for a map taken back off the table, and not once it is laid there again', async () => {
    const crate = block('木箱', 100);
    const { state, files, drafts } = await open();
    const history = TestBed.inject(TableHistoryService);
    await history.start();
    await rest();
    state.applyCommitted((scene) => (scene.things = [{ ...scene.things![0], x: 9.5 }, chest('made')]));
    await files.applyFunctions();
    expect(crate.location.x).toBe(450);
    expect(table.children).toHaveLength(2);

    files.takeBack!();
    await rest();
    expect(crate.location.x).toBe(100);
    expect(table.children).toHaveLength(1);
    expect(drafts.waiting()).toBe(2);

    history.redo();
    await rest();
    expect(crate.location.x).toBe(450);
    expect(drafts.waiting()).toBe(0);
  });
});
