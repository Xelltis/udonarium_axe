import { WALL_THICK, type WallCell, wallThickOf } from '@axe/domain/map-editor/wall-plan';
import { traceShape } from '@axe/domain/tabletop/shape-path';

/** How broad a pillar standing alone is drawn, in cells. */
const PILLAR = 0.56;
const EDGE = '#2c2925';
const STONE = '#8a857a';
const SHADOW = 'rgba(0, 0, 0, 0.3)';
/** How far the shadow of a wall falls to the north-east, in cells. */
const SHADOW_FALL = 0.13;
const PANE = '#a8d4f0';
const IRON = '#23262b';
const PORT = '#5c1c12';
const COUNTER = '#8a5a33';

/** The top of the stone of a kit, for walls to be filled with; null for one that is not to hand yet. */
export type WallCap = (kit: string) => CanvasImageSource | null;

const patterns = new WeakMap<object, CanvasPattern | null>();

function stoneOf(ctx: CanvasRenderingContext2D, cap: CanvasImageSource | null, cellPx: number): CanvasPattern | string {
  if (!cap) return STONE;
  let pattern = patterns.get(cap);
  if (pattern === undefined) {
    pattern = ctx.createPattern(cap, 'repeat');
    patterns.set(cap, pattern);
  }
  if (!pattern) return STONE;
  // A tile of the stone is as wide as the wall it was taken from is thick, and a little more, so that it does not look woven.
  const scale = (cellPx * WALL_THICK * 1.6) / (cap as { width: number }).width;
  if (typeof DOMMatrix !== 'undefined') pattern.setTransform(new DOMMatrix([scale, 0, 0, scale, 0, 0]));
  return pattern;
}

/** The outline of the walls given, laid `out` further than they are, all in map pixels. */
function traceBands(ctx: CanvasRenderingContext2D, cells: readonly WallCell[], cellPx: number, out: number): void {
  ctx.beginPath();
  for (const { x, y, kit, look, runs } of cells) {
    const alone = look === 'pier' || look === 'stump';
    const half = ((alone ? PILLAR : wallThickOf(kit)) * cellPx) / 2 + out;
    const [cx, cy] = [x * cellPx, y * cellPx];
    // Turned the way the wall runs, for one that runs aslant to show no corner of it past its sides.
    const [way] = runs;
    const turn = way ? Math.atan2(way.y - y, way.x - x) : 0;
    const [hx, hy] = [Math.cos(turn) * half, Math.sin(turn) * half];
    traceShape(ctx, [
      { x: cx - hx + hy, y: cy - hy - hx },
      { x: cx + hx + hy, y: cy + hy - hx },
      { x: cx + hx - hy, y: cy + hy + hx },
      { x: cx - hx - hy, y: cy - hy + hx },
    ]);
    for (const run of runs) {
      const [tx, ty] = [run.x * cellPx, run.y * cellPx];
      const long = Math.hypot(tx - cx, ty - cy);
      if (long < 1e-6) continue;
      const [ax, ay] = [((tx - cx) / long) * half, ((ty - cy) / long) * half];
      // Wound the way a rectangle is, or the two would cut one another out where they overlap.
      traceShape(ctx, [
        { x: cx + ay, y: cy - ax },
        { x: tx + ay, y: ty - ax },
        { x: tx - ay, y: ty + ax },
        { x: cx - ay, y: cy + ax },
      ]);
    }
  }
}

/** What tells a wall dressed otherwise from a plain one: the panes of a window, the bars of a grate, the gaps of a ruin. */
function dress(ctx: CanvasRenderingContext2D, { x, y, look, runs }: WallCell, cellPx: number): void {
  if (look === '' || look === 'secret') return;
  const [cx, cy] = [x * cellPx, y * cellPx];
  const [run] = runs;
  const along = run ? Math.atan2(run.y - y, run.x - x) : 0;
  const unit = cellPx * WALL_THICK;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(along);
  if (look === 'window') {
    ctx.fillStyle = PANE;
    ctx.fillRect(-cellPx * 0.26, -unit * 0.18, cellPx * 0.52, unit * 0.36);
  } else if (look === 'port') {
    ctx.fillStyle = PORT;
    ctx.fillRect(-cellPx * 0.22, -unit * 0.32, cellPx * 0.44, unit * 0.64);
  } else if (look === 'stall') {
    ctx.fillStyle = COUNTER;
    ctx.fillRect(-cellPx * 0.5, -unit * 0.5, cellPx, unit);
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = Math.max(1, cellPx / 40);
    ctx.strokeRect(-cellPx * 0.5, -unit * 0.5, cellPx, unit);
  } else if (look === 'shut') {
    ctx.fillStyle = COUNTER;
    ctx.fillRect(-cellPx * 0.5, -unit * 0.22, cellPx, unit * 0.44);
  } else if (look === 'grate') {
    ctx.fillStyle = IRON;
    for (let bar = -2; bar <= 2; bar++) {
      ctx.beginPath();
      ctx.arc(bar * cellPx * 0.12, 0, unit * 0.13, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (look === 'ruin' || look === 'stump') {
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = Math.max(1, cellPx / 28);
    ctx.beginPath();
    ctx.moveTo(-unit * 0.3, -unit * 0.5);
    ctx.lineTo(unit * 0.05, -unit * 0.1);
    ctx.lineTo(-unit * 0.15, unit * 0.12);
    ctx.lineTo(unit * 0.3, unit * 0.5);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws the walls of a map as they run, seen from straight above: a band of the stone of their kit with its
 * edge and its shadow, joined from cell to cell. An arch is drawn as the shade it throws, since it is walked under.
 */
export function renderWalls(
  ctx: CanvasRenderingContext2D,
  cells: readonly WallCell[],
  cellPx: number,
  capOf: WallCap
): void {
  if (cells.length < 1) return;
  const [arches, walls] = [cells.filter(({ look }) => look === 'arch'), cells.filter(({ look }) => look !== 'arch')];
  const edge = Math.max(1, cellPx / 28);
  ctx.save();
  if (walls.length > 0) {
    ctx.save();
    ctx.translate(SHADOW_FALL * cellPx, -SHADOW_FALL * cellPx);
    traceBands(ctx, walls, cellPx, 0);
    ctx.fillStyle = SHADOW;
    ctx.fill();
    ctx.restore();
    traceBands(ctx, walls, cellPx, edge);
    ctx.fillStyle = EDGE;
    ctx.fill();
    for (const kit of new Set(walls.map((cell) => cell.kit))) {
      traceBands(
        ctx,
        walls.filter((cell) => cell.kit === kit),
        cellPx,
        0
      );
      ctx.fillStyle = stoneOf(ctx, capOf(kit), cellPx);
      ctx.fill();
    }
    for (const cell of walls) dress(ctx, cell, cellPx);
  }
  if (arches.length > 0) {
    traceBands(ctx, arches, cellPx, 0);
    ctx.globalAlpha *= 0.4;
    ctx.fillStyle = EDGE;
    ctx.fill();
  }
  ctx.restore();
}
