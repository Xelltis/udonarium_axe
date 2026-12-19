import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { DOOR_STYLES, Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';
import {
  encodeSlopeSides,
  FLAT_TOP_SLOPE_SIDES,
  legacySlopeDirection,
  parseSlopeSides,
  SlopeDirection,
  SlopeSide,
} from '@axe/domain/tabletop/terrain-slope';
import { CreateObjectMenu } from '@axe/features/tabletop/create-menu/create-object-context-menu';
import { buildTerrainContextMenuModel, TerrainDoorHands } from '@axe/features/tabletop/terrain/terrain-context-menu';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

const t = createSyncTranslate('ja');

interface MutableTerrain {
  width: number;
  depth: number;
  altitude: number;
  isAltitudeIndicate: boolean;
  isLocked: boolean;
  isSlope: boolean;
  slopeDirection: SlopeDirection;
  hasWall: boolean;
  isSurfaceShading: boolean;
  isDropShadow: boolean;
  isTiledTexture: boolean;
  passage: string;
  doorStyle: string;
  isDoorOpen: boolean;
  isDoor: boolean;
  isDoorLocked: boolean;
  mode: TerrainViewState;
  parent: null;
  clone: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
  slopeSideNames: string;
  slopeSides: SlopeSide[];
  hasFaceImage: boolean;
  clearFaceImages: ReturnType<typeof vi.fn>;
  setDoor: Terrain['setDoor'];
}

function makeTerrain(overrides: Partial<MutableTerrain> = {}): MutableTerrain {
  const terrain: MutableTerrain = {
    width: 1,
    depth: 1,
    altitude: 0,
    isAltitudeIndicate: false,
    isLocked: false,
    isSlope: false,
    slopeDirection: SlopeDirection.NONE,
    hasWall: true,
    isSurfaceShading: false,
    isDropShadow: false,
    isTiledTexture: false,
    passage: '',
    doorStyle: 'none',
    isDoorOpen: false,
    isDoor: false,
    isDoorLocked: false,
    mode: TerrainViewState.ALL,
    parent: null,
    clone: vi.fn(() => ({ location: { x: 0, y: 0 }, isLocked: false, update: vi.fn() })),
    destroy: vi.fn(),
    slopeSideNames: '',
    slopeSides: [],
    hasFaceImage: true,
    clearFaceImages: vi.fn(),
    setDoor: Terrain.prototype.setDoor,
    ...overrides,
  };
  // The real block turns its slope on and off with the sides, which the menu writes.
  Object.defineProperty(terrain, 'slopeSides', {
    get(): SlopeSide[] {
      return terrain.isSlope ? parseSlopeSides(terrain.slopeSideNames, terrain.slopeDirection) : [];
    },
    set(sides: readonly SlopeSide[]) {
      terrain.slopeSideNames = encodeSlopeSides(sides);
      terrain.slopeDirection = legacySlopeDirection(sides);
      terrain.isSlope = sides.length > 0;
    },
  });
  return terrain;
}

function makeService(): GameObjectInventoryService {
  return { notifyInventoryUpdate: vi.fn() } as unknown as GameObjectInventoryService;
}

function makeActionService(): CreateObjectMenu {
  return { menuAt: vi.fn(() => []) } as CreateObjectMenu;
}

const names = (a: { name: string }[]) => a.map((x) => x.name);

describe('buildTerrainContextMenuModel()', () => {
  it('groups every terrain action for the rotating menu', () => {
    const overlapAction = { name: '重なり' };
    const surfaceAction = { name: '北壁へ移動' };
    const model = buildTerrainContextMenuModel(
      makeTerrain() as unknown as Terrain,
      50,
      { x: 0, y: 0, z: 0 },
      makeService(),
      makeActionService(),
      vi.fn(),
      t,
      [overlapAction],
      [surfaceAction]
    );

    expect(model.radialGroups.map((group) => group.name)).toEqual([
      '地形・扉',
      '見た目・照明',
      '移動・作成',
      'オブジェクト操作',
    ]);
    expect(model.radialGroups.find((group) => group.name === '移動・作成')?.actions).toContain(surfaceAction);
    expect(model.radialGroups.find((group) => group.name === 'オブジェクト操作')?.actions).toContain(overlapAction);
    expect(model.actions).toContain(surfaceAction);
    const ordinaryActions = model.actions.filter((action) => action.name.length > 0);
    const radialActions = model.radialGroups.flatMap((group) => group.actions);
    expect(new Set(radialActions)).toEqual(new Set(ordinaryActions));
  });

  it('offers how the block takes a piece walking at it in the shape group, and sets the one chosen', () => {
    const terrain = makeTerrain();
    const model = () =>
      buildTerrainContextMenuModel(
        terrain as unknown as Terrain,
        50,
        { x: 0, y: 0, z: 0 },
        makeService(),
        makeActionService(),
        vi.fn(),
        t
      );
    const passages = () => model().actions.find((item) => item.name === '通り抜け')!.subActions!;

    expect(names(passages())).toEqual([
      '◉ 自動（壁と厚みで決める）',
      '○ 通れない（薄い板でも塞ぐ）',
      '○ 通れる（床の高さで通り抜ける）',
    ]);
    expect(names(model().radialGroups.find((group) => group.name === '地形・扉')!.actions)).toContain('通り抜け');

    passages()[1].action!();
    expect(terrain.passage).toBe('shut');
    expect(passages()[1].name.startsWith('◉')).toBe(true);

    passages()[2].action!();
    expect(terrain.passage).toBe('open');

    passages()[0].action!();
    expect(terrain.passage).toBe('');
  });

  it('offers three items for the altitude', () => {
    const menu = buildTerrainContextMenuModel(
      makeTerrain() as unknown as Terrain,
      50,
      { x: 0, y: 0, z: 0 },
      makeService(),
      makeActionService(),
      vi.fn(),
      t
    ).actions;
    expect(menu[0].name).toBe('高度設定');
    expect(menu[0].subActions?.length).toBe(3);
  });

  it('offers to tile a stretched texture and to stretch a tiled one', () => {
    const build = (isTiledTexture: boolean) =>
      buildTerrainContextMenuModel(
        makeTerrain({ isTiledTexture }) as unknown as Terrain,
        50,
        { x: 0, y: 0, z: 0 },
        makeService(),
        makeActionService(),
        vi.fn(),
        t
      ).actions;

    expect(names(build(false))).toContain('テクスチャをタイル貼りにする');
    expect(names(build(true))).toContain('テクスチャを引き伸ばしに戻す');
  });

  it('flips the tiling when that item is chosen', () => {
    const terrain = makeTerrain();
    const menu = buildTerrainContextMenuModel(
      terrain as unknown as Terrain,
      50,
      { x: 0, y: 0, z: 0 },
      makeService(),
      makeActionService(),
      vi.fn(),
      t
    ).actions;

    menu.find((item) => item.name === 'テクスチャをタイル貼りにする')?.action?.();

    expect(terrain.isTiledTexture).toBe(true);
  });

  describe('what a hand may do to a door', () => {
    const hands = (overrides: Partial<TerrainDoorHands> = {}): TerrainDoorHands => ({
      toggle: vi.fn(),
      findsLocked: false,
      setLocked: null,
      ...overrides,
    });
    const build = (overrides: Partial<MutableTerrain>, doorHands: TerrainDoorHands = hands()) =>
      buildTerrainContextMenuModel(
        makeTerrain(overrides) as unknown as Terrain,
        50,
        { x: 0, y: 0, z: 0 },
        makeService(),
        makeActionService(),
        vi.fn(),
        t,
        [],
        [],
        undefined,
        [],
        doorHands
      );
    const door = { isDoor: true, doorStyle: 'swing' };

    it('offers to open a door and to shut an open one, neither to a plain wall, and neither where the seat may not', () => {
      expect(names(build(door).actions)).toContain('扉を開く');
      expect(names(build({ ...door, isDoorOpen: true }).actions)).toContain('扉を閉じる');
      expect(names(build({}).actions)).not.toContain('扉を開く');
      expect(names(build(door, hands({ toggle: null })).actions)).not.toContain('扉を開く');
      expect(names(build(door, hands({ toggle: null })).actions)).not.toContain('鍵がかかっていて開かない');
    });

    it('opens or shuts the door as it is handed, when that item is chosen', () => {
      const toggle = vi.fn();
      const menu = build(door, hands({ toggle })).actions;

      menu.find((item) => item.name === '扉を開く')?.action?.();

      expect(toggle).toHaveBeenCalledTimes(1);
    });

    it('says a door the hand finds locked is locked, in place of opening or shutting it, and does nothing when chosen', () => {
      const lockedDoor = { ...door, isDoorLocked: true };
      for (const open of [false, true]) {
        const menu = build({ ...lockedDoor, isDoorOpen: open }, hands({ toggle: null, findsLocked: true }));
        const said = menu.actions.find((item) => item.name === '鍵がかかっていて開かない');

        expect(said).toEqual({ name: '鍵がかかっていて開かない', enabled: false });
        expect(names(menu.actions)).not.toContain('扉を開く');
        expect(names(menu.actions)).not.toContain('扉を閉じる');
        expect(menu.radialGroups.find((group) => group.name === '地形・扉')?.actions).toContain(said);
      }
      expect(names(build({}, hands({ toggle: null, findsLocked: true })).actions)).not.toContain(
        '鍵がかかっていて開かない'
      );
    });

    it('offers the master to lock a door and to unlock a locked one, beside opening it', () => {
      const setLocked = vi.fn();
      const unlocked = build(door, hands({ setLocked })).actions;
      const locked = build({ ...door, isDoorLocked: true }, hands({ toggle: null, findsLocked: true, setLocked }));

      expect(names(unlocked)).toEqual(expect.arrayContaining(['扉を開く', '扉に鍵をかける']));
      expect(names(unlocked)).not.toContain('扉の鍵を開ける');
      unlocked.find((item) => item.name === '扉に鍵をかける')!.action!();
      expect(setLocked).toHaveBeenLastCalledWith(true);

      expect(names(locked.actions)).toEqual(expect.arrayContaining(['鍵がかかっていて開かない', '扉の鍵を開ける']));
      expect(names(locked.actions)).not.toContain('扉に鍵をかける');
      expect(locked.radialGroups.find((group) => group.name === '地形・扉')?.actions.map((a) => a.name)).toContain(
        '扉の鍵を開ける'
      );
      locked.actions.find((item) => item.name === '扉の鍵を開ける')!.action!();
      expect(setLocked).toHaveBeenLastCalledWith(false);
    });

    it('offers no lock to a seat that may not lock, nor on a block that is no door', () => {
      const lockNames = ['扉に鍵をかける', '扉の鍵を開ける'];
      const player = names(build({ ...door, isDoorLocked: true }, hands({ toggle: null, findsLocked: true })).actions);
      const wall = names(build({ isDoorLocked: true }, hands({ setLocked: vi.fn() })).actions);

      for (const name of lockNames) {
        expect(player).not.toContain(name);
        expect(wall).not.toContain(name);
      }
    });

    it('keeps the lock of a door apart from holding the block in place', () => {
      const menu = names(build({ ...door, isLocked: true }, hands({ setLocked: vi.fn() })).actions);

      expect(menu).toEqual(expect.arrayContaining(['固定解除', '扉に鍵をかける']));
    });
  });

  it('shuts a door made no door, and leaves one made a door of another kind as it stood', () => {
    const terrain = makeTerrain({ isDoor: true, doorStyle: 'swing', isDoorOpen: true });
    const styles = () =>
      buildTerrainContextMenuModel(
        terrain as unknown as Terrain,
        50,
        { x: 0, y: 0, z: 0 },
        makeService(),
        makeActionService(),
        vi.fn(),
        t
      ).actions.find((item) => item.name === '扉の開き方')!.subActions!;

    styles().find((entry) => entry.name.endsWith('横にスライド'))!.action!();
    expect(terrain.doorStyle).toBe('slide');
    expect(terrain.isDoorOpen).toBe(true);

    styles().find((entry) => entry.name.endsWith('扉ではない'))!.action!();
    expect(terrain.doorStyle).toBe('none');
    expect(terrain.isDoorOpen).toBe(false);
  });

  it('offers every way for a door to open, and none at all', () => {
    const menu = buildTerrainContextMenuModel(
      makeTerrain() as unknown as Terrain,
      50,
      { x: 0, y: 0, z: 0 },
      makeService(),
      makeActionService(),
      vi.fn(),
      t
    ).actions;
    const styles = menu.find((item) => item.name === '扉の開き方');

    // Not a door, plus every way one can open. A piece that is not a door cannot be turned round.
    expect(styles?.subActions?.length).toBe(DOOR_STYLES.length + 1);
    expect(styles?.subActions?.map((entry) => entry.name.slice(2)).sort()).toEqual(
      ['上へ上がる', '下へ沈む', '扉ではない', '開き戸', '横にスライド'].sort()
    );
  });

  it('offers to unlock what is locked and to lock what is not', () => {
    const lockedMenu = buildTerrainContextMenuModel(
      makeTerrain({ isLocked: true }) as unknown as Terrain,
      50,
      { x: 0, y: 0, z: 0 },
      makeService(),
      makeActionService(),
      vi.fn(),
      t
    ).actions;
    expect(names(lockedMenu)).toContain('固定解除');

    const unlockedMenu = buildTerrainContextMenuModel(
      makeTerrain({ isLocked: false }) as unknown as Terrain,
      50,
      { x: 0, y: 0, z: 0 },
      makeService(),
      makeActionService(),
      vi.fn(),
      t
    ).actions;
    expect(names(unlockedMenu)).toContain('固定する');
  });

  function slopeMenu(terrain: MutableTerrain, sides?: readonly SlopeSide[]) {
    const menu = buildTerrainContextMenuModel(
      terrain as unknown as Terrain,
      50,
      { x: 0, y: 0, z: 0 },
      makeService(),
      makeActionService(),
      vi.fn(),
      t,
      [],
      [],
      sides
    ).actions;
    return menu.find((entry) => entry.name === '傾斜');
  }

  function pick(terrain: MutableTerrain, label: string, sides?: readonly SlopeSide[]) {
    const entry = slopeMenu(terrain, sides)?.subActions?.find((sub) => sub.name.includes(label));
    expect(entry).toBeDefined();
    entry?.action?.();
  }

  it('offers no slope, each of the four sides of a square block, and every side at once', () => {
    const slope = slopeMenu(makeTerrain());

    expect(slope).toBeDefined();
    expect(slope?.subActions?.map((sub) => sub.name)).toEqual([
      '◉  なし',
      '',
      '☐ 北',
      '☐ 東',
      '☐ 南',
      '☐ 西',
      '',
      '☐ 全方向（角錐）',
    ]);
  });

  it('slopes the block to the side picked, and leaves an older peer its one direction', () => {
    const terrain = makeTerrain();

    pick(terrain, '北');

    expect(terrain.isSlope).toBe(true);
    expect(terrain.slopeSides).toEqual(['n']);
    expect(terrain.slopeDirection).toBe(SlopeDirection.TOP);
  });

  it('adds a second side, and takes one away again', () => {
    const terrain = makeTerrain();

    pick(terrain, '北');
    pick(terrain, '西');
    expect(terrain.slopeSides).toEqual(['n', 'w']);

    pick(terrain, '北');
    expect(terrain.slopeSides).toEqual(['w']);
  });

  it('raises a pyramid with every side, and flattens the block again', () => {
    const terrain = makeTerrain();

    pick(terrain, '全方向');
    expect(terrain.slopeSides).toEqual(['n', 'e', 's', 'w']);

    pick(terrain, '全方向');
    expect(terrain.isSlope).toBe(false);
    expect(terrain.slopeSides).toEqual([]);
  });

  it('marks the sides a block already slopes to', () => {
    const terrain = makeTerrain();
    pick(terrain, '南');

    expect(slopeMenu(terrain)?.subActions?.map((sub) => sub.name)).toEqual(expect.arrayContaining(['☑ 南', '☐ 北']));
  });

  it('offers the six sides a hex block has', () => {
    const terrain = makeTerrain();

    const slope = slopeMenu(terrain, FLAT_TOP_SLOPE_SIDES);

    expect(slope?.subActions?.map((sub) => sub.name).filter((name) => name.startsWith('☐'))).toEqual([
      '☐ 北',
      '☐ 北東',
      '☐ 南東',
      '☐ 南',
      '☐ 南西',
      '☐ 北西',
      '☐ 全方向（角錐）',
    ]);
  });

  it('turns a hex block down one of its own sides', () => {
    const terrain = makeTerrain();

    pick(terrain, '北東', FLAT_TOP_SLOPE_SIDES);

    expect(terrain.slopeSides).toEqual(['ne']);
    expect(terrain.slopeDirection).toBe(SlopeDirection.NONE);
    expect(terrain.isSlope).toBe(true);
  });

  it('offers to hide the walls that are shown and to show the ones that are hidden', () => {
    const withWall = buildTerrainContextMenuModel(
      makeTerrain({ hasWall: true }) as unknown as Terrain,
      50,
      { x: 0, y: 0, z: 0 },
      makeService(),
      makeActionService(),
      vi.fn(),
      t
    ).actions;
    expect(names(withWall)).toContain('壁を非表示');

    const noWall = buildTerrainContextMenuModel(
      makeTerrain({ hasWall: false }) as unknown as Terrain,
      50,
      { x: 0, y: 0, z: 0 },
      makeService(),
      makeActionService(),
      vi.fn(),
      t
    ).actions;
    expect(names(noWall)).toContain('壁を表示');
  });

  it('offers to show or hide the shadow by which it casts', () => {
    const noShadow = buildTerrainContextMenuModel(
      makeTerrain({ isDropShadow: false }) as unknown as Terrain,
      50,
      { x: 0, y: 0, z: 0 },
      makeService(),
      makeActionService(),
      vi.fn(),
      t
    ).actions;
    expect(names(noShadow)).toContain('影を表示');

    const withShadow = buildTerrainContextMenuModel(
      makeTerrain({ isDropShadow: true }) as unknown as Terrain,
      50,
      { x: 0, y: 0, z: 0 },
      makeService(),
      makeActionService(),
      vi.fn(),
      t
    ).actions;
    expect(names(withShadow)).toContain('影を非表示');
  });

  it('hands the terrain to the editor', () => {
    const terrain = makeTerrain();
    const onEdit = vi.fn();
    const menu = buildTerrainContextMenuModel(
      terrain as unknown as Terrain,
      50,
      { x: 0, y: 0, z: 0 },
      makeService(),
      makeActionService(),
      onEdit,
      t
    ).actions;
    menu.find((m) => m.name === '地形設定を編集')!.action!();
    expect(onEdit).toHaveBeenCalledWith(terrain);
  });

  it('destroys the terrain', () => {
    const terrain = makeTerrain();
    const menu = buildTerrainContextMenuModel(
      terrain as unknown as Terrain,
      50,
      { x: 0, y: 0, z: 0 },
      makeService(),
      makeActionService(),
      vi.fn(),
      t
    ).actions;
    menu.find((m) => m.name === '削除する')!.action!();
    expect(terrain.destroy).toHaveBeenCalled();
  });
});

describe('turning a block to glass from the menu', () => {
  function menuFor(terrain: MutableTerrain, onEdit = vi.fn()) {
    return {
      actions: buildTerrainContextMenuModel(
        terrain as unknown as Terrain,
        50,
        { x: 0, y: 0, z: 0 },
        makeService(),
        makeActionService(),
        onEdit,
        t
      ).actions,
      onEdit,
    };
  }

  it('offers to take the pictures off a block that wears any', () => {
    const terrain = makeTerrain({ hasFaceImage: true });

    const entry = menuFor(terrain).actions.find((action) => action.name === 'テクスチャを外して透明にする');

    expect(entry).toBeDefined();
    entry!.action!();
    expect(terrain.clearFaceImages).toHaveBeenCalled();
  });

  it('offers a block that is already glass the sheet it would be dressed from', () => {
    const terrain = makeTerrain({ hasFaceImage: false });
    const { actions, onEdit } = menuFor(terrain);

    expect(names(actions)).not.toContain('テクスチャを外して透明にする');
    const entry = actions.find((action) => action.name === 'テクスチャを選ぶ（透明をやめる）');

    expect(entry).toBeDefined();
    entry!.action!();
    expect(onEdit).toHaveBeenCalledWith(terrain);
  });

  it('puts it with the rest of how a block looks in the rotating menu', () => {
    const model = buildTerrainContextMenuModel(
      makeTerrain() as unknown as Terrain,
      50,
      { x: 0, y: 0, z: 0 },
      makeService(),
      makeActionService(),
      vi.fn(),
      t
    );
    const look = model.radialGroups.find((group) => group.name === '見た目・照明')!;

    expect(names(look.actions)).toContain('テクスチャを外して透明にする');
  });
});
