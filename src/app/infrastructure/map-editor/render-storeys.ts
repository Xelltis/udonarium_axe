import { cellOriginOffset } from '@axe/domain/map-editor/grid-cells';
import { type MapScene, sceneHeightPx, sceneWidthPx } from '@axe/domain/map-editor/scene';
import type { Stairwell } from '@axe/domain/map-editor/stairwells';
import { type FloorLaid, outlineOfSlab, type Slab, SLAB_COLOUR } from '@axe/domain/map-editor/storeys';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { traceShape } from '@axe/domain/tabletop/shape-path';

/** How dark what lies under the storey worked on is drawn. */
const UNDER_VEIL = 'rgba(12, 15, 24, 0.6)';
/** How far aside the shade under the edge of a floor falls, in cells. */
const EDGE_SHADE = 0.2;

/** Darkens all of a map drawn so far, for the storey drawn over it next to stand out from. */
export function veilUnder(ctx: CanvasRenderingContext2D, scene: MapScene): void {
  ctx.save();
  ctx.fillStyle = UNDER_VEIL;
  ctx.fillRect(0, 0, sceneWidthPx(scene), sceneHeightPx(scene));
  ctx.restore();
}

/** An outline told in cells, in the pixels of the map. */
function onScene(outline: readonly MapSpot[], { cellPx }: MapScene): { readonly x: number; readonly y: number }[] {
  return outline.map(({ x, y }) => ({ x: x * cellPx, y: y * cellPx }));
}

/** The path round all the pieces of a floor taken together. */
function floorPath(ctx: CanvasRenderingContext2D, scene: MapScene, slabs: readonly Slab[], grid: CellGrid): void {
  ctx.beginPath();
  for (const slab of slabs) traceShape(ctx, onScene(outlineOfSlab(slab, grid), scene));
}

/**
 * Draws the floor of a storey over what lies under it: what `paint` draws, within the pieces the floor is laid in alone,
 * which end at the walls it runs up to and at the stairs that come up to it, with a line round it and the shade it throws
 * on what is under it past its edge, where anything is drawn there.
 */
export function drawStoreyFloor(
  ctx: CanvasRenderingContext2D,
  scene: MapScene,
  { slabs, wells }: Pick<FloorLaid, 'slabs' | 'wells'>,
  grid: CellGrid,
  paint: () => void,
  isOverOther = true
): void {
  if (slabs.length < 1) return;
  const corner = cellOriginOffset(scene.gridType, scene.cellPx);
  const onTable = (draw: () => void, aside = 0) => {
    ctx.translate(corner.x + aside, corner.y - aside);
    draw();
    ctx.translate(-corner.x - aside, aside - corner.y);
  };
  const width = Math.max(1.5, scene.cellPx / 16);
  if (isOverOther) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    onTable(() => {
      floorPath(ctx, scene, slabs, grid);
      ctx.fill();
    }, EDGE_SHADE * scene.cellPx);
    // Half of the line falls under the floor, and with it those between its pieces.
    ctx.strokeStyle = SLAB_COLOUR;
    ctx.lineWidth = 2 * width;
    onTable(() => {
      floorPath(ctx, scene, slabs, grid);
      ctx.stroke();
    });
    ctx.restore();
  }
  ctx.save();
  onTable(() => {
    floorPath(ctx, scene, slabs, grid);
    ctx.clip();
  });
  paint();
  if (isOverOther) onTable(() => outlineWells(ctx, scene, wells, width));
  ctx.restore();
}

/** Draws the line round each stair that comes up to a floor, as far as that falls on the floor. */
function outlineWells(
  ctx: CanvasRenderingContext2D,
  scene: MapScene,
  wells: readonly Stairwell[],
  width: number
): void {
  ctx.strokeStyle = SLAB_COLOUR;
  ctx.lineWidth = 2 * width;
  for (const well of wells) {
    ctx.beginPath();
    traceShape(ctx, onScene(well, scene));
    ctx.closePath();
    ctx.stroke();
  }
}
