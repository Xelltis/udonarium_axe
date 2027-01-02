import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { EditorTool } from '@axe/domain/map-editor/editor-tool';
import { cellCenter } from '@axe/domain/map-editor/grid-cells';
import { serializeScene } from '@axe/domain/map-editor/serialize';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { cellCenterOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { MapEditorPanelComponent } from '@axe/features/map-editor/editor/map-editor-panel.component';
import { MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('building rooms in the map editor', () => {
  let fixture: ComponentFixture<MapEditorPanelComponent>;
  let host: HTMLElement;
  let state: MapEditorState;
  let rooms: MapEditorRooms;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    fixture = TestBed.createComponent(MapEditorPanelComponent);
    host = fixture.nativeElement as HTMLElement;
    state = fixture.debugElement.injector.get(MapEditorState);
    rooms = fixture.debugElement.injector.get(MapEditorRooms);
    await fixture.whenStable();
    state.newScene(30, 20, 50, 'transparent');
    state.zoom.set(1);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    PeerCursor.myCursor = null!;
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  const known = <T extends HTMLElement>(id: string) => host.querySelector<T>(`[data-testid="${id}"]`);
  async function click(id: string): Promise<void> {
    known(id)!.click();
    await fixture.whenStable();
  }
  async function key(name: string): Promise<void> {
    const code = name.length === 1 ? `Key${name.toUpperCase()}` : name;
    host.dispatchEvent(new KeyboardEvent('keydown', { key: name, code, bubbles: true }));
    await fixture.whenStable();
  }

  function send(type: string, [x, y]: readonly [number, number], init: PointerEventInit = {}): void {
    const board = host.querySelector('canvas')!;
    board.setPointerCapture = () => {};
    board.releasePointerCapture = () => {};
    board.dispatchEvent(
      new PointerEvent(type, { bubbles: true, pointerId: 1, clientX: x * 50, clientY: y * 50, ...init })
    );
  }
  async function drag(from: readonly [number, number], to: readonly [number, number] = from): Promise<void> {
    send('pointerdown', from, { button: 0, buttons: 1 });
    if (to !== from) send('pointermove', to, { buttons: 1 });
    send('pointerup', to);
    await fixture.whenStable();
  }

  /** What each tool that builds is drawn from and to, for what it builds to lie over the middle of the map. */
  const DRAWN: Partial<Record<EditorTool, readonly [readonly [number, number], readonly [number, number]]>> = {
    room: [
      [6.5, 4.5],
      [22.5, 14.5],
    ],
    wall: [
      [6.5, 9.5],
      [22.5, 9.5],
    ],
    garden: [
      [6.5, 4.5],
      [22.5, 14.5],
    ],
    ship: [
      [4.5, 5.5],
      [25.5, 13.5],
    ],
    tower: [
      [14.5, 9.5],
      [18.5, 9.5],
    ],
    sewer: [
      [6.5, 9.5],
      [22.5, 9.5],
    ],
    pyramid: [
      [14.5, 9.5],
      [20.5, 9.5],
    ],
  };
  const TOOLS = Object.keys(DRAWN) as EditorTool[];

  it('has all the tools of its group told of in these specs', () => {
    const building = fixture.componentInstance['toolGroups']().find(({ id }) => id === 'building')!;
    expect([...building.tools].sort()).toEqual([...TOOLS].sort());
  });

  it.each(TOOLS)('calls off what is being drawn with %s with Escape, the map as it was before it', async (tool) => {
    state.current.things = [];
    state.tool.set(tool);
    await fixture.whenStable();
    const before = serializeScene(state.current);
    const [from, to] = DRAWN[tool]!;
    send('pointerdown', from, { button: 0, buttons: 1 });
    send('pointermove', to, { buttons: 1 });
    await key('Escape');
    send('pointermove', to, { buttons: 1 });
    send('pointerup', to);
    await fixture.whenStable();
    expect(serializeScene(state.current)).toBe(before);
    expect(state.canUndo()).toBe(false);

    await drag(from, to);
    expect([tool, state.current.things!.length > 0]).toEqual([tool, true]);
  });

  it.each(['ship', 'tower', 'sewer', 'pyramid'] as const)(
    'leaves what a hand put there and what is held in place where %s is built over a room fitted out',
    async (tool) => {
      const chest = bundledThing(placeableModelOf('prop_chestWood')!, 'chest');
      const at = { ...chest, x: 14.5, y: 9.5 };
      state.current.things = [
        { ...at, id: 'fitted', fitting: true },
        { ...at, id: 'pinned', fitting: true, pinned: true },
        { ...at, id: 'own' },
      ];
      state.tool.set(tool);
      await fixture.whenStable();
      const [from, to] = DRAWN[tool]!;
      await drag(from, to);
      const left = state.whole.things!.map(({ id }) => id).filter((id) => ['fitted', 'pinned', 'own'].includes(id));
      expect(state.whole.things!.length).toBeGreaterThan(3);
      expect(left).toEqual(['pinned', 'own']);
    }
  );

  it('builds a room in three strokes of the hand: the tool, corner to corner, and what fits it out', async () => {
    await click('map-editor-group-building');
    await drag([4.5, 4.5], [14.5, 13.5]);
    expect(rooms.room()?.cells.size).toBe(72);
    expect(known('map-editor-room-card')).not.toBeNull();
    const bare = state.current.things!.length;
    await click('map-editor-room-fit');

    expect(rooms.isFitted()).toBe(true);
    expect(state.current.things!.length).toBeGreaterThan(bare);
    await click('map-editor-room-bare');
    expect(state.current.things!.length).toBe(bare);
  });

  it('takes a press that shook a little for a press, and offers what a wall may be made', async () => {
    await key('d');
    await drag([4.5, 4.5], [14.5, 13.5]);
    await drag([8.98, 4.5], [9.04, 4.5]);

    expect(rooms.wall()?.opening).toBe('wall');
    await click('map-editor-room-door');
    expect(rooms.wall()?.opening).toBe('door');
    expect(known('map-editor-room-door')?.getAttribute('aria-pressed')).toBe('true');
    await click('map-editor-room-thing');
    expect(state.tool()).toBe('select');
    expect(known('map-editor-details')).not.toBeNull();
  });

  it('moves the room picked by the arrows, takes it away with Delete, and lets go of it with Escape', async () => {
    await key('d');
    await drag([4.5, 4.5], [9.5, 9.5]);
    await key('ArrowRight');
    expect(rooms.roomBox()?.col).toBe(5);
    await key('Escape');
    expect(rooms.room()).toBeNull();
    expect(known('map-editor-room-bar')).toBeNull();
    await drag([7.5, 7.5]);
    await key('Delete');
    expect(state.current.things).toEqual([]);
  });

  it('draws a wall with its own tool, and lets go of what is picked as the tool is changed', async () => {
    await key('w');
    await drag([3.5, 3.5], [9.5, 3.5]);
    expect(state.current.things?.map(({ width, depth }) => [width, depth])).toEqual([[7, 1]]);
    await key('d');
    await drag([5.5, 3.5]);
    expect(rooms.wall()).not.toBeNull();
    await key('v');
    expect(rooms.isPicked()).toBe(false);
  });

  it.each([GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
    'builds on the cells drawn under the hand, and stands things in the middle of them, on a grid of kind %s',
    async (gridType) => {
      state.setGridType(gridType);
      const drawn = (col: number, row: number): readonly [number, number] => {
        const { x, y } = cellCenter(gridType, col, row, 50);
        return [x / 50, y / 50];
      };
      await key('d');
      await drag(drawn(4, 4), drawn(9, 9));
      expect(rooms.roomBox()).toEqual({ col: 4, row: 4, width: 6, height: 6 });

      const at = drawn(6, 4);
      await drag(at);
      const { x, y } = cellCenterOf(rooms.grid(), cellIndexOf(rooms.grid(), 6, 4));
      expect(rooms.wall()?.cell).toBe(cellIndexOf(rooms.grid(), 6, 4));
      const shown = state.shownAt(x / 50, y / 50);
      expect([shown.x / 50, shown.y / 50]).toEqual([expect.closeTo(at[0], 6), expect.closeTo(at[1], 6)]);
      expect(rooms.pickedThing()).toMatchObject({ x: expect.closeTo(x / 50, 6), y: expect.closeTo(y / 50, 6) });
    }
  );

  it('lays water with its own tool, and paints what the cells do with the other as before', async () => {
    await click('map-editor-group-function');
    const role = state.functionRole();
    await key('a');
    await click('map-editor-look-water_mud');
    await drag([3.5, 3.5], [8.5, 3.5]);
    const [water] = state.current.layers;
    expect(water).toMatchObject({ kind: 'function', role: 'ambience', name: expect.stringContaining('水') });

    await click('map-editor-group-function');
    expect(state.functionRole()).toBe(role);
    state.setActiveLayer(water.id);
    await fixture.whenStable();
    expect(state.tool()).toBe('look');
    expect(known('map-editor-look-water_mud')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('says so where a room was drawn too small to be one', async () => {
    await key('d');
    await drag([4.5, 4.5], [5.5, 9.5]);
    expect(state.current.things ?? []).toEqual([]);
    expect(known('map-editor-notices')?.textContent).toContain('3×3');
  });
});
