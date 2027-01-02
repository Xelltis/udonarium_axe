import { ambienceColorOf, type AmbienceKind } from '@axe/domain/effect/ambience/ambience-kind';
import { cellCenterOf, type CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { cellsPath, outlineCells } from '@axe/infrastructure/map-editor/cell-outline';

/** One look laid over the ground of a map, as it is told from others on a map seen from above. */
export interface MapLook {
  readonly kind: AmbienceKind;
  /** The colour chosen for it, or empty for its kind's own. */
  readonly color: string;
  /** The cells it is laid over. */
  readonly cells: ReadonlySet<number>;
  /** The largest rectangle of them, in cells, which its picture is shown in the middle of. */
  readonly box: { readonly col: number; readonly row: number; readonly width: number; readonly height: number };
}

/** How large the picture of a look is shown, as a share of its rectangle and in cells at the least and the most. */
const BADGE_SHARE = 0.8;
const LEAST_BADGE = 0.9;
const MOST_BADGE = 3;

/**
 * Draws the looks over the ground of a map seen from above: what each covers in its colour with a line round it, and
 * its picture in the middle, as what it is only shows in three dimensions.
 */
export function renderLooks(
  ctx: CanvasRenderingContext2D,
  looks: readonly MapLook[],
  grid: CellGrid,
  pictureOf: (look: MapLook) => CanvasImageSource | null
): void {
  ctx.save();
  for (const look of looks) {
    const colour = ambienceColorOf(look.kind, look.color);
    cellsPath(ctx, grid, look.cells);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.globalAlpha = 1;
    outlineCells(ctx, grid, look.cells, colour, Math.max(1.5, grid.sizePx / 20));
  }
  for (const look of looks) {
    const picture = pictureOf(look);
    if (!picture) continue;
    const { col, row, width, height } = look.box;
    const [from, to] = [cellIndexOf(grid, col, row), cellIndexOf(grid, col + width - 1, row + height - 1)];
    if (from < 0 || to < 0) continue;
    const [a, b] = [cellCenterOf(grid, from), cellCenterOf(grid, to)];
    const share = Math.min(width, height) * BADGE_SHARE;
    const size = Math.max(LEAST_BADGE, Math.min(MOST_BADGE, share)) * grid.sizePx;
    drawBadge(ctx, picture, (a.x + b.x) / 2, (a.y + b.y) / 2, size);
  }
  ctx.restore();
}

/** Draws a picture cut round about a point, with a rim to set it off from the map. */
function drawBadge(
  ctx: CanvasRenderingContext2D,
  picture: CanvasImageSource,
  x: number,
  y: number,
  size: number
): void {
  const { width = 4, height = 3 } = picture as { width?: number; height?: number };
  const across = (size * width) / Math.max(1, height);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, size / 2, 0, Math.PI * 2);
  ctx.save();
  ctx.clip();
  ctx.drawImage(picture, x - across / 2, y - size / 2, across, size);
  ctx.restore();
  ctx.lineWidth = Math.max(1.5, size / 24);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.stroke();
  ctx.restore();
}
