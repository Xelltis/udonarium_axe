import { cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import {
  blockedByTerrain,
  terrainBlocksJump,
  terrainBlocksMovement,
  terrainStopsHand,
  wallsByTerrain,
} from '@axe/domain/tabletop/move/blocked-cells';
import { countCells } from '@axe/domain/tabletop/move/reachable-cells';
import { DoorStyle, Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';

function block(): Terrain {
  return Terrain.create('block', 1, 1, 1, '', '');
}

describe('terrainBlocksMovement', () => {
  it('stops a piece at a wall', () => {
    const wall = block();
    wall.mode = TerrainViewState.ALL;

    expect(terrainBlocksMovement(wall)).toBe(true);
  });

  it('lets a piece over a floor laid flat', () => {
    const floor = block();
    floor.mode = TerrainViewState.FLOOR;

    expect(terrainBlocksMovement(floor)).toBe(false);
  });

  it('stops a piece at a flat block too sheer to get up', () => {
    const cliff = block();
    cliff.mode = TerrainViewState.FLOOR;
    cliff.blocksClimb = true;

    expect(terrainBlocksMovement(cliff)).toBe(true);
  });

  it('lets a piece through a door standing open, sheer or not', () => {
    const door = block();
    door.mode = TerrainViewState.ALL;
    door.blocksClimb = true;
    door.doorStyle = DoorStyle.SWING;
    door.isDoorOpen = true;

    expect(terrainBlocksMovement(door)).toBe(false);
  });

  it('lets a piece past anything hung on a wall of the table', () => {
    const shelf = block();
    shelf.blocksClimb = true;
    shelf.location.surface = 'north-wall';

    expect(terrainBlocksMovement(shelf)).toBe(false);
  });
});

describe('a block that says how it takes a piece walking at it', () => {
  function flat(passage: string): Terrain {
    const floor = block();
    floor.mode = TerrainViewState.FLOOR;
    floor.passage = passage;
    return floor;
  }

  it('stops a piece, and a jump, at a flat block that lets nobody through', () => {
    expect(terrainBlocksMovement(flat('shut'))).toBe(true);
    expect(terrainBlocksJump(flat('shut'))).toBe(true);
    expect(terrainBlocksMovement(flat(''))).toBe(false);
    expect(terrainBlocksJump(flat(''))).toBe(false);
  });

  it('lets everybody through a block that says so, walls, sheer faces and all', () => {
    const wall = block();
    wall.mode = TerrainViewState.ALL;
    wall.blocksClimb = true;
    wall.passage = 'open';

    expect(terrainBlocksMovement(wall)).toBe(false);
    expect(terrainBlocksJump(wall)).toBe(false);
  });

  it('lets a piece through a door standing open, whatever the block says', () => {
    const door = flat('shut');
    door.doorStyle = DoorStyle.SWING;
    door.isDoorOpen = true;

    expect(terrainBlocksMovement(door)).toBe(false);
    expect(terrainBlocksJump(door)).toBe(false);
    expect(terrainStopsHand(door)).toBe(false);
  });

  it('stops a piece carried by hand at a block that lets nobody through, low as it is', () => {
    expect(terrainStopsHand(flat('shut'))).toBe(true);
    expect(terrainStopsHand(flat(''))).toBe(false);
  });

  it('lets a piece carried by hand through a block that lets everybody through, sheer as it is', () => {
    const tree = flat('open');
    tree.blocksClimb = true;

    expect(terrainStopsHand(tree)).toBe(false);
  });
});

describe('the cells and the sides between them a block closes', () => {
  const GRID = 50;
  const grid = cellGridOf(6, 6, GRID, GridType.SQUARE);
  const at = (col: number, row: number) => cellIndexOf(grid, col, row);

  function board(x: number, y: number, width: number, depth: number, passage: string): Terrain {
    const terrain = Terrain.create('板', width, depth, 2, '', '');
    terrain.location.x = x;
    terrain.location.y = y;
    terrain.passage = passage;
    return terrain;
  }

  it('shuts the step across a board as thin as nothing laid on the line between two squares, and no square', () => {
    const between = board(2 * GRID, GRID, 1, 0, 'shut');

    const walls = wallsByTerrain(grid, [between]);

    expect(countCells(blockedByTerrain(grid, [between]))).toBe(0);
    expect(walls.closes(at(2, 0), at(2, 1))).toBe(true);
    expect(walls.closes(at(1, 0), at(1, 1))).toBe(false);
    expect(walls.closes(at(3, 0), at(3, 1))).toBe(false);
  });

  it('shuts nothing for a board that goes by its walls, as every table built before walked', () => {
    const between = board(2 * GRID, GRID, 1, 0, '');

    expect(wallsByTerrain(grid, [between]).isEmpty).toBe(true);
    expect(countCells(blockedByTerrain(grid, [between]))).toBe(0);
  });

  it('closes a square a board that lets nobody through runs across, off its middle as it may be', () => {
    const across = board(2 * GRID, 1.3 * GRID, 1, 0, 'shut');

    expect(blockedByTerrain(grid, [across]).get(at(2, 1))).toBe(true);
    across.passage = '';
    expect(blockedByTerrain(grid, [across]).get(at(2, 1))).toBe(false);
  });

  it('closes every hex a board that lets nobody through runs across, and shuts no side', () => {
    const hex = cellGridOf(6, 6, GRID, GridType.HEX_VERTICAL);
    const across = board(GRID, 2.3 * GRID, 3, 0, 'shut');

    expect(countCells(blockedByTerrain(hex, [across]))).toBeGreaterThan(0);
    expect(wallsByTerrain(hex, [across]).isEmpty).toBe(true);
    across.passage = '';
    expect(countCells(blockedByTerrain(hex, [across]))).toBe(0);
  });

  it('closes nothing for a big block that lets everybody through', () => {
    const big = board(2 * GRID, 2 * GRID, 2, 2, 'open');

    expect(countCells(blockedByTerrain(grid, [big]))).toBe(0);
    expect(wallsByTerrain(grid, [big]).isEmpty).toBe(true);
    big.passage = '';
    expect(countCells(blockedByTerrain(grid, [big]))).toBe(4);
  });
});
