import { clamp01 } from '@axe/core/util/clamp';
import { catmullRomSegments } from '@axe/domain/map-editor/curve-geometry';
import { floorsToWalls } from '@axe/domain/map-editor/floors-to-walls';
import { functionInkOf } from '@axe/domain/map-editor/function-layer';
import { cellCenter, cellOriginOffset, pointToCell } from '@axe/domain/map-editor/grid-cells';
import { objectPlacementsOf } from '@axe/domain/map-editor/object-placements';
import { reliefChunksOf } from '@axe/domain/map-editor/relief';
import {
  CellLayer,
  FillStyle,
  FreehandStroke,
  FunctionLayer,
  ImageItem,
  MapScene,
  parseCellKey,
  ReliefLayer,
  sceneHeightPx,
  sceneWidthPx,
  ShapeItem,
  ShapeShadow,
  type SoftStroke,
  type SplitFloor,
  StampItem,
  StrokeDash,
  StrokeStyle,
  TextItem,
  type TextureFill,
} from '@axe/domain/map-editor/scene';
import { outlinesOfCorners } from '@axe/domain/map-editor/wall-sides';
import { type CellGrid, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import {
  GROUND_CHUNK_SAMPLES,
  GROUND_PAINT_FULL,
  GROUND_SAMPLES_PER_CELL,
} from '@axe/domain/tabletop/ground/ground-chunk-data';
import { groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import {
  hexCircumradius,
  hexStartAngle,
  isFlatTopGrid,
  isHexGrid,
  traceHexPath,
} from '@axe/domain/tabletop/hex-geometry';
import { drawSteps } from '@axe/infrastructure/map-editor/render-steps';
import { drawSoftLayer, type MapBox } from '@axe/infrastructure/map-editor/soft-layer';
import { fillHexPath, strokeHexPath } from '@axe/infrastructure/tabletop/hex-canvas';
export interface RenderHelpers {
  texturePattern(fill: Omit<TextureFill, 'type'>, cellPx: number): CanvasPattern | string | null;
  stampImage(item: StampItem): CanvasImageSource | null;
  rasterImage?(item: ImageItem): CanvasImageSource | null;
  /** A bundled model seen from straight above, as wide and deep as it stands, or null where there is none to hand. */
  modelTop?(model: string): CanvasImageSource | null;
}

export interface RenderOptions {
  drawGrid?: boolean;
  hideTextId?: string;
  /**
   * Whether the cells painted for what they do are drawn.
   *
   * Off unless asked, so a map exported without a thought about it comes out as the picture
   * alone rather than with the workings hatched across it.
   */
  drawFunctionLayers?: boolean;
  /**
   * Whether what cells are laid with is drawn, as it is unless told not to be: a floor drawn already has only its
   * height over the ground told over it.
   */
  drawFloors?: boolean;
  /** The part of the map to draw afresh, whatever is drawn elsewhere being left as it is; all of it where none is told. */
  within?: MapBox;
  /** Whether it is drawn over what is on the canvas already, rather than in place of it. */
  over?: boolean;
}

function resolveFill(fill: FillStyle, helpers: RenderHelpers, cellPx: number): string | CanvasPattern | null {
  if (fill.type === 'solid') return fill.color;
  const { type: _type, ...picture } = fill;
  return helpers.texturePattern(picture, cellPx);
}

function dashPattern(dash: StrokeDash, width: number): number[] {
  const w = width > 0 ? width : 1;
  switch (dash) {
    case 'dashed':
      return [w * 3, w * 2];
    case 'dotted':
      return [w, w * 2];
    case 'dashdot':
      return [w * 4, w * 2, w, w * 2];
    case 'longdash':
      return [w * 6, w * 3];
    default:
      return [];
  }
}

function applyStroke(ctx: CanvasRenderingContext2D, stroke: StrokeStyle): void {
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  const dash = stroke.dash;
  if (typeof ctx.setLineDash === 'function') {
    ctx.setLineDash(dash ? dashPattern(dash, stroke.width) : []);
  }
  ctx.lineCap = stroke.dash === 'dotted' ? 'round' : 'butt';
}

function resetLineDash(ctx: CanvasRenderingContext2D): void {
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
}

function applyShadow(ctx: CanvasRenderingContext2D, shadow: ShapeShadow): void {
  ctx.shadowColor = shadow.color;
  ctx.shadowBlur = shadow.blur;
  ctx.shadowOffsetX = shadow.offsetX;
  ctx.shadowOffsetY = shadow.offsetY;
}

function clearShadow(ctx: CanvasRenderingContext2D): void {
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
}

function bboxCenter(item: ShapeItem): { cx: number; cy: number } {
  const p = item.points;
  if (item.shape === 'rect' || item.shape === 'ellipse') {
    return { cx: (p[0] ?? 0) + (p[2] ?? 0) / 2, cy: (p[1] ?? 0) + (p[3] ?? 0) / 2 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < p.length; i += 2) {
    const x = p[i];
    const y = p[i + 1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX)) return { cx: 0, cy: 0 };
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

function pathShape(ctx: CanvasRenderingContext2D, item: ShapeItem): void {
  const p = item.points;
  if (item.shape === 'rect') {
    ctx.beginPath();
    ctx.rect(p[0] ?? 0, p[1] ?? 0, p[2] ?? 0, p[3] ?? 0);
    return;
  }
  if (item.shape === 'ellipse') {
    const w = p[2] ?? 0;
    const h = p[3] ?? 0;
    ctx.beginPath();
    ctx.ellipse((p[0] ?? 0) + w / 2, (p[1] ?? 0) + h / 2, Math.abs(w / 2), Math.abs(h / 2), 0, 0, Math.PI * 2);
    return;
  }
  if (item.shape === 'curve' || item.shape === 'closedCurve') {
    ctx.beginPath();
    if (p.length >= 2) {
      ctx.moveTo(p[0], p[1]);
      for (const seg of catmullRomSegments(p, item.shape === 'closedCurve')) {
        ctx.bezierCurveTo(seg.c1x, seg.c1y, seg.c2x, seg.c2y, seg.x, seg.y);
      }
      if (item.shape === 'closedCurve') ctx.closePath();
    }
    return;
  }
  ctx.beginPath();
  if (p.length >= 2) {
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i + 1 < p.length; i += 2) {
      ctx.lineTo(p[i], p[i + 1]);
    }
    if (item.shape === 'polygon') ctx.closePath();
  }
}

function drawShapeItem(ctx: CanvasRenderingContext2D, item: ShapeItem, helpers: RenderHelpers, cellPx: number): void {
  const { cx, cy } = bboxCenter(item);
  ctx.save();
  if (item.rotation) {
    ctx.translate(cx, cy);
    ctx.rotate((item.rotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }
  if (item.shadow) applyShadow(ctx, item.shadow);
  pathShape(ctx, item);
  const fillable = item.shape !== 'line' && item.shape !== 'polyline' && item.shape !== 'curve';
  if (item.fill && fillable) {
    const fill = resolveFill(item.fill, helpers, cellPx);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
  }
  if (item.stroke) {
    applyStroke(ctx, item.stroke);
    if (item.stroke.fill) {
      const strokeFill = resolveFill(item.stroke.fill, helpers, cellPx);
      ctx.strokeStyle = strokeFill ?? item.stroke.color;
    }
    ctx.lineJoin = 'round';
    if (!item.stroke.dash) ctx.lineCap = 'round';
    ctx.stroke();
    resetLineDash(ctx);
  }
  if (item.shadow) clearShadow(ctx);
  ctx.restore();
}

function drawStamp(ctx: CanvasRenderingContext2D, item: StampItem, helpers: RenderHelpers): void {
  const image = helpers.stampImage(item);
  if (!image) return;
  ctx.save();
  ctx.translate(item.x, item.y);
  if (item.rotation) ctx.rotate((item.rotation * Math.PI) / 180);
  ctx.scale(item.flipX ? -1 : 1, item.flipY ? -1 : 1);
  const { w, h } = fitStampBox(image, item.size);
  ctx.drawImage(image, -w / 2, -h / 2, w, h);
  ctx.restore();
}

function fitStampBox(image: CanvasImageSource, size: number): { w: number; h: number } {
  const iw =
    (image as { naturalWidth?: number; width?: number }).naturalWidth || (image as { width?: number }).width || 0;
  const ih =
    (image as { naturalHeight?: number; height?: number }).naturalHeight || (image as { height?: number }).height || 0;
  if (!iw || !ih) return { w: size, h: size };
  const scale = Math.min(size / iw, size / ih);
  return { w: iw * scale, h: ih * scale };
}

/** How a scene's cells are drawn: as hexes of a circumradius from a first corner, or as squares. */
interface CellGeometry {
  readonly hex: boolean;
  readonly s: number;
  readonly startAngle: number;
}

function cellGeometryOf(scene: MapScene): CellGeometry {
  const hex = isHexGrid(scene.gridType);
  return {
    hex,
    s: hex ? hexCircumradius(scene.cellPx) : 0,
    startAngle: hex ? hexStartAngle(isFlatTopGrid(scene.gridType)) : 0,
  };
}

/** Adds one cell's outline to the path being traced. */
function traceCell(
  ctx: CanvasRenderingContext2D,
  scene: MapScene,
  col: number,
  row: number,
  geometry: CellGeometry
): void {
  if (geometry.hex) {
    const { x, y } = cellCenter(scene.gridType, col, row, scene.cellPx);
    traceHexPath(ctx, x, y, geometry.s, geometry.startAngle);
  } else {
    ctx.rect(col * scene.cellPx, row * scene.cellPx, scene.cellPx, scene.cellPx);
  }
}

/** Fills one cell with the context's current fill. */
function fillCell(
  ctx: CanvasRenderingContext2D,
  scene: MapScene,
  col: number,
  row: number,
  geometry: CellGeometry
): void {
  if (geometry.hex) {
    const { x, y } = cellCenter(scene.gridType, col, row, scene.cellPx);
    fillHexPath(ctx, x, y, geometry.s, geometry.startAngle);
  } else {
    ctx.fillRect(col * scene.cellPx, row * scene.cellPx, scene.cellPx, scene.cellPx);
  }
}

function clipCellPath(
  ctx: CanvasRenderingContext2D,
  scene: MapScene,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): void {
  const geometry = cellGeometryOf(scene);
  const a = pointToCell(scene.gridType, minX, minY, scene.cellPx);
  const b = pointToCell(scene.gridType, maxX, maxY, scene.cellPx);
  const c0 = Math.min(a.col, b.col) - 1;
  const c1 = Math.max(a.col, b.col) + 1;
  const r0 = Math.min(a.row, b.row) - 1;
  const r1 = Math.max(a.row, b.row) + 1;
  ctx.beginPath();
  for (let col = c0; col <= c1; col += 1) {
    for (let row = r0; row <= r1; row += 1) {
      const { x, y } = cellCenter(scene.gridType, col, row, scene.cellPx);
      if (x < minX || x > maxX || y < minY || y > maxY) continue;
      traceCell(ctx, scene, col, row, geometry);
    }
  }
  ctx.clip();
}

function drawImageItem(
  ctx: CanvasRenderingContext2D,
  item: ImageItem,
  helpers: RenderHelpers,
  layerAlpha: number,
  scene: MapScene
): void {
  const image = helpers.rasterImage?.(item);
  if (!image) return;
  ctx.save();
  ctx.globalAlpha = layerAlpha * (Number.isFinite(item.opacity) ? clamp01(item.opacity) : 1);
  if (item.clipToCells) {
    const minX = item.x - item.w / 2;
    const minY = item.y - item.h / 2;
    clipCellPath(ctx, scene, minX, minY, minX + item.w, minY + item.h);
    ctx.drawImage(image, minX, minY, item.w, item.h);
    ctx.restore();
    return;
  }
  ctx.translate(item.x, item.y);
  if (item.rotation) ctx.rotate((item.rotation * Math.PI) / 180);
  if (item.flipX || item.flipY) ctx.scale(item.flipX ? -1 : 1, item.flipY ? -1 : 1);
  const cut = item.crop;
  if (cut && cut.w > 0 && cut.h > 0) {
    ctx.drawImage(image, cut.x, cut.y, cut.w, cut.h, -item.w / 2, -item.h / 2, item.w, item.h);
  } else {
    ctx.drawImage(image, -item.w / 2, -item.h / 2, item.w, item.h);
  }
  ctx.restore();
}

function drawFreehandStroke(ctx: CanvasRenderingContext2D, stroke: FreehandStroke): void {
  const p = stroke.points;
  if (p.length < 2) return;
  ctx.save();
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(p[0], p[1]);
  if (p.length === 4) {
    ctx.lineTo(p[2], p[3]);
  } else {
    for (let i = 2; i + 3 < p.length; i += 2) {
      const midX = (p[i] + p[i + 2]) / 2;
      const midY = (p[i + 1] + p[i + 3]) / 2;
      ctx.quadraticCurveTo(p[i], p[i + 1], midX, midY);
    }
    ctx.lineTo(p[p.length - 2], p[p.length - 1]);
  }
  ctx.stroke();
  ctx.restore();
}

function drawText(ctx: CanvasRenderingContext2D, item: TextItem): void {
  ctx.save();
  const parts: string[] = [];
  if (item.italic) parts.push('italic');
  if (item.bold) parts.push('bold');
  parts.push(`${item.fontSize}px`, 'sans-serif');
  ctx.font = parts.join(' ');
  const lines = item.text.split('\n');
  const lineHeight = item.fontSize * 1.2;

  if (item.background) {
    // A card behind the words, cornered and shadowed, which is what reads as a note.
    const pad = item.fontSize * 0.5;
    const widest = lines.reduce((most, line) => Math.max(most, ctx.measureText(line).width), 0);
    ctx.fillStyle = item.background;
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = pad * 0.8;
    ctx.shadowOffsetY = pad * 0.25;
    // Where the words start depends on which way they are set, so the card follows them: laid
    // out from the left it would sit off to one side of centred or right-hand words.
    const left = item.align === 'center' ? item.x - widest / 2 : item.align === 'right' ? item.x - widest : item.x;
    ctx.fillRect(left - pad, item.y - pad, widest + pad * 2, lines.length * lineHeight + pad * 2);
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  }

  ctx.textAlign = item.align;
  ctx.textBaseline = 'top';
  if (item.shadow) applyShadow(ctx, item.shadow);

  const outline = item.outline && item.outline.width > 0 ? item.outline : null;
  if (outline) {
    // Struck round the letters before they are filled, so the line sits behind the colour and
    // the letters keep their own shape rather than being thinned by it.
    ctx.strokeStyle = outline.color;
    ctx.lineWidth = outline.width * 2;
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    for (let i = 0; i < lines.length; i += 1) {
      ctx.strokeText(lines[i], item.x, item.y + i * lineHeight);
    }
  }

  ctx.fillStyle = item.color;
  for (let i = 0; i < lines.length; i += 1) {
    ctx.fillText(lines[i], item.x, item.y + i * lineHeight);
  }
  if (item.shadow) clearShadow(ctx);

  if (item.underline || item.strike) {
    ctx.strokeStyle = item.color;
    ctx.lineWidth = Math.max(1, item.fontSize / 14);
    for (let i = 0; i < lines.length; i += 1) {
      const width = ctx.measureText(lines[i]).width;
      const left = item.align === 'center' ? item.x - width / 2 : item.align === 'right' ? item.x - width : item.x;
      const top = item.y + i * lineHeight;
      if (item.underline) ruleUnder(ctx, left, top + item.fontSize * 1.02, width);
      if (item.strike) ruleUnder(ctx, left, top + item.fontSize * 0.58, width);
    }
  }
  ctx.restore();
}

function ruleUnder(ctx: CanvasRenderingContext2D, left: number, at: number, width: number): void {
  ctx.beginPath();
  ctx.moveTo(left, at);
  ctx.lineTo(left + width, at);
  ctx.stroke();
}

function drawHexGridLines(ctx: CanvasRenderingContext2D, scene: MapScene): void {
  ctx.save();
  ctx.strokeStyle = scene.gridColor;
  ctx.lineWidth = 1;
  const s = hexCircumradius(scene.cellPx);
  const startAngle = hexStartAngle(isFlatTopGrid(scene.gridType));
  for (let col = 0; col < scene.cols; col += 1) {
    for (let row = 0; row < scene.rows; row += 1) {
      const { x, y } = cellCenter(scene.gridType, col, row, scene.cellPx);
      strokeHexPath(ctx, x, y, s, startAngle);
    }
  }
  ctx.restore();
}

function drawGridLines(ctx: CanvasRenderingContext2D, scene: MapScene, width: number, height: number): void {
  if (isHexGrid(scene.gridType)) {
    drawHexGridLines(ctx, scene);
    return;
  }
  if (scene.gridType === GridType.NONE) return;
  ctx.save();
  ctx.strokeStyle = scene.gridColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let c = 0; c <= scene.cols; c += 1) {
    const x = c * scene.cellPx + 0.5;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let r = 0; r <= scene.rows; r += 1) {
    const y = r * scene.cellPx + 0.5;
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
  ctx.restore();
}

/** How high ground has to stand for its tint to be at its deepest, in cells. */
const RELIEF_FULL_CELLS = 4;
/** The colour each kind of ground is painted in on the editor's map, in the order of `GROUND_PAINT_LAYERS`. */
const RELIEF_PAINT_COLOURS: readonly (readonly [number, number, number])[] = [
  [92, 138, 59],
  [122, 89, 59],
  [128, 128, 128],
  [217, 194, 140],
];
/** How much of the map the fullest paint covers, so what lies under it still shows. */
const RELIEF_PAINT_COVER = 0.7;
const RELIEF_CONTOUR = 'rgba(60, 36, 16, 0.75)';

/**
 * Draws the paint of a chunk of relief: a square round every painted sample in the colours of the
 * kinds of ground it is painted with, mixed in their shares.
 */
function drawReliefPaint(
  ctx: CanvasRenderingContext2D,
  paint: Uint8Array,
  left: number,
  top: number,
  step: number
): void {
  const kinds = RELIEF_PAINT_COLOURS.length;
  for (let j = 0; j < GROUND_CHUNK_SAMPLES; j++) {
    for (let i = 0; i < GROUND_CHUNK_SAMPLES; i++) {
      const at = (j * GROUND_CHUNK_SAMPLES + i) * kinds;
      let total = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let kind = 0; kind < kinds; kind++) {
        const share = paint[at + kind];
        if (share === 0) continue;
        const [kr, kg, kb] = RELIEF_PAINT_COLOURS[kind];
        total += share;
        r += kr * share;
        g += kg * share;
        b += kb * share;
      }
      if (total <= 0) continue;
      const cover = (Math.min(total, GROUND_PAINT_FULL) / GROUND_PAINT_FULL) * RELIEF_PAINT_COVER;
      ctx.fillStyle = `rgba(${Math.round(r / total)}, ${Math.round(g / total)}, ${Math.round(b / total)}, ${cover})`;
      ctx.fillRect((left + i - 0.5) * step, (top + j - 0.5) * step, step, step);
    }
  }
}

/**
 * Draws cells of a layer, those of one fill together, and clears the ones holding none; false where a texture has not
 * come yet. All of one fill are filled in one go, as beginning on a texture is what takes long.
 */
function drawCells(
  ctx: CanvasRenderingContext2D,
  keys: readonly string[],
  { cells, split = {} }: CellLayer,
  scene: MapScene,
  helpers: RenderHelpers,
  within?: MapBox
): boolean {
  const isIn = cellsWithin(scene, within);
  const byFill = new Map<
    string,
    { readonly fill: FillStyle | undefined; readonly at: number[][]; readonly sides: SplitAt[] }
  >();
  const heldOf = (fill: FillStyle | undefined) => {
    const told = fill ? fillTold(fill) : '';
    const held = byFill.get(told) ?? { fill, at: [], sides: [] };
    byFill.set(told, held);
    return held;
  };
  for (const key of keys) {
    const fill = cells[key];
    const { col, row } = parseCellKey(key);
    if (!isIn(col, row)) continue;
    if (split[key]) {
      for (const { corners, fill: under, meet } of split[key]) {
        if (under) heldOf(under).sides.push({ col, row, corners, meet });
      }
      continue;
    }
    (heldOf(fill).at[row] ??= []).push(col);
  }
  const geometry = cellGeometryOf(scene);
  let isWhole = true;
  const grid = cellGridOf(scene.cols, scene.rows, scene.cellPx, scene.gridType);
  for (const { fill, at, sides } of byFill.values()) {
    const resolved = fill ? resolveFill(fill, helpers, scene.cellPx) : '#000';
    isWhole &&= resolved !== null;
    if (!resolved) continue;
    ctx.globalCompositeOperation = fill ? 'source-over' : 'destination-out';
    ctx.fillStyle = resolved;
    ctx.beginPath();
    at.forEach((cols, row) => traceRow(ctx, scene, cols, row, geometry));
    for (const side of sides) traceSide(ctx, scene, side, grid);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  return isWhole;
}

/** One side of a cell of wall, by the corners of the cell it is of. */
interface SplitAt {
  readonly col: number;
  readonly row: number;
  readonly corners: readonly number[];
  readonly meet?: SplitFloor['meet'];
}

/** Adds the outline of one side of a cell of wall to the path being traced. */
function traceSide(
  ctx: CanvasRenderingContext2D,
  scene: MapScene,
  { col, row, corners, meet }: SplitAt,
  grid: CellGrid
): void {
  const cell = cellIndexOf(grid, col, row);
  if (cell < 0) return;
  // The picture of a map of hexes begins half a cell off the corner of the table.
  const { x: dx, y: dy } = cellOriginOffset(scene.gridType, scene.cellPx);
  for (const outline of outlinesOfCorners(cell, corners, grid, meet)) {
    outline.forEach(({ x, y }, at) => {
      const [px, py] = [x * scene.cellPx + dx, y * scene.cellPx + dy];
      if (at === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
  }
}

/** Tells whether any of a cell lies in a part of the map. */
function cellsWithin(scene: MapScene, within: MapBox | undefined): (col: number, row: number) => boolean {
  if (!within) return () => true;
  const { gridType, cellPx } = scene;
  const [right, bottom] = [within.x + within.width, within.y + within.height];
  return (col, row) => {
    const { x, y } = cellCenter(gridType, col, row, cellPx);
    // No corner of a cell of either kind lies further from its middle than this.
    return x + cellPx > within.x && x - cellPx < right && y + cellPx > within.y && y - cellPx < bottom;
  };
}

/** The cells anything of a layer is laid in, those with walls on them that hold a floor on one side alone among them. */
function keysOf({ cells, split }: CellLayer): string[] {
  return split ? [...new Set([...Object.keys(cells), ...Object.keys(split)])] : Object.keys(cells);
}

function fillTold(fill: FillStyle): string {
  if (fill.type === 'solid') return fill.color;
  const { textureId, scale, rotation, from } = fill;
  return `${textureId}|${scale}|${rotation}${from ? `|${from.x},${from.y}` : ''}`;
}

/** Adds the outlines of cells of a row to the path being traced, those side by side as one. */
function traceRow(
  ctx: CanvasRenderingContext2D,
  scene: MapScene,
  cols: number[],
  row: number,
  geometry: CellGeometry
): void {
  if (geometry.hex) {
    for (const col of cols) traceCell(ctx, scene, col, row, geometry);
    return;
  }
  const { cellPx } = scene;
  const sorted = cols.sort((a, b) => a - b);
  let from = 0;
  for (let at = 1; at <= sorted.length; at++) {
    if (at < sorted.length && sorted[at] === sorted[at - 1] + 1) continue;
    ctx.rect(sorted[from] * cellPx, row * cellPx, (at - from) * cellPx, cellPx);
    from = at;
  }
}

/** Draws a layer of cells some of which is painted free of them, each cell and each stroke over what was painted before it. */
function drawStrokedCells(
  ctx: CanvasRenderingContext2D,
  layer: CellLayer,
  scene: MapScene,
  helpers: RenderHelpers,
  within?: MapBox
): void {
  const after = layer.after ?? {};
  const byOrder = new Map<number, string[]>([[0, keysOf(layer).filter((key) => !after[key])]]);
  for (const [key, order] of Object.entries(after)) {
    const held = byOrder.get(order);
    if (held) held.push(key);
    else byOrder.set(order, [key]);
  }
  const source = {
    ...{ id: layer.id, keptIn: layer.cells, strokes: layer.strokes ?? [] },
    ...{ cols: scene.cols, rows: scene.rows, cellPx: scene.cellPx },
    widthPx: sceneWidthPx(scene),
    heightPx: sceneHeightPx(scene),
    cells: (on: CanvasRenderingContext2D, order: number) =>
      drawCells(on, byOrder.get(order) ?? [], layer, scene, helpers),
    fillOf: ({ fill }: SoftStroke) => fill && resolveFill(fill, helpers, scene.cellPx),
  };
  drawSoftLayer(ctx, source, within);
}

/** Draws what is told from the corner of the table, which on hexes is not the corner of the picture of the map. */
function drawOnTable(ctx: CanvasRenderingContext2D, scene: MapScene, draw: () => void): void {
  const { x, y } = cellOriginOffset(scene.gridType, scene.cellPx);
  ctx.save();
  ctx.translate(x, y);
  draw();
  ctx.restore();
}

/**
 * Draws a relief layer as the ground it shapes, seen from above over the paint it lays: every square of its samples
 * lighter the higher it stands and darker the deeper, and lit from the upper left as it leans, with a line wherever the
 * ground crosses half a cell of height. Ground that is levelled is drawn apart, over all of it, by `drawSteps`.
 */
function drawReliefLayer(ctx: CanvasRenderingContext2D, layer: ReliefLayer, cellPx: number): void {
  const step = cellPx / GROUND_SAMPLES_PER_CELL;
  const chunks = reliefChunksOf(layer);
  const ground = groundSurfaceOf(chunks);
  for (const chunk of chunks) {
    const left = chunk.cx * GROUND_CHUNK_SAMPLES;
    const top = chunk.cy * GROUND_CHUNK_SAMPLES;
    if (chunk.paint) drawReliefPaint(ctx, chunk.paint, left, top, step);
    if (chunk.heights.every((height) => height === 0)) continue;
    const contours: [number, number, number, number][] = [];
    for (let j = top; j < top + GROUND_CHUNK_SAMPLES; j++) {
      for (let i = left; i < left + GROUND_CHUNK_SAMPLES; i++) {
        const isLevelled = [0.5, 1.5].every((a) =>
          [0.5, 1.5].every((b) => ground.treads?.heightAt(Math.floor(i * 2 + a), Math.floor(j * 2 + b)) != null)
        );
        if (isLevelled) continue;
        const [a, b, c, d] = [
          ground.sampleAt(i, j),
          ground.sampleAt(i + 1, j),
          ground.sampleAt(i, j + 1),
          ground.sampleAt(i + 1, j + 1),
        ];
        if (a === 0 && b === 0 && c === 0 && d === 0) continue;
        const height = (a + b + c + d) / 4;
        const share = Math.min(1, Math.abs(height) / RELIEF_FULL_CELLS);
        ctx.fillStyle =
          height > 0 ? `rgba(255, 250, 232, ${0.04 + 0.22 * share})` : `rgba(10, 10, 20, ${0.08 + 0.36 * share})`;
        ctx.fillRect(i * step, j * step, step, step);
        const lit = (b + d - a - c + (c + d - a - b)) * GROUND_SAMPLES_PER_CELL * 0.18;
        if (Math.abs(lit) > 0.02) {
          ctx.fillStyle =
            lit > 0 ? `rgba(255, 246, 220, ${Math.min(0.4, lit)})` : `rgba(6, 6, 14, ${Math.min(0.5, -lit)})`;
          ctx.fillRect(i * step, j * step, step, step);
        }
        const levelOf = (value: number) => Math.floor(value * 2 + 1e-6);
        const [low, high] = [Math.min(a, b, c, d), Math.max(a, b, c, d)];
        for (let level = levelOf(low) + 1; level <= levelOf(high); level++) {
          const cross = contourIn([a, b, d, c], level / 2 - 1e-6);
          if (cross) contours.push([i + cross[0], j + cross[1], i + cross[2], j + cross[3]]);
        }
      }
    }
    ctx.strokeStyle = RELIEF_CONTOUR;
    ctx.lineWidth = Math.max(1, cellPx / 36);
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of contours) {
      ctx.moveTo(x1 * step, y1 * step);
      ctx.lineTo(x2 * step, y2 * step);
    }
    ctx.stroke();
  }
}

/**
 * Where a height is crossed in a square of samples, given at its corners in turn from the upper left: from one side to
 * another, in squares.
 */
function contourIn(corners: readonly number[], height: number): readonly [number, number, number, number] | null {
  const at = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  const crossings: number[] = [];
  corners.forEach((from, k) => {
    const to = corners[(k + 1) % 4];
    if (from < height === to < height) return;
    const share = (height - from) / (to - from);
    const [[x1, y1], [x2, y2]] = [at[k], at[(k + 1) % 4]];
    crossings.push(x1 + (x2 - x1) * share, y1 + (y2 - y1) * share);
  });
  return crossings.length < 4 ? null : [crossings[0], crossings[1], crossings[2], crossings[3]];
}

/**
 * Draws the map onto the canvas: its background, then each visible layer in order at its own
 * opacity, then the grid.
 *
 * The cells painted for what they do are drawn only when asked for, and the grid follows the
 * scene's own setting unless the options say otherwise. A text being edited in place can be left
 * out.
 */
export function renderScene(
  ctx: CanvasRenderingContext2D,
  map: MapScene,
  helpers: RenderHelpers,
  options?: RenderOptions
): void {
  if (!ctx) return;
  const scene = floorsToWalls(map);
  const width = sceneWidthPx(scene);
  const height = sceneHeightPx(scene);
  const within = options?.within;

  ctx.save();
  if (within) {
    ctx.beginPath();
    ctx.rect(within.x, within.y, within.width, within.height);
    ctx.clip();
  }
  if (!options?.over) ctx.clearRect(0, 0, width, height);
  if (scene.background !== 'transparent') {
    ctx.fillStyle = scene.background;
    ctx.fillRect(0, 0, width, height);
  }

  for (const layer of scene.layers) {
    if (!layer.visible) continue;
    ctx.globalAlpha = layer.opacity;
    switch (layer.kind) {
      case 'cell': {
        if (options?.drawFloors === false) break;
        if (layer.strokes?.length) drawStrokedCells(ctx, layer, scene, helpers, within);
        else drawCells(ctx, keysOf(layer), layer, scene, helpers, within);
        break;
      }
      case 'shape':
        for (const item of layer.items) drawShapeItem(ctx, item, helpers, scene.cellPx);
        break;
      case 'stamp':
        for (const item of layer.items) drawStamp(ctx, item, helpers);
        break;
      case 'freehand':
        for (const stroke of layer.strokes) drawFreehandStroke(ctx, stroke);
        break;
      case 'text':
        for (const item of layer.items) {
          if (item.id === options?.hideTextId) continue;
          drawText(ctx, item);
        }
        break;
      case 'image':
        for (const item of layer.items) drawImageItem(ctx, item, helpers, layer.opacity, scene);
        break;
      case 'relief':
        if (options?.drawFunctionLayers) drawOnTable(ctx, scene, () => drawReliefLayer(ctx, layer, scene.cellPx));
        break;
      case 'function': {
        if (!options?.drawFunctionLayers) break;
        const geometry = cellGeometryOf(scene);
        ctx.fillStyle = functionInkOf(layer.role, layer.spec);
        for (const key of Object.keys(layer.cells)) {
          const { col, row } = parseCellKey(key);
          fillCell(ctx, scene, col, row, geometry);
        }
        if (layer.role === 'object') {
          drawOnTable(ctx, scene, () => drawObjectPlacements(ctx, layer, scene, helpers));
        }
        break;
      }
    }
  }

  ctx.globalAlpha = 1;

  // The steps of the ground are told over whatever floor is painted on them, in whichever layer that lies.
  if (options?.drawFunctionLayers) {
    for (const layer of scene.layers) {
      if ((layer.kind === 'relief' || layer.kind === 'cell') && layer.visible) {
        drawOnTable(ctx, scene, () => drawSteps(ctx, layer, scene));
      }
    }
  }

  if (options?.drawGrid ?? scene.gridVisible) {
    drawGridLines(ctx, scene, width, height);
  }
  ctx.restore();
}

/** What the boxes the 3D objects of a layer stand in are outlined in while the layer is worked on. */
const OBJECT_OUTLINE = 'rgba(20, 90, 75, 0.9)';

/**
 * Draws each 3D object a layer sets out where it comes to stand, as its box would stand on the table:
 * a bundled model as it is seen from straight above, and one held in the room, which has no such
 * picture, as the outline of its box with its name in the middle. The cells say where the brush
 * went, and these what comes to stand there.
 */
function drawObjectPlacements(
  ctx: CanvasRenderingContext2D,
  layer: FunctionLayer,
  scene: MapScene,
  helpers: RenderHelpers
): void {
  const grid = cellGridOf(scene.cols, scene.rows, scene.cellPx, scene.gridType);
  const spec = layer.spec.object;
  const top = helpers.modelTop?.(spec.model) ?? null;
  ctx.save();
  ctx.strokeStyle = OBJECT_OUTLINE;
  ctx.fillStyle = OBJECT_OUTLINE;
  ctx.lineWidth = Math.max(1, scene.cellPx / 40);
  ctx.font = `${Math.max(8, Math.round(scene.cellPx / 5))}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const placed of objectPlacementsOf(Object.keys(layer.cells), spec, grid)) {
    const width = placed.width * scene.cellPx;
    const depth = placed.depth * scene.cellPx;
    ctx.save();
    ctx.translate(placed.x + width / 2, placed.y + depth / 2);
    ctx.rotate((placed.rotate * Math.PI) / 180);
    if (top) {
      ctx.drawImage(top, -width / 2, -depth / 2, width, depth);
    } else {
      ctx.strokeRect(-width / 2, -depth / 2, width, depth);
      if (spec.name) ctx.fillText(spec.name, 0, 0, Math.max(width, scene.cellPx) * 0.9);
    }
    ctx.restore();
  }
  ctx.restore();
}
