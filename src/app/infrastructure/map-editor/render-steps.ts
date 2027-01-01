import { isRaised } from '@axe/domain/map-editor/raised-floor';
import type { CellLayer, ReliefLayer } from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import { type StepMark, stepMarksOf } from '@axe/domain/map-editor/step-marks';
import type { GridType } from '@axe/domain/tabletop/grid-type';
import type { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import type { GroundFace } from '@axe/domain/tabletop/ground/ground-treads';
import { traceShape } from '@axe/domain/tabletop/shape-path';
import { boardShapeOf } from '@axe/domain/tabletop/world/board-shape';
import { type StepEdge, steppedGroundPlan, type StepTop } from '@axe/domain/tabletop/world/stepped-ground-mesh';

/** What a stair is drawn in, by what it is made of. */
const STAIR_TONES: Readonly<Record<GroundFace, readonly [number, number, number]>> = {
  rock: [122, 109, 92],
  earth: [112, 84, 60],
  masonry: [168, 158, 137],
  rampart: [180, 171, 148],
  timber: [138, 100, 62],
  concrete: [150, 149, 143],
  ice: [170, 212, 230],
  plating: [122, 132, 142],
  underfloor: [128, 98, 68],
  footing: [92, 82, 70],
  mossy: [124, 128, 104],
};

/** How high ground is lightened, and how deep it is darkened, all it ever is, in cells. */
const FULL_CELLS = 4;
/** How far the shade at the foot of a drop reaches, in cells, for one as high as a cell and more. */
const SHADE_REACH = 0.34;
const SHADE_BANDS = 4;

/** How a map is laid out, as levelled ground is drawn on it. */
export interface StepsBoard {
  readonly cols: number;
  readonly rows: number;
  readonly cellPx: number;
  readonly gridType: GridType;
  /** What is set down on it: a floor on posts ends at the walls built there. */
  readonly things?: readonly SceneThing[];
}

interface Drawn {
  readonly key: string;
  readonly ground: GroundSurface;
  readonly tops: readonly StepTop[];
  readonly edges: readonly StepEdge[];
  readonly marks: readonly StepMark[];
}

/** What the levelled ground of a layer came to last, for a map drawn again and again to be laid out once. */
const drawnBefore = new WeakMap<ReliefLayer | CellLayer, Drawn>();

function drawnOf(layer: ReliefLayer | CellLayer, { cols, rows, cellPx, gridType, things }: StepsBoard): Drawn {
  const key = [cols, rows, cellPx, gridType].join();
  const ground = sceneGroundOf({ layers: [layer], things, cols, rows, cellPx, gridType });
  const before = drawnBefore.get(layer);
  if (before?.key === key && before.ground === ground) return before;
  const { hexes, box } = boardShapeOf(cols, rows, cellPx, gridType);
  const { tops, edges } = steppedGroundPlan(hexes, box, ground, cellPx);
  const drawn = { key, ground, tops, edges, marks: ground.treads ? stepMarksOf(ground.treads) : [] };
  drawnBefore.set(layer, drawn);
  return drawn;
}

/**
 * Draws the levelled ground of a relief layer as it is seen from above: lighter the higher it lies and darker the
 * deeper, a line along every drop with its shade at the foot of it, the steps of a stair one by one, and on each
 * stretch how high it is, and on each stair the way it climbs. The floors of rooms laid on posts are drawn so as well,
 * but for how high they are, which is as high as any of their kind.
 */
export function drawSteps(ctx: CanvasRenderingContext2D, layer: ReliefLayer | CellLayer, board: StepsBoard): void {
  const isFloor = layer.kind === 'cell';
  if (isFloor ? !isRaised(layer) : Object.keys(layer.treads ?? {}).length < 1) return;
  const { tops, edges, marks } = drawnOf(layer, board);
  const { cellPx } = board;
  ctx.save();
  drawTops(ctx, tops);
  drawShades(ctx, edges, cellPx);
  drawEdges(ctx, edges, cellPx);
  if (!isFloor) for (const mark of marks) drawMark(ctx, mark, cellPx);
  ctx.restore();
}

function drawTops(ctx: CanvasRenderingContext2D, tops: readonly StepTop[]): void {
  const byLook = new Map<string, StepTop[]>();
  for (const top of tops) {
    const key = top.dressed ? `${top.face} ${top.height}` : `${top.height}`;
    const alike = byLook.get(key);
    if (alike) alike.push(top);
    else byLook.set(key, [top]);
  }
  for (const alike of byLook.values()) {
    const [first] = alike;
    const share = Math.min(1, Math.abs(first.height) / FULL_CELLS);
    if (first.dressed) {
      const lit = 0.86 + 0.24 * (first.height > 0 ? share : -share);
      ctx.fillStyle = `rgb(${STAIR_TONES[first.face].map((tone) => Math.round(Math.min(255, tone * lit))).join()})`;
    } else {
      ctx.fillStyle =
        first.height >= 0 ? `rgba(255, 250, 232, ${0.05 + 0.17 * share})` : `rgba(12, 10, 16, ${0.14 + 0.3 * share})`;
    }
    ctx.beginPath();
    for (const { corners } of alike) traceShape(ctx, corners);
    ctx.fill();
  }
}

/** The shade at the foot of each drop, in bands fainter the further they are from it. */
function drawShades(ctx: CanvasRenderingContext2D, edges: readonly StepEdge[], cellPx: number): void {
  const width = (SHADE_REACH * cellPx) / SHADE_BANDS;
  ctx.lineCap = 'butt';
  ctx.lineWidth = width + 0.5;
  for (let band = 0; band < SHADE_BANDS; band++) {
    ctx.strokeStyle = `rgba(8, 6, 10, ${0.34 * (1 - band / SHADE_BANDS)})`;
    ctx.beginPath();
    for (const { from, to, top, foot, isRiser } of edges) {
      const reach = isRiser ? 0.25 : Math.min(1, 0.3 + (top - foot) * 0.7);
      if (band / SHADE_BANDS >= reach) continue;
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      if (length < 1e-6) continue;
      const off = (band + 0.5) * width;
      const [nx, ny] = [(-(to.y - from.y) / length) * off, ((to.x - from.x) / length) * off];
      ctx.moveTo(from.x + nx, from.y + ny);
      ctx.lineTo(to.x + nx, to.y + ny);
    }
    ctx.stroke();
  }
}

function drawEdges(ctx: CanvasRenderingContext2D, edges: readonly StepEdge[], cellPx: number): void {
  const lines = (chosen: readonly StepEdge[], style: string, width: number, inward: number) => {
    if (chosen.length < 1) return;
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const { from, to } of chosen) {
      const length = Math.max(1e-6, Math.hypot(to.x - from.x, to.y - from.y));
      const [nx, ny] = [((to.y - from.y) / length) * inward, (-(to.x - from.x) / length) * inward];
      ctx.moveTo(from.x + nx, from.y + ny);
      ctx.lineTo(to.x + nx, to.y + ny);
    }
    ctx.stroke();
  };
  const thin = Math.max(1, cellPx / 40);
  lines(
    edges.filter(({ isRiser }) => isRiser),
    'rgba(20, 15, 10, 0.55)',
    thin,
    0
  );
  const drops = edges.filter(({ isRiser }) => !isRiser);
  lines(drops, 'rgba(255, 248, 226, 0.6)', thin * 1.4, thin * 1.8);
  lines(drops, 'rgba(24, 18, 12, 0.92)', thin * 2.2, 0);
}

/** Writes on levelled ground how high it is, or draws on a stair the way it climbs. */
export function drawMark(ctx: CanvasRenderingContext2D, mark: StepMark, cellPx: number): void {
  const [x, y] = [mark.x * cellPx, mark.y * cellPx];
  if (mark.kind === 'climb') {
    const reach = (Math.min(mark.length, 3) * cellPx) / 2 - cellPx * 0.12;
    const [dx, dy] = [mark.way.x * reach, mark.way.y * reach];
    const head = cellPx * 0.2;
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [style, width] of [
      ['rgba(20, 15, 10, 0.75)', cellPx * 0.13],
      ['rgba(255, 224, 130, 0.98)', cellPx * 0.06],
    ] as const) {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x - dx, y - dy);
      ctx.lineTo(x + dx, y + dy);
      for (const side of [-1, 1]) {
        ctx.moveTo(x + dx, y + dy);
        ctx.lineTo(
          x + dx - (mark.way.x - side * mark.way.y * 0.8) * head,
          y + dy - (mark.way.y + side * mark.way.x * 0.8) * head
        );
      }
      ctx.stroke();
    }
    return;
  }
  const text = `${mark.height > 0 ? '+' : '−'}${Math.round(Math.abs(mark.height) * 100) / 100}`;
  ctx.font = `600 ${Math.round(cellPx * 0.36)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = cellPx * 0.1;
  ctx.strokeStyle = 'rgba(16, 14, 20, 0.8)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = mark.height > 0 ? 'rgb(255, 246, 214)' : 'rgb(196, 222, 255)';
  ctx.fillText(text, x, y);
}
