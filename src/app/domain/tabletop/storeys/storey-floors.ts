import { groundLiftOfBlock, type GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import type { FloorBox, FloorPiece, StoreyFloors } from '@axe/domain/tabletop/storeys/floor-between';
import { storeyFloorOf, storeyOf } from '@axe/domain/tabletop/storeys/storey-tag';
import { type Terrain } from '@axe/domain/tabletop/terrain';
import { terrainBoxOf } from '@axe/domain/tabletop/terrain-box';
import { terrainTopPx } from '@axe/domain/tabletop/terrain-height';

/** Reads the floors out of the blocks of the storeys over the ground; a storey with no floor of its own is as low as its lowest block. */
export function storeyFloorsOf(upper: readonly Terrain[], gridSize: number, ground: GroundSurface): StoreyFloors {
  const pieces: FloorPiece[] = [];
  const storeys = new Map<number, FloorBox & { topPx: number }>();
  for (const terrain of upper) {
    const storey = storeyOf(terrain);
    const lift = groundLiftOfBlock(ground, gridSize, terrain);
    const topPx = terrainTopPx(terrain, gridSize) + lift;
    const footPx = topPx - terrain.height * gridSize;
    const { minX, minY, maxX, maxY } = terrainBoxOf(terrain, gridSize);
    const isFloor = storeyFloorOf(terrain) !== null;
    if (isFloor) pieces.push({ minX, minY, maxX, maxY, storey, topPx, footPx });
    const level = isFloor ? topPx : footPx;
    const held = storeys.get(storey);
    storeys.set(storey, {
      minX: Math.min(held?.minX ?? Infinity, minX),
      minY: Math.min(held?.minY ?? Infinity, minY),
      maxX: Math.max(held?.maxX ?? -Infinity, maxX),
      maxY: Math.max(held?.maxY ?? -Infinity, maxY),
      topPx: Math.min(held?.topPx ?? Infinity, level),
    });
  }
  return { count: Math.max(1, ...storeys.keys()), pieces, storeys };
}
