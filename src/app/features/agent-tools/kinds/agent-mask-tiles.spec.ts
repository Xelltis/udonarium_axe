import { TestBed } from '@angular/core/testing';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TabletopActionService } from '@axe/application/tabletop/tabletop-action.service';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { resetPeerContextProvider, setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ObjectStore } from '@axe/core/sync/object-store';
import { delay } from '@axe/core/util/delay';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { AgentKindTools } from '@axe/features/agent-tools/agent-kind-tools.service';
import {
  maskTileCount,
  maskTilesOver,
  MAX_TILED_MASKS,
  nextMaskNumber,
  rectsOverlap,
  stretchBetween,
} from '@axe/features/agent-tools/kinds/agent-mask-tiles';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const GRID = 50;
const signal = new AbortController().signal;

describe('agent-mask-tiles', () => {
  it('takes a stretch between two corners given either way round', () => {
    expect(stretchBetween({ col: 6, row: 2 }, { col: 2, row: 4 })).toEqual({ west: 2, north: 2, east: 6, south: 4 });
  });

  it('covers a stretch row by row with masks a size a side, smaller where the stretch runs out', () => {
    const stretch = { west: 2, north: 2, east: 6, south: 4 };

    expect(maskTilesOver(stretch, 2)).toEqual([
      { col: 2, row: 2, cols: 2, rows: 2 },
      { col: 4, row: 2, cols: 2, rows: 2 },
      { col: 6, row: 2, cols: 1, rows: 2 },
      { col: 2, row: 4, cols: 2, rows: 1 },
      { col: 4, row: 4, cols: 2, rows: 1 },
      { col: 6, row: 4, cols: 1, rows: 1 },
    ]);
    expect(maskTileCount(stretch, 2)).toBe(6);
    expect(maskTileCount({ west: 1, north: 1, east: 21, south: 20 }, 1)).toBe(420);
  });

  it('tells rectangles that share area from those that only touch', () => {
    const square = { left: 0, top: 0, right: 50, bottom: 50 };
    expect(rectsOverlap(square, { left: 49, top: 49, right: 99, bottom: 99 })).toBe(true);
    expect(rectsOverlap(square, { left: 50, top: 0, right: 100, bottom: 50 })).toBe(false);
  });

  it('numbers on past the masks named the prefix and a number, and from 1 where there are none', () => {
    expect(nextMaskNumber('霧', ['霧1', '霧12', '霧の壁', '霧 3', '森7'])).toBe(13);
    expect(nextMaskNumber('霧', ['森1'])).toBe(1);
  });
});

describe('table-mask actions on the whole kind', () => {
  let tools: AgentKindTools;
  let table: GameTable;

  function call(tool: string, args: Record<string, unknown> = {}): unknown {
    return tools.handlers[tool](args, { signal });
  }
  function act(action: string, args: Record<string, unknown>): unknown {
    return call('act_on_object', { kind: 'table-mask', action, args });
  }
  function masks(): GameTableMask[] {
    return ObjectStore.instance.getObjects<GameTableMask>(GameTableMask);
  }
  function placed(mask: GameTableMask): number[] {
    return [mask.location.x, mask.location.y, mask.width, mask.height];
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
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.width = 20;
    table.height = 15;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    tools = TestBed.inject(AgentKindTools);
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    resetPeerContextProvider();
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('covers a stretch with masks made as the menu makes one, numbered on from those of the same name', async () => {
    const made = vi.spyOn(TestBed.inject(TabletopActionService), 'createGameTableMask');

    expect(act('tile', { from: { col: 2, row: 2 }, to: { col: 6, row: 4 }, size: 2, name: '霧' })).toEqual({
      made: 6,
      first: '霧1',
      last: '霧6',
    });
    expect(made).toHaveBeenCalledTimes(6);
    const laid = masks();
    expect(laid.map((mask) => mask.name)).toEqual(['霧1', '霧2', '霧3', '霧4', '霧5', '霧6']);
    expect(laid.map(placed)).toEqual([
      [50, 50, 2, 2],
      [150, 50, 2, 2],
      [250, 50, 1, 2],
      [50, 150, 2, 1],
      [150, 150, 2, 1],
      [250, 150, 1, 1],
    ]);
    expect(laid.every((mask) => mask.parent === table && !mask.isLock && mask.owner === '')).toBe(true);
    await delay();

    expect(act('tile', { from: { col: 1, row: 1 }, to: { col: 1, row: 1 }, name: '霧' })).toMatchObject({
      first: '霧7',
    });
    const plain = TestBed.inject(TabletopActionService).createGameTableMask({ x: 0, y: 0, z: 0 })!.name;
    await delay();
    expect(act('tile', { from: { col: 3, row: 3 }, to: { col: 3, row: 3 } })).toEqual({
      made: 1,
      first: `${plain}1`,
      last: `${plain}1`,
    });
  });

  it('lays the masks in cells, cut off where the table ends, on a table counting cells two to a square', () => {
    table.squareSpan = 2;

    act('tile', { from: { col: 9, row: 7 }, to: { col: 10, row: 8 }, name: '霧' });

    expect(masks().map(placed)).toEqual([
      [800, 600, 2, 2],
      [900, 600, 2, 2],
      [800, 700, 2, 1],
      [900, 700, 2, 1],
    ]);
  });

  it(`refuses more than ${MAX_TILED_MASKS} masks at once, a square off the table and a table of hexes, laying none`, () => {
    table.width = 30;
    table.height = 30;

    expect(() => act('tile', { from: { col: 1, row: 1 }, to: { col: 21, row: 20 } })).toThrow(
      `That would lay 420 masks, more than the ${MAX_TILED_MASKS} laid at once`
    );
    expect(() => act('tile', { from: { col: 1, row: 1 }, to: { col: 31, row: 1 } })).toThrow(
      'There is no square 31,1 on the table in view.'
    );
    table.gridType = GridType.HEX_VERTICAL;
    expect(() => act('tile', { from: { col: 1, row: 1 }, to: { col: 2, row: 2 } })).toThrow(/this one is of hexes/);
    expect(() => act('clear', { from: { col: 1, row: 1 }, to: { col: 2, row: 2 } })).toThrow(/this one is of hexes/);
    expect(masks()).toEqual([]);
  });

  it('takes away the masks lying over any square of a stretch, or only those whose name starts as given', async () => {
    act('tile', { from: { col: 1, row: 1 }, to: { col: 4, row: 1 }, name: '霧' });
    act('tile', { from: { col: 1, row: 2 }, to: { col: 4, row: 2 }, name: '壁' });
    const wide = masks().find((mask) => mask.name === '霧1')!;
    wide.width = 3;
    await delay();
    const destroyed = vi.spyOn(GameTableMask.prototype, 'destroy');

    expect(act('clear', { from: { col: 3, row: 1 }, to: { col: 4, row: 2 }, name: '霧' })).toEqual({ removed: 3 });
    expect(destroyed).toHaveBeenCalledTimes(3);
    await delay();
    expect(masks().map((mask) => mask.name)).toEqual(['霧2', '壁1', '壁2', '壁3', '壁4']);

    expect(act('clear', { from: { col: 2, row: 2 }, to: { col: 1, row: 1 } })).toEqual({ removed: 3 });
    await delay();
    expect(masks().map((mask) => mask.name)).toEqual(['壁3', '壁4']);
    expect(TestBed.inject(TabletopService).tableMasks).toHaveLength(2);
  });

  it('lists the actions on the whole kind as such, and refuses one given an id', () => {
    const [described] = call('describe_kinds', { kind: 'table-mask' }) as { actions: Record<string, unknown>[] }[];

    expect(described.actions).toEqual([
      expect.objectContaining({ name: 'tile', whole_kind: true, by: 'write' }),
      expect.objectContaining({ name: 'clear', whole_kind: true, by: 'write', destructive: true }),
    ]);
    expect(() =>
      call('act_on_object', {
        kind: 'table-mask',
        id: 'x',
        action: 'tile',
        args: { from: { col: 1, row: 1 }, to: { col: 1, row: 1 } },
      })
    ).toThrow('tile is done to the table-masks as a whole, not to one of them: give no id.');
    expect(() => act('tile', { from: { col: 1, row: 1 } })).toThrow(/args.to is required/);
  });
});
