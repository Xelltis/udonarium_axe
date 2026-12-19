/**
 * How a block takes a piece walking at it.
 *
 * - `auto`: as its walls and faces say, as blocks always have: walls rising over the floor or a face
 *   too sheer to climb stand in the way, and a block as thin as nothing stands in nobody's.
 * - `shut`: nobody goes through, however thin it is or however low.
 * - `open`: everybody goes through at the height of the floor, however big it is, and nobody ends up
 *   on top of it.
 */
export type TerrainPassage = 'auto' | 'shut' | 'open';

export const TERRAIN_PASSAGES: readonly TerrainPassage[] = ['auto', 'shut', 'open'];

/** A passage as written, read as `auto` where it says nothing this knows, as a block saved before it could say does. */
export function asTerrainPassage(value: unknown): TerrainPassage {
  return value === 'shut' || value === 'open' ? value : 'auto';
}

/** How the block takes a piece walking at it; see {@link TerrainPassage}. */
export function terrainPassageOf(terrain: { readonly passage?: unknown }): TerrainPassage {
  return asTerrainPassage(terrain.passage);
}

/** A passage as a block keeps it: nothing for `auto`, so a block that never said stays as it was. */
export function encodeTerrainPassage(passage: TerrainPassage): string {
  return passage === 'auto' ? '' : passage;
}
