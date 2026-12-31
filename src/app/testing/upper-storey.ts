import type { GameTable } from '@axe/domain/tabletop/game-table';
import { type FloorCut, storeyTold } from '@axe/domain/tabletop/storeys/storey-tag';
import { Terrain } from '@axe/domain/tabletop/terrain';

/** What of a table something lies over, in cells. */
interface CellBox {
  readonly col: number;
  readonly row: number;
  readonly width: number;
  readonly height: number;
}

/** How thick the floor of an upper storey is in the specs, in cells. */
const THICK = 0.25;

/** Lays a piece of the floor of an upper storey on a table, its top so many cells over the board and cut to some corners of its box where told, as the map editor lays one. */
export function layUpperFloor(
  table: GameTable,
  { col, row, width, height }: CellBox,
  storey = 2,
  floorAt = 2 * (storey - 1),
  cut?: FloorCut
): Terrain {
  const floor = Terrain.create('floor', width, height, THICK, 'edge', 'boards');
  floor.location = { name: 'table', x: col * table.gridSize, y: row * table.gridSize };
  floor.altitude = floorAt - THICK;
  floor.storey = storeyTold(storey, { cols: table.width, rows: table.height, ...(cut ? { cut } : {}) });
  floor.isLocked = true;
  floor.blocksSight = false;
  floor.blocksLight = false;
  table.appendChild(floor);
  return floor;
}

/** Stands a wall two cells tall on a storey of a table. */
export function standWall(table: GameTable, { col, row, width, height }: CellBox, storey = 1): Terrain {
  const wall = Terrain.create('wall', width, height, 2, 'stone', 'stone');
  wall.location = { name: 'table', x: col * table.gridSize, y: row * table.gridSize };
  wall.altitude = 2 * (storey - 1);
  wall.storey = storeyTold(storey);
  wall.isLocked = true;
  wall.blocksClimb = true;
  table.appendChild(wall);
  return wall;
}
