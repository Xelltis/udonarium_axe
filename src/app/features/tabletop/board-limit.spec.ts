import { TestBed } from '@angular/core/testing';
import type { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { DoorService } from '@axe/application/tabletop/door.service';
import { FloorPictureService } from '@axe/application/tabletop/floor-picture.service';
import { GameTableService } from '@axe/application/tabletop/game-table.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import {
  type ContextMenuAction,
  type ContextMenuRadialGroup,
  ContextMenuService,
} from '@axe/application/ui/context-menu.service';
import { emitXmlLoaded } from '@axe/core/event/domain-events';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { DoorStyle, Terrain } from '@axe/domain/tabletop/terrain';
import { AgentGmTools } from '@axe/features/agent-tools/agent-gm-tools.service';
import { AgentKindTools } from '@axe/features/agent-tools/agent-kind-tools.service';
import type { CreateEntry } from '@axe/features/tabletop/create-menu/create-object-context-menu';
import { CreateObjectMenuService } from '@axe/features/tabletop/create-menu/create-object-menu.service';
import { buildGameTableMaskContextMenu } from '@axe/features/tabletop/game-table-mask/game-table-mask-context-menu';
import { GameTableSettingComponent } from '@axe/features/tabletop/game-table-setting/game-table-setting.component';
import { buildLightSourceContextMenuModel } from '@axe/features/tabletop/light-source/light-source-context-menu';
import { buildTableAmbienceContextMenuModel } from '@axe/features/tabletop/table-ambience/table-ambience-context-menu';
import { buildTerrainContextMenuModel } from '@axe/features/tabletop/terrain/terrain-context-menu';
import { keepBoardToMaster, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** One way the board is changed: what sets it off, through whichever window, menu, file or tool does. */
interface WayToChange {
  readonly name: string;
  readonly change: (board: Board) => unknown;
}

/** What a way changed: the board, or nothing on it. */
type Changed = 'the board' | 'nothing';

/** The board each way is tried on, laid afresh for each. */
interface Board {
  readonly table: GameTable;
  readonly other: GameTable;
  readonly block: Terrain;
  readonly door: Terrain;
  readonly mask: GameTableMask;
  readonly ambience: TableAmbience;
  readonly light: LightSource;
}

/** The kinds the board is made of that a way here may make, change or take away. */
const BOARD_KINDS = [GameTable, Terrain, GameTableMask, TableAmbience, LightSource, FloorPicture] as const;

/** What the create menu asks about before it makes it, in a window of its own: a picture, a deck, many dice. */
const ASKS_FIRST = ['floorPicture', 'deck', 'dice-many'];

/** Marks what a file brings in here, so that reading it is seen rather than done. */
const BROUGHT_IN = 'data-board-limit-spec';

const t = (key: string) => key;
const signal = new AbortController().signal;

describe('every way the board is changed, where the room keeps the board to the game master', () => {
  let cursor: PeerCursor;
  const read: string[] = [];

  const ai = (tool: string, args: Record<string, unknown>) =>
    TestBed.inject(AgentKindTools).handlers[tool](args, { signal });
  const gm = (tool: string, args: Record<string, unknown>) =>
    TestBed.inject(AgentGmTools).handlers[tool](args, { signal });
  const panel = () => TestBed.createComponent(GameTableSettingComponent).componentInstance;
  const inventory = { notifyInventoryUpdate: () => undefined } as unknown as GameObjectInventoryService;
  const createNothing = { menuAt: () => [] };

  /** What a file holds, written under a kind's name. */
  function written(tagName: string): Element {
    return new DOMParser().parseFromString(`<${tagName} ${BROUGHT_IN}=""/>`, 'application/xml').documentElement;
  }

  /** Makes every thing the create menu offers that is made at once, without asking which first. */
  function makeEvery(entries: readonly CreateEntry[]): void {
    for (const entry of entries) {
      if (ASKS_FIRST.includes(entry.id)) continue;
      entry.make?.({ x: 50, y: 50, z: 0 });
      makeEvery(entry.children ?? []);
    }
  }

  /**
   * Every entry a menu opened with these entries and groups shows this reader, as the menu service
   * leaves them, with the entries under them.
   */
  function shownFrom(menu: { actions: ContextMenuAction[]; radialGroups?: ContextMenuRadialGroup[] }) {
    const shown = { position: { x: 0, y: 0 }, actions: [] as ContextMenuAction[], radialGroups: [] };
    const place = {
      length: 0,
      injector: { get: () => class {} },
      createComponent: () => ({ injector: { get: () => shown }, onDestroy: () => undefined }),
    };
    (TestBed.inject(ContextMenuService) as unknown as { openComponent: (...args: unknown[]) => void }).openComponent(
      class {},
      { x: 1, y: 1 },
      menu.actions,
      menu.radialGroups ?? [],
      0,
      true,
      1,
      1,
      0,
      0,
      undefined,
      undefined,
      place
    );
    return [...shown.actions, ...(shown.radialGroups as ContextMenuRadialGroup[]).flatMap((group) => group.actions)];
  }

  /** Presses every entry shown, and every entry under one, as a reader going through the whole menu would. */
  function pressEvery(entries: readonly ContextMenuAction[]): void {
    for (const entry of entries) {
      if (entry.enabled === false) continue;
      try {
        entry.action?.();
      } catch {
        // A copy is read back from its XML, which happy-dom cannot do for every kind.
      }
      if (entry.subActions) pressEvery(entry.subActions);
    }
  }

  /**
   * Every way a reader changes the board, as the windows, menus, files and tools that change it go
   * through them: the table settings and their list, taking a table away, laying a picture on the floor,
   * bringing the board in from a file, the create menu, the menus of each kind the board is made of, and
   * the AI. A way added to change the board belongs here.
   */
  const WAYS_TO_CHANGE: readonly WayToChange[] = [
    {
      name: 'choosing another table from the table settings',
      change: (b) => panel().chooseGameTable(b.other.identifier),
    },
    { name: 'making a table in the table settings', change: () => panel().createGameTable() },
    { name: 'taking a table away', change: (b) => TestBed.inject(GameTableService).remove(b.other) },
    {
      name: 'laying a picture on the floor',
      change: (b) =>
        TestBed.inject(FloorPictureService).lay(
          b.table,
          { identifier: 'map', name: '地図', size: null },
          { x: 50, y: 50 }
        ),
    },
    { name: 'bringing a block in from a file', change: () => emitXmlLoaded({ xmlElement: written('terrain') }) },
    { name: 'bringing a table in from a file', change: () => emitXmlLoaded({ xmlElement: written('game-table') }) },
    {
      name: 'making what the create menu offers',
      change: () => makeEvery(TestBed.inject(CreateObjectMenuService).entries()),
    },
    {
      name: 'every entry of the menu of a block',
      change: (b) =>
        pressEvery(
          shownFrom(
            buildTerrainContextMenuModel(
              b.block,
              50,
              { x: 0, y: 0, z: 0 },
              inventory,
              createNothing,
              () => undefined,
              t
            )
          )
        ),
    },
    {
      name: 'every entry of the menu of a mask',
      change: (b) =>
        pressEvery(
          shownFrom({
            actions: buildGameTableMaskContextMenu({
              mask: b.mask,
              gridSize: 50,
              objectPosition: { x: 0, y: 0, z: 0 },
              inventoryService: inventory,
              createMenu: createNothing,
              onStartScratch: () => (b.mask.owner = PeerCursor.myUserId),
              onFinishScratch: () => undefined,
              onCancelScratch: () => undefined,
              onEdit: () => undefined,
              t,
            }),
          })
        ),
    },
    {
      name: 'every entry of the menu of an ambience',
      change: (b) => pressEvery(shownFrom(buildTableAmbienceContextMenuModel(b.ambience, 50, () => undefined, t))),
    },
    {
      name: 'every entry of the menu of a light',
      change: (b) => pressEvery(shownFrom(buildLightSourceContextMenuModel(b.light, 50, [], () => undefined, t))),
    },
    {
      name: 'an AI changing a block',
      change: (b) => ai('change_object', { kind: Terrain.aliasName, id: b.block.identifier, fields: { name: '大岩' } }),
    },
    { name: 'an AI making a block', change: () => ai('create_object', { kind: Terrain.aliasName }) },
    {
      name: 'an AI taking a mask away',
      change: (b) => ai('remove_object', { kind: GameTableMask.aliasName, id: b.mask.identifier }),
    },
    { name: 'an AI showing another table', change: (b) => gm('switch_table', { table: b.other.name }) },
  ];

  /** The ways a player uses the board as the game plays it, which are not changing it. */
  const WAYS_TO_PLAY: readonly WayToChange[] = [
    { name: 'opening a door', change: (b) => TestBed.inject(DoorService).toggle(b.door) },
    {
      name: 'an AI opening a door',
      change: (b) => ai('act_on_object', { kind: Terrain.aliasName, id: b.door.identifier, action: 'open_door' }),
    },
  ];

  /** Lays the board each way is tried on, with nothing left of the one before. */
  function lay(): Board {
    for (const kind of BOARD_KINDS)
      for (const object of ObjectStore.instance.getObjects(kind.aliasName)) object.destroy();
    const table = tableNamed('地上');
    const other = tableNamed('地下');
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const block = Terrain.create('岩', 1, 1, 1, 'rock.png', 'rock.png');
    block.location = { name: 'table', x: 100, y: 100 };
    const door = Terrain.create('扉', 1, 1, 2, 'wall.png', 'floor.png');
    door.doorStyle = DoorStyle.SWING;
    door.location = { name: 'table', x: 200, y: 200 };
    const mask = GameTableMask.create('霧', 5, 5, 100);
    const ambience = TableAmbience.create('沼', 'swamp', 4, 4);
    const light = LightSource.create('松明');
    for (const laid of [block, door, mask, ambience, light]) table.appendChild(laid);
    return { table, other, block, door, mask, ambience, light };
  }

  function tableNamed(name: string): GameTable {
    const table = new GameTable();
    table.name = name;
    table.width = 10;
    table.height = 10;
    table.gridSize = 50;
    table.initialize();
    return table;
  }

  /**
   * The board as it stands: the table in view, what files were read, and every thing it is made of, a
   * table by its own settings rather than by everything put on it.
   */
  function boardNow(): string {
    const things = BOARD_KINDS.flatMap((kind) =>
      ObjectStore.instance.getObjects(kind.aliasName).map((thing) => {
        const xml = thing.toXml();
        return thing instanceof GameTable ? xml.slice(0, xml.indexOf('>') + 1) : xml;
      })
    );
    return JSON.stringify([TableSelecter.instance.viewTableIdentifier, read, things.sort()]);
  }

  /**
   * What each way changed, and the ways that changed the board without asking the one place that
   * answers whether this reader may change it (`RolePermissionService.canEditBoard`, or `canHandle`
   * asked of a part of the board).
   */
  async function changedBy(
    ways: readonly WayToChange[]
  ): Promise<{ changed: Record<string, Changed>; unasked: string[] }> {
    const changed: Record<string, Changed> = {};
    const unasked: string[] = [];
    const permission = TestBed.inject(RolePermissionService);
    const asked = vi.spyOn(permission, 'canEditBoard');
    const handled = vi.spyOn(permission, 'canHandle');
    for (const way of ways) {
      const board = lay();
      read.length = 0;
      asked.mockClear();
      handled.mockClear();
      const before = boardNow();
      try {
        await way.change(board);
      } catch {
        // A tool refuses by throwing.
      }
      changed[way.name] = boardNow() === before ? 'nothing' : 'the board';
      if (changed[way.name] === 'the board' && asked.mock.calls.length < 1 && handled.mock.calls.length < 1) {
        unasked.push(way.name);
      }
    }
    asked.mockRestore();
    handled.mockRestore();
    return { changed, unasked };
  }

  function each(ways: readonly WayToChange[], changed: Changed): Record<string, Changed> {
    return Object.fromEntries(ways.map((way) => [way.name, changed]));
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GameTableSettingComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    cursor = sitAsPlayerInRoom('me');
    keepBoardToMaster(false);
    TestBed.inject(TabletopService);
    vi.spyOn(SoundEffect, 'play').mockImplementation(() => undefined);
    const serializer = ObjectSerializer.instance;
    const parse = serializer.parseXml.bind(serializer);
    vi.spyOn(serializer, 'parseXml').mockImplementation((xml) => {
      if (!(xml instanceof Element) || !xml.hasAttribute(BROUGHT_IN)) return parse(xml);
      read.push(xml.tagName);
      return null;
    });
  });

  afterEach(() => {
    keepBoardToMaster(false);
    for (const kind of BOARD_KINDS)
      for (const object of ObjectStore.instance.getObjects(kind.aliasName)) object.destroy();
    read.length = 0;
    PeerCursor.myCursor = null!;
    vi.restoreAllMocks();
  });

  it('changes nothing on the board any way for a player, where only the game master changes it', async () => {
    keepBoardToMaster(true);

    const { changed } = await changedBy(WAYS_TO_CHANGE);

    expect(changed).toEqual(each(WAYS_TO_CHANGE, 'nothing'));
  });

  it('changes the board every way for a player where the room lets players change it, each asking first', async () => {
    const { changed, unasked } = await changedBy(WAYS_TO_CHANGE);

    expect(changed).toEqual(each(WAYS_TO_CHANGE, 'the board'));
    expect(unasked).toEqual([]);
  });

  it('changes the board every way for the game master, where only the game master changes it', async () => {
    keepBoardToMaster(true);
    cursor.role = PeerRole.GameMaster;

    const { changed } = await changedBy(WAYS_TO_CHANGE);

    expect(changed).toEqual(each(WAYS_TO_CHANGE, 'the board'));
  });

  it('still lets a player use the board as the game plays it, where only the game master changes it', async () => {
    keepBoardToMaster(true);

    const { changed } = await changedBy(WAYS_TO_PLAY);

    expect(changed).toEqual(each(WAYS_TO_PLAY, 'the board'));
  });

  it('keeps a player from what the menus offer for changing the board, and the table settings to reading', () => {
    const permission = TestBed.inject(RolePermissionService);
    const settings = panel();

    expect([permission.menuSeat().editsBoard, settings.isReadOnly()]).toEqual([true, false]);
    keepBoardToMaster(true);
    expect([permission.menuSeat().editsBoard, settings.isReadOnly()]).toEqual([false, true]);
  });
});
