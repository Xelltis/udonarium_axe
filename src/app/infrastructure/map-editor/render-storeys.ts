import { cellOriginOffset } from '@axe/domain/map-editor/grid-cells';
import { type MapScene, sceneHeightPx, sceneWidthPx } from '@axe/domain/map-editor/scene';
import type { Stairwell } from '@axe/domain/map-editor/stairwells';
import { type FloorLaid, SLAB_COLOUR } from '@axe/domain/map-editor/storeys';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { traceShape } from '@axe/domain/tabletop/shape-path';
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

/** Keeps what is drawn from here on off what is cut out of a floor for stairs. */
function clipOutWells(ctx: CanvasRenderingContext2D, scene: MapScene, wells: readonly Stairwell[]): void {
  const [width, height] = [sceneWidthPx(scene), sceneHeightPx(scene)];
  for (const well of wells) {
    ctx.beginPath();
    ctx.rect(-width, -height, 3 * width, 3 * height);
    traceShape(ctx, onScene(well, scene));
    ctx.clip('evenodd');
  }
}

function onScene(well: Stairwell, { cellPx }: MapScene): { readonly x: number; readonly y: number }[] {
  return well.map(({ x, y }) => ({ x: x * cellPx, y: y * cellPx }));
}

/**
 * Draws the floor of a storey over what lies under it: what `paint` draws, within the cells of the floor alone and off the
 * stairs that come up to it, with a line round it and the shade the floor throws on what is under it past its edge, where
 * anything is drawn there.
 */
export function drawStoreyFloor(
  ctx: CanvasRenderingContext2D,
  scene: MapScene,
  { cells, wells }: Pick<FloorLaid, 'cells' | 'wells'>,
  grid: CellGrid,
  paint: () => void,
  isOverOther = true
): void {
  if (cells.size < 1) return;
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
      clipOutWells(ctx, scene, wells);
      cellsPath(ctx, grid, cells);
      ctx.fill();
    }, EDGE_SHADE * scene.cellPx);
    ctx.restore();
  }
  ctx.save();
  onTable(() => {
    cellsPath(ctx, grid, cells);
    ctx.clip();
    clipOutWells(ctx, scene, wells);
  });
  paint();
  ctx.restore();
  if (isOverOther) onTable(() => outlineFloor(ctx, scene, { cells, wells }, grid));
}

/** Draws the line round a floor: along the outer sides of its cells, and round each stair as far as that lies in them. */
function outlineFloor(
  ctx: CanvasRenderingContext2D,
  scene: MapScene,
  { cells, wells }: Pick<FloorLaid, 'cells' | 'wells'>,
  grid: CellGrid
): void {
  const width = Math.max(1.5, scene.cellPx / 16);
  ctx.save();
  clipOutWells(ctx, scene, wells);
  outlineCells(ctx, grid, cells, SLAB_COLOUR, width);
  cellsPath(ctx, grid, cells);
  ctx.clip();
  // Half of the line round a stair falls on the stair, where nothing of the floor is drawn.
  ctx.lineWidth = 2 * width;
  for (const well of wells) {
    ctx.beginPath();
    traceShape(ctx, onScene(well, scene));
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}
