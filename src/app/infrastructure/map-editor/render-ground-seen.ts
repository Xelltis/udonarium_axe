import { ambienceColorOf, ambienceKindOf } from '@axe/domain/effect/ambience/ambience-kind';
import { cellOriginOffset } from '@axe/domain/map-editor/grid-cells';
import { reliefChunksOf } from '@axe/domain/map-editor/relief';
import { type FunctionLayer, type MapScene, parseCellKey, type ReliefLayer } from '@axe/domain/map-editor/scene';
import { sceneHeightPx, sceneWidthPx } from '@axe/domain/map-editor/scene';
import { sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import { TEXTURE_ASSET_URLS } from '@axe/domain/media/texture-catalog';
import { cellCount, type CellGrid, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import {
  GROUND_CHUNK_SAMPLES,
  GROUND_PAINT_FULL,
  GROUND_PAINT_LAYERS,
  GROUND_SAMPLES_PER_CELL,
} from '@axe/domain/tabletop/ground/ground-chunk-data';
import { GROUND_PAINT_PICTURES, GROUND_PAINT_TILE_CELLS } from '@axe/domain/tabletop/ground/ground-face-pictures';
import type { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { boardExtentPx } from '@axe/domain/tabletop/map-grid';
import { cellsPath, outlineCells } from '@axe/infrastructure/map-editor/cell-outline';

/** The picture of the ripples on water, which are laid faintly over its colour. */
const RIPPLES = TEXTURE_ASSET_URLS.shallows;
/** How much of its bed clear water hides, how much more the murkiest does, and how much the ripples on clear water show. */
const CLEAR_COVER = 0.5;
const MURKY_COVER = 0.42;
const RIPPLES_SHOW = 0.22;
const ICE = '#e3eff5';
const BANK = 'rgba(8, 14, 16, 0.45)';
/**
 * How many samples the paint of the ground is carried on past the edges of the board, as its picture begins before them
 * on hexes.
 */
const PAST_EDGE = 2;
/** How far apart the ground is looked at for how it leans, in cells, and how light and how dark that makes it at most. */
const LEANS_OVER = 0.25;
const MOST_LIT = 0.28;
const MOST_SHADED = 0.42;
const LEAN_SHOWS = 0.22;

/** Reads a picture by where it is served from, null for one that is not to hand. */
type PictureAt = (url: string) => CanvasImageSource | null;

/** Where the pictures the ground of a map is drawn with as it is seen are served from. */
export function groundSeenUrls({ layers }: MapScene): string[] {
  const shown = layers.filter(({ visible }) => visible);
  return [
    ...(shown.some((layer) => layer.kind === 'relief' && Object.keys(layer.paint ?? {}).length > 0)
      ? GROUND_PAINT_PICTURES
      : []),
    ...(shown.some(isWater) ? [RIPPLES] : []),
  ];
}

function isWater(layer: MapScene['layers'][number]): layer is FunctionLayer {
  return (
    layer.kind === 'function' &&
    layer.role === 'ambience' &&
    ambienceKindOf(layer.spec.ambience.kind, 'water') === 'water'
  );
}

/**
 * Draws over the floor of a map what its ground is seen to be from straight above: what it is painted with, light and
 * shade as it leans, and the water on it. None of it is of the picture a table is laid with, which shapes and floods
 * its own ground; it is for a picture of the map by itself.
 */
export function renderGroundSeen(ctx: CanvasRenderingContext2D, scene: MapScene, pictureAt: PictureAt): void {
  const { x, y } = cellOriginOffset(scene.gridType, scene.cellPx);
  ctx.save();
  ctx.translate(x, y);
  ctx.save();
  if (isHexGrid(scene.gridType)) {
    // Past the hexes along its edges there is no board.
    const grid = gridOf(scene);
    cellsPath(ctx, grid, Array(cellCount(grid)).keys());
    ctx.clip();
  }
  for (const layer of scene.layers) {
    if (layer.visible && layer.kind === 'relief') drawPaint(ctx, layer, scene, pictureAt);
  }
  drawLeaning(ctx, scene);
  ctx.restore();
  drawWater(ctx, scene, pictureAt);
  ctx.restore();
}

function gridOf({ cols, rows, cellPx, gridType }: MapScene): CellGrid {
  return cellGridOf(cols, rows, cellPx, gridType);
}

/** How far a board reaches across and down, in cells. */
function reachOf({ cols, rows, gridType }: MapScene): { readonly across: number; readonly down: number } {
  const { widthPx, heightPx } = boardExtentPx({ width: cols, height: rows }, { type: gridType, sizePx: 1 });
  return { across: widthPx, down: heightPx };
}

function canvasOf(width: number, height: number): CanvasRenderingContext2D | null {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas.getContext('2d');
}

/**
 * Draws a small picture, a point of it to each of so many points to a cell, smoothed over the whole of the map, so many
 * points of it lying before the edges of that.
 */
function drawSmooth(ctx: CanvasRenderingContext2D, points: HTMLCanvasElement, pxPerPoint: number, past: number): void {
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const off = -pxPerPoint * (past + 0.5);
  ctx.drawImage(points, off, off, points.width * pxPerPoint, points.height * pxPerPoint);
}

/** Draws what a layer paints the ground with: the picture of each kind, as far and as fully as it is painted. */
function drawPaint(ctx: CanvasRenderingContext2D, layer: ReliefLayer, scene: MapScene, pictureAt: PictureAt): void {
  const painted = new Map(
    reliefChunksOf(layer).flatMap(({ cx, cy, paint }) => (paint ? [[`${cx},${cy}`, paint] as const] : []))
  );
  if (painted.size < 1) return;
  const kinds = GROUND_PAINT_LAYERS.length;
  const { across, down } = reachOf(scene);
  const [last, foot] = [across, down].map((cells) => Math.floor(cells * GROUND_SAMPLES_PER_CELL));
  const [columns, rows] = [last + 1 + 2 * PAST_EDGE, foot + 1 + 2 * PAST_EDGE];
  /** How much of a kind is painted at a point of the picture, as at the edge of the board past that. */
  const shareAt = (column: number, row: number, kind: number) => {
    const i = Math.min(last, Math.max(0, column - PAST_EDGE));
    const j = Math.min(foot, Math.max(0, row - PAST_EDGE));
    const chunk = painted.get(`${Math.floor(i / GROUND_CHUNK_SAMPLES)},${Math.floor(j / GROUND_CHUNK_SAMPLES)}`);
    const sample = (j % GROUND_CHUNK_SAMPLES) * GROUND_CHUNK_SAMPLES + (i % GROUND_CHUNK_SAMPLES);
    return chunk?.[sample * kinds + kind] ?? 0;
  };
  const origin = cellOriginOffset(scene.gridType, scene.cellPx);
  const [width, height] = [sceneWidthPx(scene), sceneHeightPx(scene)];
  const all = canvasOf(width, height);
  const one = canvasOf(width, height);
  if (!all || !one) return;
  one.translate(origin.x, origin.y);
  const tile = scene.cellPx * GROUND_PAINT_TILE_CELLS;
  for (let kind = 0; kind < kinds; kind++) {
    const picture = pictureAt(GROUND_PAINT_PICTURES[kind]);
    const mask = canvasOf(columns, rows);
    if (!picture || !mask) continue;
    const shares = mask.createImageData(columns, rows);
    let isPainted = false;
    for (let at = 0; at < columns * rows; at++) {
      const share = shareAt(at % columns, Math.floor(at / columns), kind);
      if (share === 0) continue;
      isPainted = true;
      shares.data[at * 4 + 3] = Math.round((share / GROUND_PAINT_FULL) * 255);
    }
    if (!isPainted) continue;
    mask.putImageData(shares, 0, 0);
    one.globalCompositeOperation = 'source-over';
    one.clearRect(-origin.x, -origin.y, width, height);
    drawSmooth(one, mask.canvas, scene.cellPx / GROUND_SAMPLES_PER_CELL, PAST_EDGE);
    one.globalCompositeOperation = 'source-in';
    one.fillStyle = tiled(one, picture, tile) ?? 'transparent';
    one.fillRect(-origin.x, -origin.y, width, height);
    // The shares of all the kinds come to one together at most, so what each covers adds up.
    all.globalCompositeOperation = 'lighter';
    all.drawImage(one.canvas, 0, 0);
  }
  ctx.save();
  ctx.globalAlpha = layer.opacity;
  ctx.drawImage(all.canvas, -origin.x, -origin.y);
  ctx.restore();
}

/** A picture laid side by side, each so wide. */
function tiled(ctx: CanvasRenderingContext2D, picture: CanvasImageSource, wide: number): CanvasPattern | null {
  const { width } = picture as { width: number };
  const pattern = ctx.createPattern(picture, 'repeat');
  pattern?.setTransform(new DOMMatrix().scale(wide / Math.max(1, width)));
  return pattern;
}

/** How light ground is where it leans, for light from over the upper left: more than nought for lit, less for shaded. */
export function litAt(ground: GroundSurface, x: number, y: number): number {
  const across = ground.heightAt(x + LEANS_OVER, y) - ground.heightAt(x - LEANS_OVER, y);
  const down = ground.heightAt(x, y + LEANS_OVER) - ground.heightAt(x, y - LEANS_OVER);
  const lit = (across + down) * LEAN_SHOWS * (0.5 / LEANS_OVER);
  return Math.max(-MOST_SHADED, Math.min(MOST_LIT, lit));
}

/** Draws light where the ground leans to the upper left and shade where it leans away. */
function drawLeaning(ctx: CanvasRenderingContext2D, scene: MapScene): void {
  const ground = sceneGroundOf(scene);
  if (ground.isFlat) return;
  const perCell = 1 / LEANS_OVER;
  const { across, down } = reachOf(scene);
  const past = PAST_EDGE * 2;
  const [columns, rows] = [across, down].map((cells) => Math.ceil(cells * perCell) + 1 + 2 * past);
  const points = canvasOf(columns, rows);
  if (!points) return;
  const shades = points.createImageData(columns, rows);
  // Past its edges the board drops to nothing, which is no slope of its ground.
  const within = (at: number, far: number) => Math.min(far - LEANS_OVER, Math.max(LEANS_OVER, (at - past) / perCell));
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const lit = litAt(ground, within(column, across), within(row, down));
      const [r, g, b] = lit > 0 ? [255, 246, 220] : [6, 6, 14];
      shades.data.set([r, g, b, Math.round(Math.abs(lit) * 255)], (row * columns + column) * 4);
    }
  }
  points.putImageData(shades, 0, 0);
  drawSmooth(ctx, points.canvas, scene.cellPx / perCell, past);
}

/** The water of one look on a map, whichever ways it runs. */
interface WaterBody {
  readonly spec: FunctionLayer['spec']['ambience'];
  readonly cells: Set<number>;
}

function waterBodiesOf(scene: MapScene, grid: CellGrid): WaterBody[] {
  const bodies = new Map<string, WaterBody>();
  for (const layer of scene.layers) {
    if (!layer.visible || !isWater(layer)) continue;
    const { ambience: spec } = layer.spec;
    const key = [spec.color, spec.turbidity, spec.ice].join();
    const body = bodies.get(key) ?? { spec, cells: new Set<number>() };
    bodies.set(key, body);
    for (const cell of Object.keys(layer.cells)) {
      const { col, row } = parseCellKey(cell);
      const index = cellIndexOf(grid, col, row);
      if (index >= 0) body.cells.add(index);
    }
  }
  return [...bodies.values()].filter(({ cells }) => cells.size > 0);
}

/**
 * Draws the water laid on a map: its colour, the more of its bed hidden the murkier it is, its ripples, ice over it,
 * and the shade of its banks.
 */
function drawWater(ctx: CanvasRenderingContext2D, scene: MapScene, pictureAt: PictureAt): void {
  const grid = gridOf(scene);
  const bodies = waterBodiesOf(scene, grid);
  if (bodies.length < 1) return;
  const ripples = pictureAt(RIPPLES);
  for (const { spec, cells } of bodies) {
    ctx.save();
    cellsPath(ctx, grid, cells);
    const lay = (fill: string | CanvasPattern, alpha: number) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = fill;
      ctx.fill();
    };
    const pattern = ripples && tiled(ctx, ripples, scene.cellPx * GROUND_PAINT_TILE_CELLS);
    const ripple = RIPPLES_SHOW * (1 - spec.turbidity);
    lay(ambienceColorOf('water', spec.color), CLEAR_COVER + MURKY_COVER * spec.turbidity);
    if (pattern) lay(pattern, ripple);
    if (spec.ice > 0) lay(ICE, 0.85 * spec.ice);
    ctx.restore();
  }
  // Its banks are where it ends, and not where water of one look meets that of another.
  const all = new Set(bodies.flatMap(({ cells }) => [...cells]));
  ctx.save();
  cellsPath(ctx, grid, all);
  ctx.clip();
  ctx.shadowColor = BANK;
  ctx.shadowBlur = scene.cellPx * 0.3;
  outlineCells(ctx, grid, all, BANK, scene.cellPx * 0.12);
  ctx.restore();
}
