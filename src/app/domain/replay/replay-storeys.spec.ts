import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { replayBoardOf } from '@axe/domain/replay/replay-board-index';
import { buildReplayBoardScene } from '@axe/domain/replay/replay-board-view';
import type { ReplayViewer } from '@axe/domain/replay/replay-event';
import { type ReplayObjectSnapshot, replayObjectSnapshotsOf } from '@axe/domain/replay/replay-keyframe';
import { replayStoreysOf } from '@axe/domain/replay/replay-storeys';
import { replaySightOf } from '@axe/domain/replay/replay-vision-scene';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCount, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { ensureFogMemoryOn } from '@axe/domain/tabletop/fog/fog-memory';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { layUpperFloor, standWall } from '@axe/testing/upper-storey';

const GRID = 50;

describe('a recorded table whose building has more than one storey', () => {
  let table: GameTable;

  beforeEach(() => {
    table = new GameTable();
    table.width = 12;
    table.height = 10;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function pieceAt(col: number, posZ: number, owner = ''): GameCharacter {
    const piece = GameCharacter.create('piece', 1, '');
    piece.location = { name: 'table', x: col * GRID, y: 3 * GRID };
    piece.posZ = posZ;
    piece.owner = owner;
    piece.isNpc = owner === '';
    return piece;
  }

  const recorded = (): ReplayObjectSnapshot[] => [
    ...replayObjectSnapshotsOf(ObjectStore.instance.getObjects()),
    { identifier: 'seat', aliasName: 'PeerCursor', syncData: { userId: 'alice', role: PeerRole.Player } },
  ];
  const drawn = (viewer?: ReplayViewer) =>
    buildReplayBoardScene(recorded(), viewer)!.pieces.map(({ identifier }) => identifier);
  const alice = { role: PeerRole.Player, userId: 'alice' } as ReplayViewer;

  it('is told of only where there is something over the ground', () => {
    standWall(table, { col: 1, row: 1, width: 1, height: 1 });
    expect(replayStoreysOf(replayBoardOf(recorded()), table.identifier, GRID)).toBeNull();

    layUpperFloor(table, { col: 0, row: 0, width: 6, height: 10 });
    const storeys = replayStoreysOf(replayBoardOf(recorded()), table.identifier, GRID)!;
    expect(storeys.floors.pieces).toEqual([
      { storey: 2, topPx: 100, footPx: 87.5, minX: 0, minY: 0, maxX: 300, maxY: 500 },
    ]);
  });

  it('is drawn up to the storey the pieces somebody plays are on, with what is there and under it', () => {
    const floor = layUpperFloor(table, { col: 0, row: 0, width: 6, height: 10 });
    const [low, high] = [1, 2].map((storey) => standWall(table, { col: 1, row: 1, width: 1, height: 1 }, storey));
    const [hero, monster] = [pieceAt(3, 0, 'alice'), pieceAt(4, 100)];

    expect(drawn().sort()).toEqual([low.identifier, hero.identifier].sort());

    hero.posZ = 100;
    expect(drawn().sort()).toEqual([floor, low, high, hero, monster].map(({ identifier }) => identifier).sort());
  });

  it('shows of the picture of a floor, which lies over all of the map, what lies where each piece of it does', () => {
    layUpperFloor(table, { col: 0, row: 0, width: 6, height: 10 });
    pieceAt(3, 100, 'alice');

    const [floor] = buildReplayBoardScene(recorded())!.pieces.filter(({ floorOf }) => floorOf);
    expect(floor.floorOf).toEqual({ cols: 12, rows: 10 });
  });

  it('is floor beside a stair no further than that is cut along it, as it is drawn', () => {
    const cut = [
      { x: 0, y: 0 },
      { x: 6, y: 0 },
      { x: 0, y: 10 },
    ];
    layUpperFloor(table, { col: 0, row: 0, width: 6, height: 10 }, 2, 2, cut);
    const hero = pieceAt(0, 100, 'alice');
    const shown = () => replayStoreysOf(replayBoardOf(recorded()), table.identifier, GRID)!.shown;
    expect(shown()).toBe(2);
    const [floor] = buildReplayBoardScene(recorded())!.pieces.filter(({ floorOf }) => floorOf);
    expect(floor.floorOf!.cut).toEqual(cut);

    hero.location = { name: 'table', x: 5 * GRID, y: 8 * GRID };
    expect(shown()).toBe(1);
  });

  it('keeps from a seat what is under the floor it stands on, in the dark and under the fog', () => {
    layUpperFloor(table, { col: 0, row: 0, width: 6, height: 10 });
    pieceAt(3, 100, 'alice').visionRange = 4;
    const under = { x: 4.5 * GRID, y: 3.5 * GRID, z: 25 };

    table.darknessEnabled = true;
    table.globalIllumination = 1;
    const sight = replaySightOf(recorded(), alice);
    expect([sight.sees(under.x, under.y, under.z), sight.sees(under.x, under.y, 125)]).toEqual([false, true]);
  });

  it('reads the fog of the storey it is drawn up to, and remembers each by itself', () => {
    layUpperFloor(table, { col: 0, row: 0, width: 6, height: 10 });
    table.fogEnabled = true;
    const hero = pieceAt(1, 100, 'alice');
    hero.visionRange = 1;
    const grid = cellGridOf(12, 10, GRID, GridType.SQUARE);
    const been = (col: number) => {
      const cells = new CellBits(cellCount(grid));
      cells.set(cellIndexOf(grid, col, 3));
      return cells;
    };
    ensureFogMemoryOn(table).write(grid, been(4), been(5));
    const explored = () => {
      const { fog } = replaySightOf(recorded(), alice);
      return [1, 4, 5].filter((col) => fog!.explored.get(cellIndexOf(grid, col, 3)));
    };

    expect(explored()).toEqual([1, 5]);
    hero.posZ = 0;
    expect(explored()).toEqual([1, 4]);
  });
});
