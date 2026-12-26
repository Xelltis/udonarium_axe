import { TestBed } from '@angular/core/testing';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { EngagementZoneService } from '@axe/application/tabletop/engagement-zone.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { resetPeerContextProvider, setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { switchesOf, switchOf } from '@axe/domain/tabletop/board-switch/board-switch';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { stashOf } from '@axe/domain/tabletop/board-switch/concealment';
import { MAX_SWITCH_BGS } from '@axe/domain/tabletop/board-switch/switch-definition';
import {
  LAST_SWITCH_MINUTE,
  MAX_SWITCH_AREA_RADIUS,
  MAX_SWITCH_CLOCK_STEPS,
  MAX_SWITCH_DEAL,
  MAX_SWITCH_PERIOD,
} from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { MAX_SWITCH_TIMER_SECONDS } from '@axe/domain/tabletop/board-switch/switch-nested-action';
import { MAX_SWITCH_CELL } from '@axe/domain/tabletop/board-switch/switch-read';
import { FloorPicture, MAX_FLOOR_PICTURES } from '@axe/domain/tabletop/floor-picture';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellColRow, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { ensureFogMemoryOn } from '@axe/domain/tabletop/fog/fog-memory';
import { GameTable, GridSnapStyle, GridType } from '@axe/domain/tabletop/game-table';
import { GROUND_CHUNK_SAMPLE_COUNT } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { ensureGroundFieldOn } from '@axe/domain/tabletop/ground/ground-field';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { ensureMoveBlockMapOn } from '@axe/domain/tabletop/move/move-block-map';
import { TableMoveCost } from '@axe/domain/tabletop/table-move-cost';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { PLAIN_TOP_DOWN_LOOK, TOP_DOWN_ADVICE_ATTRIBUTE, topDownAdviceOf } from '@axe/domain/tabletop/top-down-look';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { zonesOn } from '@axe/domain/tabletop/zone/engagement-zone';
import { AgentKindTools } from '@axe/features/agent-tools/agent-kind-tools.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const GRID = 50;
const signal = new AbortController().signal;

describe('AgentMapKinds', () => {
  let tools: AgentKindTools;
  let table: GameTable;

  function call(tool: string, args: Record<string, unknown> = {}): unknown {
    return tools.handlers[tool](args, { signal });
  }

  function seat(role: PeerRole): void {
    PeerCursor.myCursor.role = role;
  }

  beforeEach(() => {
    setPeerContextProvider({
      peerContext: { userId: 'ai-user' } as IPeerContext,
      peerContexts: [],
      peerIds: [],
      peerId: 'ai-peer',
    });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'ai-user';
    seat(PeerRole.GameMaster);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.name = '地上';
    table.width = 20;
    table.height = 15;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    tools = TestBed.inject(AgentKindTools);
  });

  afterEach(() => {
    Config.instance.zoneEnabled = null;
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    resetPeerContextProvider();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  /**
   * Hides the cells west of a column under fog nobody has explored, as a seat that is not the master sees
   * it: the cells the screen shows (`VisionService.isCellShown`), which a stretch of ground is shown by,
   * and any point of the table.
   */
  function fogWestOf(col: number): void {
    const vision = TestBed.inject(VisionService);
    vi.spyOn(vision, 'isHiddenByFog').mockImplementation((x) => x < col * GRID);
    vi.spyOn(vision as unknown as { hidesGround(): boolean }, 'hidesGround').mockReturnValue(true);
    vi.spyOn(vision, 'isCellShown').mockImplementation(
      (grid, index) => index >= 0 && cellColRow(grid, index).col >= col
    );
  }

  describe('game-table', () => {
    it('lays on a table a picture just added, which nobody has filed under a tag', () => {
      ImageStorage.instance.add('fresh');

      call('change_object', {
        kind: 'game-table',
        id: table.identifier,
        fields: { picture: 'fresh', background_picture: 'fresh', north_wall_picture: 'fresh' },
      });

      expect([table.imageIdentifier, table.backgroundImageIdentifier, table.northWallImageIdentifier]).toEqual([
        'fresh',
        'fresh',
        'fresh',
      ]);
      ImageStorage.instance.delete('fresh');
    });

    it('makes a table without switching to it, writes its settings as the panel does, and takes it away', () => {
      const made = call('create_object', {
        kind: 'game-table',
        fields: {
          name: '地下',
          width: 30,
          grid_type: 'hex_vertical',
          snap: 'vertex',
          darkness: true,
          darkness_level: 50,
          weather: 'rain',
          fog_colour: '#112233',
          grid_colour: '#ff0000',
          music_on_show: 'stop',
        },
      }) as { id: string };
      const underground = ObjectStore.instance.get<GameTable>(made.id)!;

      expect(made).toMatchObject({
        name: '地下',
        in_view: false,
        width: 30,
        grid_type: 'hex_vertical',
        snap: 'vertex',
        darkness_level: 50,
        weather: 'rain',
        grid_shown: true,
        music_on_show: 'stop',
      });
      expect([underground.gridType, underground.gridSnap, underground.gridSnapStyle]).toEqual([
        GridType.HEX_VERTICAL,
        true,
        GridSnapStyle.VERTEX,
      ]);
      expect([underground.darknessLevel, underground.gridColor, underground.tableBgm]).toEqual([
        0.5,
        '#ff0000e6',
        'stop',
      ]);
      expect(TableSelecter.instance.viewTableIdentifier).toBe(table.identifier);
      expect(call('list_objects', { kind: 'game-table' })).toEqual([
        { id: table.identifier, name: '地上' },
        { id: made.id, name: '地下' },
      ]);

      expect(call('change_object', { kind: 'game-table', id: made.id, fields: { snap: 'off' } })).toMatchObject({
        snap: 'off',
      });
      expect(call('remove_object', { kind: 'game-table', id: made.id })).toEqual({
        removed: { id: made.id, name: '地下' },
      });
      expect(ObjectStore.instance.getObjects(GameTable)).toEqual([table]);
    });

    it('lays weather as hard on the ground as said, its wind blowing the nearest of the eight ways', () => {
      const laid = call('change_object', {
        kind: 'game-table',
        id: table.identifier,
        fields: { weather: 'petals', weather_ground: 80, weather_wind: 200 },
      });

      expect(laid).toMatchObject({ weather: 'petals', weather_ground: 80, weather_wind: 180 });
      expect([table.weatherKind, table.weatherGround, table.weatherWind]).toEqual(['petals', 0.8, 180]);
    });

    it('takes the grid off one wall and leaves it on the others, as the panel does', () => {
      expect(
        call('change_object', { kind: 'game-table', id: table.identifier, fields: { north_wall_grid: false } })
      ).toMatchObject({ north_wall_grid: false, east_wall_grid: true, south_wall_grid: true, west_wall_grid: true });
      expect([table.northWallGrid, table.eastWallGrid, table.southWallGrid, table.westWallGrid]).toEqual([
        false,
        true,
        true,
        true,
      ]);
    });

    it('keeps the last table, as the panel does', () => {
      expect(() => call('remove_object', { kind: 'game-table', id: table.identifier })).toThrow(/last table/);
      expect(ObjectStore.instance.get(table.identifier)).toBe(table);
    });

    it('keeps a table one of whose boards holds a piece this seat may not handle, and says so', () => {
      const other = new GameTable();
      other.initialize();
      const board = WhiteBoard.create('board', 4, 3, 1);
      other.appendChild(board);
      const piece = GameCharacter.create('piece', 1, '');
      piece.location = { name: 'table', x: 30, y: 40, surface: board.identifier };
      const permission = TestBed.inject(RolePermissionService);
      const handles = permission.canHandle.bind(permission);
      const spy = vi.spyOn(permission, 'canHandle').mockImplementation((object) => object !== piece && handles(object));
      onTestFinished(() => spy.mockRestore());

      expect(() => call('remove_object', { kind: 'game-table', id: other.identifier })).toThrow(
        /not this seat’s to take off/
      );
      expect(ObjectStore.instance.get(other.identifier)).toBe(other);
    });

    it('copies a table with what is laid on it under a name no table has, leaving the view where it was', () => {
      const trap = new TableTrigger();
      trap.initialize();
      table.appendChild(trap);

      const copied = call('act_on_object', {
        kind: 'game-table',
        id: table.identifier,
        action: 'duplicate',
        args: { name: '地上' },
      }) as { made: { id: string; name: string } };
      const copy = ObjectStore.instance.get<GameTable>(copied.made.id)!;

      expect(copied.made.name).toBe('地上 (2)');
      expect(copy.children.some((child) => child instanceof TableTrigger)).toBe(true);
      expect(TableSelecter.instance.viewTableIdentifier).toBe(table.identifier);
    });

    it('lets a player set what the table panel lets them, and keeps the billboard for the game master', () => {
      seat(PeerRole.Player);

      expect(
        call('change_object', { kind: 'game-table', id: table.identifier, fields: { recommends_flat: true } })
      ).toMatchObject({ recommends_flat: true });
      expect(() =>
        call('change_object', { kind: 'game-table', id: table.identifier, fields: { image_billboard: true } })
      ).toThrow(/Only the game master's seat may write the image_billboard/);
      expect([table.mode2d, table.imageBillboard]).toEqual([true, false]);
    });

    it('has the master advise how the table is seen from straight above, and take the advice back', () => {
      expect(
        call('change_object', {
          kind: 'game-table',
          id: table.identifier,
          fields: { top_down_advice: ['north_up', 'labels_below'] },
        })
      ).toMatchObject({ advises_top_down_look: true, top_down_advice: ['north_up', 'labels_below'] });
      expect(topDownAdviceOf(table)).toEqual({ northUp: true, bare: false, labelsBelow: true });

      call('change_object', { kind: 'game-table', id: table.identifier, fields: { advises_top_down_look: false } });
      expect(TOP_DOWN_ADVICE_ATTRIBUTE in table.toAttributes()).toBe(false);

      call('change_object', { kind: 'game-table', id: table.identifier, fields: { advises_top_down_look: true } });
      expect(topDownAdviceOf(table)).toEqual(PLAIN_TOP_DOWN_LOOK);
    });

    it('keeps the advice for a table seen from straight above to the master', () => {
      seat(PeerRole.Player);

      expect(() =>
        call('change_object', { kind: 'game-table', id: table.identifier, fields: { top_down_advice: ['bare'] } })
      ).toThrow(/Only the game master's seat may write the top_down_advice/);
      expect(topDownAdviceOf(table)).toBeNull();
    });

    it('puts cells together into squares on a grid of squares alone, and takes only a colour as a colour', () => {
      table.gridType = GridType.HEX_HORIZONTAL;

      expect(() =>
        call('change_object', { kind: 'game-table', id: table.identifier, fields: { square_span: 2 } })
      ).toThrow(/Only a grid of squares/);
      expect(() =>
        call('change_object', {
          kind: 'game-table',
          id: table.identifier,
          fields: { name: '改名', fog_colour: 'redddd' },
        })
      ).toThrow(/fog_colour must be a colour written #rrggbb/);
      expect([table.squareSpan, table.fogColor, table.name]).toEqual([1, new GameTable('probe').fogColor, '地上']);
    });

    it('names the music and the cut-ins of a table only from what the room has, writing nothing otherwise', () => {
      expect(() =>
        call('change_object', {
          kind: 'game-table',
          id: table.identifier,
          fields: { name: '改名', music_on_show: '存在しない曲' },
        })
      ).toThrow(/There is no track named 存在しない曲/);
      expect(() =>
        call('change_object', {
          kind: 'game-table',
          id: table.identifier,
          fields: { name: '改名', cut_ins_on_show: ['無い演出'] },
        })
      ).toThrow(/There is no cut-in named 無い演出/);
      expect([table.name, table.tableBgm, table.cutInIdentifiers]).toEqual(['地上', '', '']);
    });
  });

  describe('table-trigger', () => {
    function layTrap(): string {
      return (
        call('create_object', {
          kind: 'table-trigger',
          options: { area: { col: 3, row: 4, width: 2, height: 1 } },
          fields: { name: '落とし穴', say: '床が抜けた', element: 'HP', amount: '2d6', check: '回避' },
        }) as { id: string }
      ).id;
    }

    it('lays ground for the game master in the cells named, with everything it does', () => {
      const id = layTrap();
      const trap = ObjectStore.instance.get<TableTrigger>(id)!;

      expect(trap.parent).toBe(table);
      expect([trap.col, trap.row, trap.width, trap.height]).toEqual([2, 3, 2, 1]);
      expect(call('get_object', { kind: 'table-trigger', id })).toMatchObject({
        name: '落とし穴',
        area: { col: 3, row: 4, width: 2, height: 1 },
        moment: 'stop',
        shown_to: 'master',
        say: '床が抜けた',
        on_the_ground: 'HP -2d6',
        armed: true,
      });
      expect(call('remove_object', { kind: 'table-trigger', id })).toEqual({ removed: { id, name: '落とし穴' } });
      expect(ObjectStore.instance.getObjects(TableTrigger)).toEqual([]);
    });

    it('keeps ground the players are not shown from them, and what any ground does', () => {
      const id = layTrap();
      seat(PeerRole.Player);

      expect(call('list_objects', { kind: 'table-trigger' })).toEqual([]);
      expect(() =>
        call('create_object', { kind: 'table-trigger', options: { area: { col: 1, row: 1, width: 1, height: 1 } } })
      ).toThrow(/Only the game master's seat may make a table-trigger/);

      ObjectStore.instance.get<TableTrigger>(id)!.shownTo = 'room';
      const read = call('get_object', { kind: 'table-trigger', id }) as Record<string, unknown>;

      expect(read).toEqual({
        id,
        name: '落とし穴',
        area: { col: 3, row: 4, width: 2, height: 1 },
        colour: expect.any(String),
        spent: false,
        on_the_ground: 'HP -2d6',
      });
      expect(() => call('change_object', { kind: 'table-trigger', id, fields: { name: '安全' } })).toThrow(
        /Only the game master's seat may write the name/
      );
    });

    it('hangs a switch on ground turned to be pressed and guards it as the map editor does, and takes it off again', () => {
      const id = layTrap();
      const trap = ObjectStore.instance.get<TableTrigger>(id)!;

      call('change_object', { kind: 'table-trigger', id, fields: { moment: 'press' } });

      expect([trap.once, trap.repeat, trap.spent]).toEqual([true, 'once', true]);
      expect(trap.pressSwitch).not.toBeNull();
      expect(call('list_objects', { kind: 'board-switch' })).toEqual([
        { id: trap.pressSwitch!.identifier, name: '落とし穴' },
      ]);
      expect(() => call('change_object', { kind: 'table-trigger', id, fields: { repeat: 'always' } })).toThrow(
        /change the repeat of that/
      );
      expect(() => call('remove_object', { kind: 'board-switch', id: trap.pressSwitch!.identifier })).toThrow(
        /needs its switch/
      );

      call('change_object', { kind: 'table-trigger', id, fields: { moment: 'enter' } });

      expect([trap.once, trap.repeat, trap.spent, switchOf(trap)]).toEqual([false, '', false, null]);
    });
  });

  describe('table-move-cost', () => {
    it('lays dear ground for the game master and shows it to everyone out of the fog', () => {
      const made = call('create_object', {
        kind: 'table-move-cost',
        options: { area: { col: 2, row: 2, width: 2, height: 2 } },
        fields: { extra_cost: 3 },
      }) as { id: string };
      const area = ObjectStore.instance.get<TableMoveCost>(made.id)!;

      expect([area.parent, area.extraCost]).toEqual([table, 3]);
      seat(PeerRole.Player);
      expect(call('get_object', { kind: 'table-move-cost', id: made.id })).toMatchObject({
        area: { col: 2, row: 2, width: 2, height: 2 },
        extra_cost: 3,
        road: false,
      });
      expect(() => call('change_object', { kind: 'table-move-cost', id: made.id, fields: { road: true } })).toThrow(
        /Only the game master's seat/
      );

      fogWestOf(4);
      expect(call('list_objects', { kind: 'table-move-cost' })).toEqual([]);
    });
  });

  describe('switch-flag', () => {
    it('makes, names, sets and takes away a flag for the game master, refusing a name another has', () => {
      const made = call('create_object', { kind: 'switch-flag', fields: { name: 'レバー', value: 3 } }) as {
        id: string;
      };
      expect(made).toMatchObject({ name: 'レバー', value: 3 });
      const other = call('create_object', { kind: 'switch-flag' }) as { id: string; name: string };
      expect(other.name).not.toBe('レバー');
      expect(() => call('change_object', { kind: 'switch-flag', id: other.id, fields: { name: ' レバー ' } })).toThrow(
        /already named レバー/
      );

      expect(call('list_objects', { kind: 'switch-flag' })).toHaveLength(2);
      call('remove_object', { kind: 'switch-flag', id: made.id });
      expect(call('list_objects', { kind: 'switch-flag' })).toHaveLength(1);

      seat(PeerRole.Player);
      expect(call('list_objects', { kind: 'switch-flag' })).toEqual([]);
    });
  });

  describe('board-switch', () => {
    it('makes a terrain block into a switch for the game master, writes what it does, and resets and takes it off', () => {
      const lever = Terrain.create('レバー', 1, 1, 1, '', '');
      table.appendChild(lever);

      const made = call('create_object', {
        kind: 'board-switch',
        options: { on: 'レバー' },
        fields: { label: '引く', range: 1, actions: [{ kind: 'say', text: 'ガコン', delayMs: 0 }] },
      }) as { id: string };
      const target = switchOf(lever)!;

      expect(made).toMatchObject({
        id: target.identifier,
        on: { id: lever.identifier, kind: 'terrain', name: 'レバー' },
        label: '引く',
        range: 1,
        actions: [{ kind: 'say', text: 'ガコン', delayMs: 0 }],
      });
      expect(target.def.actions).toEqual([{ kind: 'say', text: 'ガコン', delayMs: 0, extra: {} }]);
      expect(() => call('create_object', { kind: 'board-switch', options: { on: lever.identifier } })).toThrow(
        /a switch there already/
      );

      target.spent = true;
      call('act_on_object', { kind: 'board-switch', id: target.identifier, action: 'reset' });
      expect(target.spent).toBe(false);

      call('remove_object', { kind: 'board-switch', id: target.identifier });
      expect(switchOf(lever)).toBeNull();
    });

    it('writes a door action that opens, shuts or turns a door, a move left out turning it, and reads it back', () => {
      const lever = Terrain.create('レバー', 1, 1, 1, '', '');
      table.appendChild(lever);
      const gate = Terrain.create('鉄格子', 1, 1, 2, '', '');
      table.appendChild(gate);
      const target = { identifier: gate.identifier, name: '鉄格子' };

      const made = call('create_object', {
        kind: 'board-switch',
        options: { on: 'レバー' },
        fields: {
          actions: [
            { kind: 'door', target, move: 'open', delayMs: 0 },
            { kind: 'door', target: { identifier: '', name: '鉄格子' }, delayMs: 500 },
          ],
        },
      }) as { actions: unknown[] };

      expect(switchOf(lever)!.def.actions).toEqual([
        { kind: 'door', target, move: 'open', delayMs: 0, extra: {} },
        { kind: 'door', target: { identifier: '', name: '鉄格子' }, move: 'toggle', delayMs: 500, extra: {} },
      ]);
      expect(made.actions).toEqual([
        { kind: 'door', target, move: 'open', delayMs: 0 },
        { kind: 'door', target: { identifier: '', name: '鉄格子' }, move: 'toggle', delayMs: 500 },
      ]);
    });

    it('shows what a switch does where it is written in steps an older version does not read', () => {
      const lever = Terrain.create('レバー', 1, 1, 1, '', '');
      table.appendChild(lever);
      const made = call('create_object', { kind: 'board-switch', options: { on: lever.identifier } }) as { id: string };
      const lines = Array.from({ length: 21 }, (_, at) => ({ kind: 'say', text: `${at}`, delayMs: 0 }));

      call('change_object', { kind: 'board-switch', id: made.id, fields: { actions: lines } });

      expect(JSON.parse(switchOf(lever)!.definition)).toMatchObject({ actions: [], steps: lines });
      expect(call('get_object', { kind: 'board-switch', id: made.id })).toMatchObject({ actions: lines });
    });

    it('hangs a switch under a piece or a note laid on the table, found by its name, and lists it', () => {
      const villager = GameCharacter.create('村人', 1, '');
      const note = TextNote.create('立て札', '北へ');

      const spoken = call('create_object', { kind: 'board-switch', options: { on: '村人' } }) as { id: string };
      const read = call('create_object', { kind: 'board-switch', options: { on: '立て札' } }) as { id: string };

      expect(spoken).toMatchObject({ id: switchOf(villager)!.identifier, on: { kind: 'character', name: '村人' } });
      expect(read).toMatchObject({ id: switchOf(note)!.identifier, on: { kind: 'text-note', name: '立て札' } });
      expect(call('list_objects', { kind: 'board-switch' })).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: spoken.id }), expect.objectContaining({ id: read.id })])
      );
    });

    it('lists no switch under a piece put away off the table', () => {
      const fallen = GameCharacter.create('倒れた兵', 1, '');
      call('create_object', { kind: 'board-switch', options: { on: '倒れた兵' } });
      fallen.setLocation('graveyard');

      expect(call('list_objects', { kind: 'board-switch' })).toEqual([]);
    });

    it('hangs a switch on one face of a block, apart from the one on the whole of it, and on no face of anything else', () => {
      const wall = Terrain.create('壁', 2, 1, 2, '', '');
      table.appendChild(wall);
      GameCharacter.create('村人', 1, '');

      const north = call('create_object', { kind: 'board-switch', options: { on: '壁', face: 'n' } }) as { id: string };
      const whole = call('create_object', { kind: 'board-switch', options: { on: '壁' } }) as { id: string };

      expect(north).toMatchObject({ face: 'n', on: { name: '壁' } });
      expect(whole).toMatchObject({ face: '' });
      expect(switchesOf(wall).map((held) => held.identifier)).toEqual([whole.id, north.id]);
      expect(() => call('create_object', { kind: 'board-switch', options: { on: '壁', face: 'n' } })).toThrow(
        /a switch there already/
      );
      expect(() => call('create_object', { kind: 'board-switch', options: { on: '壁', face: 'h2' } })).toThrow(
        /n, e, s and w on this table/
      );
      expect(() => call('create_object', { kind: 'board-switch', options: { on: '村人', face: 'top' } })).toThrow(
        /Only a terrain block has faces/
      );
    });

    it('writes a switch that goes on and off by turns and asks for a flag and a sheet value before it is pressed', () => {
      const lever = Terrain.create('レバー', 1, 1, 1, '', '');
      table.appendChild(lever);

      const made = call('create_object', {
        kind: 'board-switch',
        options: { on: 'レバー' },
        fields: {
          flow: 'toggle',
          requires: [
            { kind: 'flag', name: '鍵', compare: 'ge', value: 1 },
            { kind: 'sheet', name: 'MP', value: 3, consume: 2 },
          ],
          refusal: '鍵が要る',
          actions: [{ kind: 'say', text: '点いた' }],
          off_actions: [{ kind: 'say', text: '消えた' }],
        },
      });
      const target = switchOf(lever)!;

      expect(target.def).toMatchObject({
        flow: 'toggle',
        requires: [
          { kind: 'flag', name: '鍵', compare: 'ge', value: 1, extra: {} },
          { kind: 'sheet', name: 'MP', compare: 'ge', value: 3, consume: 2, extra: {} },
        ],
        refusal: '鍵が要る',
        actions: [{ kind: 'say', text: '点いた' }],
        offActions: [{ kind: 'say', text: '消えた' }],
      });
      expect(made).toMatchObject({
        flow: 'toggle',
        requires: [
          { kind: 'flag', name: '鍵' },
          { kind: 'sheet', name: 'MP', compare: 'ge', consume: 2 },
        ],
        refusal: '鍵が要る',
        off_actions: [{ kind: 'say', text: '消えた', delayMs: 0 }],
        is_on: false,
        disabled: false,
      });
      expect(() =>
        call('change_object', {
          kind: 'board-switch',
          id: target.identifier,
          fields: { requires: [{ kind: 'gold', name: '金貨' }] },
        })
      ).toThrow(/must be one of flag, sheet/);
    });

    it('writes when a switch goes off, a piece coming near among them, but only a press for one on a face of a block', () => {
      const wall = Terrain.create('壁', 1, 1, 2, '', '');
      table.appendChild(wall);
      const whole = call('create_object', { kind: 'board-switch', options: { on: '壁' } }) as { id: string };
      const north = call('create_object', { kind: 'board-switch', options: { on: '壁', face: 'n' } }) as { id: string };

      const changed = call('change_object', {
        kind: 'board-switch',
        id: whole.id,
        fields: { when: ['adjacent', 'press'] },
      });

      expect(changed).toMatchObject({ when: ['press', 'adjacent'] });
      expect(switchOf(wall)!.def.when).toEqual(['press', 'adjacent']);
      expect(() => call('change_object', { kind: 'board-switch', id: whole.id, fields: { when: [] } })).toThrow(
        /at least 1/
      );
      expect(() => call('change_object', { kind: 'board-switch', id: north.id, fields: { when: ['stop'] } })).toThrow(
        /goes off only when pressed/
      );
      call('change_object', { kind: 'board-switch', id: north.id, fields: { when: ['press'] } });
    });

    it('writes what a switch listens for and reads it back, what is left out staying as it is', () => {
      const shelf = Terrain.create('棚', 1, 1, 2, '', '');
      table.appendChild(shelf);
      const whole = call('create_object', { kind: 'board-switch', options: { on: '棚' } }) as { id: string };
      const north = call('create_object', { kind: 'board-switch', options: { on: '棚', face: 'n' } }) as { id: string };
      const change = (fields: Record<string, unknown>, id = whole.id) =>
        call('change_object', { kind: 'board-switch', id, fields });
      const words = [
        { text: ' → 防弾盾', match: 'end', actions: [{ kind: 'say', text: '盾だ', delayMs: 0 }] },
        { text: '決定表(*)', match: 'inside', actions: [] },
      ];

      change({ when: ['heard'], heard: { from: 'dice', words: [words[0], { text: '決定表(*)' }] } });
      expect(call('get_object', { kind: 'board-switch', id: whole.id })).toMatchObject({
        when: ['heard'],
        heard: { from: 'dice', tab: '', words },
      });

      change({ heard: { tab: 'main-tab' } });
      expect(switchOf(shelf)!.def.heard).toMatchObject({ from: 'dice', tab: 'main-tab' });
      expect(switchOf(shelf)!.def.heard.words.map((word) => word.text)).toEqual([' → 防弾盾', '決定表(*)']);
      expect(() => change({ when: ['heard'] }, north.id)).toThrow(/goes off only when pressed/);
      expect(() => change({ heard: { from: 'nobody' } })).toThrow(/must be one of/);
      expect(() => change({ heard: { words: Array(21).fill({ text: 'x' }) } })).toThrow(/at most 20/);
    });

    it('stops a switch working and lets it work again, and reads whether it is on without writing it', () => {
      const lever = Terrain.create('レバー', 1, 1, 1, '', '');
      table.appendChild(lever);
      const made = call('create_object', { kind: 'board-switch', options: { on: 'レバー' } }) as { id: string };
      const target = switchOf(lever)!;

      call('change_object', { kind: 'board-switch', id: made.id, fields: { disabled: true } });
      expect(target.isDisabled).toBe(true);
      target.on = true;
      expect(call('get_object', { kind: 'board-switch', id: made.id })).toMatchObject({ disabled: true, is_on: true });
      call('change_object', { kind: 'board-switch', id: made.id, fields: { disabled: false } });
      expect(target.isDisabled).toBe(false);
      expect(() => call('change_object', { kind: 'board-switch', id: made.id, fields: { is_on: false } })).toThrow(
        /only read/
      );
    });

    it('writes forks, questions, draws, flags and other switches, held inside one another as deep as is read back', () => {
      const lever = Terrain.create('レバー', 1, 1, 1, '', '');
      table.appendChild(lever);
      const door = Terrain.create('扉', 1, 1, 2, '', '');
      table.appendChild(door);
      const actions = [
        { kind: 'flag', name: '鍵', move: 'add', value: 1, delayMs: 0 },
        { kind: 'switch', target: { identifier: door.identifier, name: '扉', face: '' }, move: 'press', delayMs: 0 },
        {
          kind: 'branch',
          delayMs: 0,
          test: { kind: 'roll', formula: '2d6>=7', secret: false },
          then: [
            {
              kind: 'choice',
              delayMs: 0,
              prompt: 'どうする',
              options: [
                {
                  label: '開ける',
                  actions: [
                    {
                      kind: 'random',
                      delayMs: 0,
                      lots: [{ weight: 2, actions: [{ kind: 'say', text: '当たり', delayMs: 0 }] }],
                      announce: true,
                    },
                  ],
                },
                { label: 'やめる', actions: [] },
              ],
              announce: false,
            },
          ],
          otherwise: [{ kind: 'say', text: '失敗', delayMs: 0 }],
        },
      ];

      const made = call('create_object', {
        kind: 'board-switch',
        options: { on: 'レバー' },
        fields: { actions },
      }) as { actions: unknown[] };

      expect(made.actions).toEqual(actions);
      expect(switchOf(lever)!.def.actions[2]).toMatchObject({ kind: 'branch', test: { kind: 'roll' } });
    });

    it("writes an area, a move, a deal and a handout, reading back what each holds and keeping each within a switch's reach", () => {
      const lever = Terrain.create('レバー', 1, 1, 1, '', '');
      table.appendChild(lever);
      const actions = [
        { kind: 'area', centre: 'presser', radius: 2, side: 'npc', line: ':HP-2d6', sharedRoll: true, delayMs: 0 },
        {
          kind: 'move',
          target: { identifier: lever.identifier, name: 'レバー' },
          place: 'by',
          col: 0,
          row: 0,
          dx: 2,
          dy: -1,
          lift: 1,
          turn: -1,
          delayMs: 0,
        },
        { kind: 'deal', deck: { identifier: '', name: '宝の山' }, count: 3, to: 'seat', delayMs: 0 },
        { kind: 'handout', title: '古い地図', image: { identifier: '', name: '地図' }, text: '北の塔', delayMs: 0 },
      ];

      const made = call('create_object', {
        kind: 'board-switch',
        options: { on: 'レバー' },
        fields: { actions },
      }) as { id: string; actions: unknown[] };
      expect(made.actions).toEqual(actions);

      const changed = call('change_object', {
        kind: 'board-switch',
        id: made.id,
        fields: {
          actions: [
            { kind: 'area', radius: 50, line: '&毒+3' },
            { kind: 'deal', count: 99 },
          ],
        },
      }) as { actions: Record<string, unknown>[] };
      expect(changed.actions.map((action) => action['radius'] ?? action['count'])).toEqual([
        MAX_SWITCH_AREA_RADIUS,
        MAX_SWITCH_DEAL,
      ]);
    });

    it("writes the story's clock and the ambient sounds a table setting puts on, keeping each within a switch's reach", () => {
      const lever = Terrain.create('レバー', 1, 1, 1, '', '');
      table.appendChild(lever);
      const setting = {
        kind: 'tableSetting',
        darkness: 'keep',
        fog: 'keep',
        image: { identifier: '', name: '' },
        bgm: { identifier: '', name: '' },
        bgmStop: false,
        bgs: [
          { identifier: '', name: '雨.mp3' },
          { identifier: '', name: '焚き火.mp3' },
        ],
        bgsStop: true,
        delayMs: 0,
      };
      const actions = [
        setting,
        { kind: 'clock', move: 'advance', steps: -2, period: 0, minutes: 0, delayMs: 0 },
        { kind: 'clock', move: 'minutes', steps: 1, period: 0, minutes: 22 * 60 + 30, delayMs: 0 },
      ];

      const made = call('create_object', {
        kind: 'board-switch',
        options: { on: 'レバー' },
        fields: { actions },
      }) as { id: string; actions: unknown[] };
      expect(made.actions).toEqual(actions);

      const tooMany = Array.from({ length: MAX_SWITCH_BGS + 2 }, (_, index) => ({
        identifier: '',
        name: `${index}.mp3`,
      }));
      const changed = call('change_object', {
        kind: 'board-switch',
        id: made.id,
        fields: {
          actions: [
            { kind: 'tableSetting', bgs: tooMany },
            { kind: 'clock', steps: 5000 },
            { kind: 'clock', move: 'period', period: 99 },
            { kind: 'clock', move: 'minutes', minutes: 99999 },
          ],
        },
      }) as { actions: Record<string, unknown>[] };
      expect((changed.actions[0]['bgs'] as unknown[]).length).toBe(MAX_SWITCH_BGS);
      expect(changed.actions.slice(1).map((action) => [action['steps'], action['period'], action['minutes']])).toEqual([
        [MAX_SWITCH_CLOCK_STEPS, 0, 0],
        [1, MAX_SWITCH_PERIOD, 0],
        [1, 0, LAST_SWITCH_MINUTE],
      ]);
    });

    it('writes where a switch brings every view, keeping a cell within what a switch names', () => {
      const lever = Terrain.create('レバー', 1, 1, 1, '', '');
      table.appendChild(lever);
      const actions = [
        { kind: 'focus', on: 'cell', col: 3, row: 4, target: { identifier: '', name: '' }, delayMs: 0 },
        {
          kind: 'focus',
          on: 'thing',
          col: 0,
          row: 0,
          target: { identifier: lever.identifier, name: 'レバー' },
          delayMs: 0,
        },
      ];

      const made = call('create_object', {
        kind: 'board-switch',
        options: { on: 'レバー' },
        fields: { actions },
      }) as { id: string; actions: unknown[] };
      expect(made.actions).toEqual(actions);

      const changed = call('change_object', {
        kind: 'board-switch',
        id: made.id,
        fields: {
          actions: [
            { kind: 'focus', on: 'cell', col: 5000, row: -3 },
            { kind: 'focus', on: 'sky' },
          ],
        },
      }) as { actions: Record<string, unknown>[] };
      expect(changed.actions.map((action) => [action['on'], action['col'], action['row']])).toEqual([
        ['cell', MAX_SWITCH_CELL, 0],
        ['host', 0, 0],
      ]);
    });

    it('writes how a switch changes the turn order, reading a word it does not know as the first', () => {
      const lever = Terrain.create('レバー', 1, 1, 1, '', '');
      table.appendChild(lever);
      const actions = [
        { kind: 'turn', move: 'add', who: 'made', target: { identifier: '', name: '' }, delayMs: 0 },
        { kind: 'turn', move: 'add', who: 'target', target: { identifier: 'goblin-1', name: 'ゴブリン' }, delayMs: 0 },
        { kind: 'turn', move: 'round', who: 'made', target: { identifier: '', name: '' }, delayMs: 0 },
      ];

      const made = call('create_object', {
        kind: 'board-switch',
        options: { on: 'レバー' },
        fields: { actions },
      }) as { id: string; actions: unknown[] };
      expect(made.actions).toEqual(actions);

      const changed = call('change_object', {
        kind: 'board-switch',
        id: made.id,
        fields: { actions: [{ kind: 'turn', move: 'skip', who: 'everyone' }] },
      }) as { actions: Record<string, unknown>[] };
      expect(changed.actions.map((action) => [action['move'], action['who']])).toEqual([['add', 'made']]);
    });

    it('writes a countdown with what it does once it runs out, and a stop by title, keeping seconds within an hour', () => {
      const lever = Terrain.create('レバー', 1, 1, 1, '', '');
      table.appendChild(lever);
      const say = { kind: 'say', text: '天井が崩れた', delayMs: 0 };
      const actions = [
        { kind: 'timer', title: '天井', seconds: 60, audience: 'presser', actions: [say], delayMs: 0 },
        { kind: 'timerStop', title: '天井', delayMs: 0 },
      ];

      const made = call('create_object', {
        kind: 'board-switch',
        options: { on: 'レバー' },
        fields: { actions },
      }) as { id: string; actions: unknown[] };
      expect(made.actions).toEqual(actions);

      const changed = call('change_object', {
        kind: 'board-switch',
        id: made.id,
        fields: { actions: [{ kind: 'timer', seconds: 99999, audience: 'everyone', actions: [say] }] },
      }) as { actions: Record<string, unknown>[] };
      expect(changed.actions[0]).toMatchObject({ seconds: MAX_SWITCH_TIMER_SECONDS, audience: 'all', actions: [say] });
    });

    it('refuses an action a press does not do, a fork written too deep, and more actions than a switch does, writing nothing', () => {
      const lever = Terrain.create('レバー', 1, 1, 1, '', '');
      table.appendChild(lever);
      const made = call('create_object', { kind: 'board-switch', options: { on: 'レバー' } }) as { id: string };
      const target = switchOf(lever)!;
      const change = (fields: Record<string, unknown>) =>
        call('change_object', { kind: 'board-switch', id: made.id, fields });
      const lines = (count: number) => Array.from({ length: count }, () => ({ kind: 'say', text: 'x' }));
      const fork = (inside: unknown[]) => ({ kind: 'branch', test: { kind: 'roll', formula: '1d6' }, then: inside });

      expect(() => change({ actions: [{ kind: 'juggle' }] })).toThrow(/must be one of/);
      expect(() => change({ actions: [fork([{ kind: 'sing' }, { kind: 'dance' }])] })).toThrow(
        /does not do sing, dance in this version/
      );
      expect(() => change({ actions: [fork([fork([fork([fork([])])])])] })).toThrow(/and none deeper/);
      expect(() => change({ actions: [fork([fork([fork(lines(1))])])] })).not.toThrow();

      expect(() => change({ actions: [fork(lines(60))] })).toThrow(/at most 60 actions in all/);
      change({ actions: [], off_actions: lines(30) });
      expect(() => change({ actions: lines(31) })).toThrow(/at most 60 actions in all/);
      expect(() => change({ actions: [fork(lines(30))] })).toThrow(/at most 60 actions in all/);
      expect(() => change({ actions: lines(40), off_actions: lines(30) })).toThrow(/at most 60 actions in all/);
      expect(() => change({ actions: lines(61) })).toThrow();
      expect(target.def.actions).toEqual([]);
      expect(target.def.offActions).toHaveLength(30);

      change({ actions: lines(50), off_actions: lines(10) });
      expect(target.def.actions).toHaveLength(50);
      expect(target.def.offActions).toHaveLength(10);
      expect(() => change({ off_actions: lines(11) })).toThrow(/at most 60 actions in all/);

      const word = (actions: unknown[]) => ({ words: [{ text: '鍵', actions }] });
      expect(() => change({ heard: word(lines(1)) })).toThrow(/at most 60 actions in all/);
      expect(() => change({ heard: word([fork([{ kind: 'sing' }])]) })).toThrow(/does not do sing in this version/);
      change({ actions: [], heard: word(lines(50)) });
      expect(target.def.heard.words[0].actions).toHaveLength(50);
      expect(() => change({ actions: lines(1) })).toThrow(/at most 60 actions in all/);
    });

    it('makes no switch whose two lists come to more actions than a switch does', () => {
      const lever = Terrain.create('レバー', 1, 1, 1, '', '');
      table.appendChild(lever);
      const lines = (count: number) => Array.from({ length: count }, () => ({ kind: 'say', text: 'x' }));

      expect(() =>
        call('create_object', {
          kind: 'board-switch',
          options: { on: 'レバー' },
          fields: { actions: lines(40), off_actions: lines(30) },
        })
      ).toThrow(/at most 60 actions in all/);
      expect(switchOf(lever)).toBeNull();
    });

    it('shows a seat that is not the master no switch and lets it make none', () => {
      const lever = Terrain.create('レバー', 1, 1, 1, '', '');
      table.appendChild(lever);
      call('create_object', { kind: 'board-switch', options: { on: lever.identifier } });
      seat(PeerRole.Player);

      expect(call('list_objects', { kind: 'board-switch' })).toEqual([]);
      expect(() => call('create_object', { kind: 'board-switch', options: { on: lever.identifier } })).toThrow(
        /Only the game master's seat may make a board-switch/
      );
    });
  });

  describe('board-stash', () => {
    it('puts a block out of sight and brings it back for the game master', () => {
      const door = Terrain.create('隠し扉', 1, 1, 2, '', '');
      table.appendChild(door);

      expect(call('act_on_object', { kind: 'board-stash', action: 'conceal', args: { id: '隠し扉' } })).toEqual({
        concealed: { id: door.identifier, kind: 'terrain', name: '隠し扉' },
      });
      expect(door.parent).toBe(stashOf(table));
      expect(call('get_object', { kind: 'board-stash' })).toMatchObject({
        things: [{ id: door.identifier, kind: 'terrain', name: '隠し扉' }],
      });

      call('act_on_object', { kind: 'board-stash', action: 'reveal', args: { id: door.identifier } });
      expect(door.parent).toBe(table);
    });

    it('puts a light under the table and a card lying loose on it out of sight for the game master', () => {
      const light = LightSource.create('松明');
      light.location = { name: 'table', x: 0, y: 0 } as never;
      table.appendChild(light);
      const card = Card.create('切り札', 'front.png', 'back.png');
      card.location = { name: 'table', x: 50, y: 50 } as never;

      call('act_on_object', { kind: 'board-stash', action: 'conceal', args: { id: '松明' } });
      call('act_on_object', { kind: 'board-stash', action: 'conceal', args: { id: card.identifier } });

      expect(light.parent).toBe(stashOf(table));
      expect(card.location.name).toBe(CONCEALED_LOCATION);
      expect(call('get_object', { kind: 'board-stash' })).toMatchObject({
        things: expect.arrayContaining([
          { id: light.identifier, kind: 'light-source', name: '松明' },
          { id: card.identifier, kind: 'card', name: '切り札' },
        ]),
      });
    });

    it('tells a seat that is not the master nothing of what is out of sight', () => {
      const door = Terrain.create('隠し扉', 1, 1, 2, '', '');
      table.appendChild(door);
      call('act_on_object', { kind: 'board-stash', action: 'conceal', args: { id: door.identifier } });
      seat(PeerRole.Player);

      expect(call('list_objects', { kind: 'board-stash' })).toEqual([]);
      expect(() =>
        call('act_on_object', { kind: 'board-stash', action: 'reveal', args: { id: door.identifier } })
      ).toThrow(/Only the game master's seat may reveal/);
      expect(door.parent).toBe(stashOf(table));
    });

    it('leaves a picture laid on the floor out of sight on a table that lays as many as it may, and says why', () => {
      const map = FloorPicture.create('隠し部屋', 'map', 4, 4);
      table.appendChild(map);
      call('act_on_object', { kind: 'board-stash', action: 'conceal', args: { id: map.identifier } });
      while (table.floorPictures.length < MAX_FLOOR_PICTURES)
        table.appendChild(FloorPicture.create('敷物', 'rug', 1, 1));

      expect(() =>
        call('act_on_object', { kind: 'board-stash', action: 'reveal', args: { id: map.identifier } })
      ).toThrow(/lays 64 pictures/);
      expect(map.parent).toBe(stashOf(table));
      expect(TestBed.inject(SnackbarService).current()).toBeNull();
    });
  });

  describe('fog-memory', () => {
    it('counts what the party explored and lets a player clear it, as the table panel does', () => {
      const memory = ensureFogMemoryOn(table);
      const grid = cellGridOf(table.width, table.height, GRID, GridType.SQUARE);
      const bits = new CellBits(grid.cols * grid.rows);
      for (const index of [0, 1, 21]) bits.set(index);
      memory.write(grid, bits);
      seat(PeerRole.Player);

      expect(call('get_object', { kind: 'fog-memory' })).toMatchObject({ table: table.identifier, explored_cells: 3 });
      call('act_on_object', { kind: 'fog-memory', action: 'reset' });
      expect([memory.bits, memory.generation]).toEqual(['', 1]);
    });
  });

  describe('engagement-zone', () => {
    let hero: GameCharacter;
    let foe: GameCharacter;

    beforeEach(() => {
      Config.instance.zoneEnabled = true;
      vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(null as never);
      hero = GameCharacter.create('勇者', 1, '');
      hero.location = { name: 'table', x: 5 * GRID, y: 5 * GRID } as never;
      foe = GameCharacter.create('ゴブリン', 1, '');
      foe.location = { name: 'table', x: 5 * GRID, y: 5 * GRID } as never;
      foe.isNpc = true;
    });

    function declared(): string {
      return TestBed.inject(EngagementZoneService).declare(hero, foe)!.identifier;
    }

    it('lets the game master shape a zone, set what it holds and end it, taking everyone out', () => {
      const id = declared();

      expect(call('get_object', { kind: 'engagement-zone', id })).toMatchObject({
        centre: { col: 6, row: 6 },
        shape: 'circle',
        limit: 0,
        holding: { occupants: 2 },
        members: expect.arrayContaining([hero.identifier, foe.identifier]),
      });
      expect(
        call('change_object', { kind: 'engagement-zone', id, fields: { shape: 'square', limit: 4 } })
      ).toMatchObject({ shape: 'square', limit: 4 });
      expect(() => call('change_object', { kind: 'engagement-zone', id, fields: { limit: 1 } })).toThrow(
        /A zone holds from 2 to 20/
      );

      call('remove_object', { kind: 'engagement-zone', id });
      expect(zonesOn(table)).toEqual([]);
      expect([hero.engagementZone, foe.engagementZone]).toEqual(['', '']);
    });

    it('shows a player only zones holding a piece it sees, without what they hold, and lets it change none', () => {
      const id = declared();
      seat(PeerRole.Player);
      const read = call('get_object', { kind: 'engagement-zone', id }) as Record<string, unknown>;

      expect(read).not.toHaveProperty('limit');
      expect(read).not.toHaveProperty('holding');
      expect(() => call('change_object', { kind: 'engagement-zone', id, fields: { shape: 'square' } })).toThrow(
        /Only the game master's seat/
      );

      const sees = vi
        .spyOn(TestBed.inject(VisionService), 'isTokenVisible')
        .mockImplementation((piece) => piece === hero);
      expect(call('get_object', { kind: 'engagement-zone', id })).toMatchObject({ members: [hero.identifier] });
      sees.mockReturnValue(false);
      expect(call('list_objects', { kind: 'engagement-zone' })).toEqual([]);
    });

    it('lists and changes no zone where the room does not play them', () => {
      const id = declared();
      Config.instance.zoneEnabled = false;

      expect(call('list_objects', { kind: 'engagement-zone' })).toEqual([]);
      expect(() => call('remove_object', { kind: 'engagement-zone', id })).toThrow(/There is no engagement-zone/);
      expect(zonesOn(table)).toHaveLength(1);
    });
  });

  describe('move-block-map', () => {
    it('reads the closed cells a row at a time, leaving out those a player has not explored', () => {
      const grid = cellGridOf(table.width, table.height, GRID, GridType.SQUARE);
      const bits = new CellBits(grid.cols * grid.rows);
      for (const index of [22, 23, 27, 80]) bits.set(index);
      ensureMoveBlockMapOn(table).write(grid, bits);

      expect(call('get_object', { kind: 'move-block-map' })).toMatchObject({
        closed: [
          { row: 2, cols: '3-4, 8' },
          { row: 5, cols: '1' },
        ],
      });

      seat(PeerRole.Player);
      fogWestOf(4);
      expect(call('get_object', { kind: 'move-block-map' })).toMatchObject({ closed: [{ row: 2, cols: '8' }] });
    });
  });

  it('keeps from a seat the closed cells and the dear ground the screen keeps from it, by the same rule', () => {
    const grid = cellGridOf(table.width, table.height, GRID, GridType.SQUARE);
    const bits = new CellBits(grid.cols * grid.rows);
    bits.set(22);
    ensureMoveBlockMapOn(table).write(grid, bits);
    call('create_object', {
      kind: 'table-move-cost',
      options: { area: { col: 2, row: 2, width: 2, height: 2 } },
      fields: { extra_cost: 3 },
    });
    seat(PeerRole.Player);
    const vision = TestBed.inject(VisionService);
    vi.spyOn(vision as unknown as { hidesGround(): boolean }, 'hidesGround').mockReturnValue(true);
    vi.spyOn(vision, 'isCellShown').mockReturnValue(false);

    expect(call('get_object', { kind: 'move-block-map' })).toMatchObject({ closed: [] });
    expect(call('list_objects', { kind: 'table-move-cost' })).toEqual([]);
  });

  describe('ground-chunk', () => {
    it('reads the height at the middle of each cell, null off the board or under fog a player has not explored', () => {
      const raised = new Int16Array(GROUND_CHUNK_SAMPLE_COUNT);
      raised[3 * 32 + 5] = 64;
      raised[1 * 32 + 1] = -32;
      const field = ensureGroundFieldOn(table);
      field.writeChunk({ cx: 0, cy: 0, heights: raised, paint: null });
      field.writeChunk({ cx: 1, cy: 0, heights: new Int16Array(GROUND_CHUNK_SAMPLE_COUNT), paint: null });

      const [near, far] = call('list_objects', { kind: 'ground-chunk' }) as { id: string; name: string }[];
      const heights = (call('get_object', { kind: 'ground-chunk', id: near.id }) as { heights: (number | null)[][] })
        .heights;
      const beyond = call('get_object', { kind: 'ground-chunk', id: far.id }) as {
        first_cell: unknown;
        heights: (number | null)[][];
      };

      expect(near.name).toBe('cols 1-16, rows 1-16');
      expect([heights[1][2], heights[0][0], heights[0][1], heights[15][0]]).toEqual([1, -0.5, 0, null]);
      expect(beyond.first_cell).toEqual({ col: 17, row: 1 });
      expect([beyond.heights[0][3], beyond.heights[0][4]]).toEqual([0, null]);

      seat(PeerRole.Player);
      fogWestOf(2);
      const fogged = (call('get_object', { kind: 'ground-chunk', id: near.id }) as { heights: (number | null)[][] })
        .heights;
      expect([fogged[1][1], fogged[1][2]]).toEqual([null, 1]);
    });
  });
});
