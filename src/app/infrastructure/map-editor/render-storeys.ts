import { cellOriginOffset } from '@axe/domain/map-editor/grid-cells';
import { type MapScene, sceneHeightPx, sceneWidthPx } from '@axe/domain/map-editor/scene';
import { SLAB_COLOUR } from '@axe/domain/map-editor/storeys';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { cellsPath, outlineCells } from '@axe/infrastructure/map-editor/cell-outline';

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

/**
 * Draws the floor of a storey over what lies under it: what `paint` draws, within the cells of the floor alone, with a
 * line round them and the shade the floor throws on what is under it past its edge, where anything is drawn there.
 */
export function drawStoreyFloor(
  ctx: CanvasRenderingContext2D,
  scene: MapScene,
  floor: ReadonlySet<number>,
  grid: CellGrid,
  paint: () => void,
  isOverOther = true
): void {
  if (floor.size < 1) return;
  const corner = cellOriginOffset(scene.gridType, scene.cellPx);
  const onTable = (draw: () => void, aside = 0) => {
    ctx.translate(corner.x + aside, corner.y - aside);
    draw();
    ctx.translate(-corner.x - aside, aside - corner.y);
  };
  if (isOverOther) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    onTable(() => {
      cellsPath(ctx, grid, floor);
      ctx.fill();
    }, EDGE_SHADE * scene.cellPx);
    ctx.restore();
  }
  ctx.save();
  onTable(() => cellsPath(ctx, grid, floor));
  ctx.clip();
  paint();
  ctx.restore();
  if (isOverOther) onTable(() => outlineCells(ctx, grid, floor, SLAB_COLOUR, Math.max(1.5, scene.cellPx / 16)));
}
