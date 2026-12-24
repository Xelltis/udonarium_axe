import { GameTable } from '@axe/domain/tabletop/game-table';

export type WallSurface = 'north-wall' | 'south-wall' | 'west-wall' | 'east-wall';

export interface WallSide {
  readonly surface: WallSurface;
  readonly labelPrefix: string;
  readonly labelMatrix: readonly [number, number, number, number] | null;
  readonly along: 'width' | 'depth';
  shown(table: GameTable): boolean;
  /** Whether the table has the grid lie on this wall, where it shows its grid at all. */
  gridded(table: GameTable): boolean;
}

export const WALL_SIDES: readonly WallSide[] = [
  {
    surface: 'north-wall',
    labelPrefix: 'N',
    labelMatrix: null,
    along: 'width',
    shown: (table) => table.showNorthWall,
    gridded: (table) => table.northWallGrid,
  },
  {
    surface: 'south-wall',
    labelPrefix: 'S',
    labelMatrix: [-1, 0, 0, 1],
    along: 'width',
    shown: (table) => table.showSouthWall,
    gridded: (table) => table.southWallGrid,
  },
  {
    surface: 'west-wall',
    labelPrefix: 'W',
    labelMatrix: null,
    along: 'depth',
    shown: (table) => table.showWestWall,
    gridded: (table) => table.westWallGrid,
  },
  {
    surface: 'east-wall',
    labelPrefix: 'E',
    labelMatrix: null,
    along: 'depth',
    shown: (table) => table.showEastWall,
    gridded: (table) => table.eastWallGrid,
  },
];

/** Whether the grid lies on the wall of this surface: the table shows its grid, and lets it lie on that wall. */
export function wallShowsGrid(table: GameTable, surface: WallSurface): boolean {
  const side = WALL_SIDES.find((wall) => wall.surface === surface);
  return table.gridShow && side !== undefined && side.gridded(table);
}
