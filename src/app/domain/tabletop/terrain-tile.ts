/** The most cells one tile of a tiled picture may span either way. */
export const MAX_TILE_CELLS = 8;

/**
 * How big one tile of a block's tiled picture is laid, in pixels: `acrossPx` along a side and east
 * to west on its top and underside, `upPx` up a side and north to south on its top and underside.
 */
export interface TerrainTile {
  readonly acrossPx: number;
  readonly upPx: number;
}

/** The fields of a block {@link terrainTileOf} reads, as they come out of a save of any age. */
export interface TerrainTileSource {
  readonly isTiledTexture: boolean;
  readonly tileCellsWide: unknown;
  readonly tileCellsHigh: unknown;
}

/**
 * How many cells one tile spans one way: a whole number from 1 to {@link MAX_TILE_CELLS}, and 1
 * wherever the field holds no number, an empty one included.
 */
export function readTileCells(value: unknown): number {
  if (typeof value === 'string' && value.trim().length < 1) return 1;
  if (typeof value !== 'number' && typeof value !== 'string') return 1;
  const cells = Number(value);
  if (!Number.isFinite(cells)) return 1;
  return Math.min(MAX_TILE_CELLS, Math.max(1, Math.round(cells)));
}

/** How big one tile of the block's picture is laid on a table of that cell size; null where it stretches its picture. */
export function terrainTileOf(terrain: TerrainTileSource, gridSize: number): TerrainTile | null {
  if (!terrain.isTiledTexture || !(gridSize > 0)) return null;
  return {
    acrossPx: readTileCells(terrain.tileCellsWide) * gridSize,
    upPx: readTileCells(terrain.tileCellsHigh) * gridSize,
  };
}

/**
 * How far into a tile a face starts, as a part of the tile, for a face that starts that far from
 * the board's edge: the whole cells left over from whole tiles, so a tile wider than a cell runs on
 * from one block to the next rather than starting again on each. Only whole cells count, which
 * leaves a picture tiled a cell to a tile laid exactly as it always was.
 */
export function tilePhaseOf(offsetPx: number, gridSize: number, tilePx: number): number {
  if (!(gridSize > 0) || !(tilePx > gridSize) || !Number.isFinite(offsetPx)) return 0;
  const tileCells = Math.round(tilePx / gridSize);
  if (tileCells <= 1) return 0;
  const cells = Math.round(offsetPx / gridSize);
  return (((cells % tileCells) + tileCells) % tileCells) / tileCells;
}
