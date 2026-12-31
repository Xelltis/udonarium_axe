import type { SoftStroke } from '@axe/domain/map-editor/scene';
import { SOFT_SAMPLES, softMaskOf } from '@axe/domain/map-editor/soft-paint';

/** How large the longer side of a layer painted free of the cells is drawn at most, in pixels. */
const LONGEST_PX = 4096;
/** How many samples of strokes already worked out are kept at most, to be drawn again without working them out. */
const MOST_KEPT = 6_000_000;

/** What a stroke covers, as a picture opaque where it does, and where on the map it lies, in cells. */
interface StrokeCover {
  readonly picture: HTMLCanvasElement | null;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const NOTHING: StrokeCover = { picture: null, x: 0, y: 0, width: 0, height: 0 };

const covers = new Map<string, StrokeCover>();
let keptSamples = 0;

/** What a stroke covers of a map; a stroke is never changed once painted, so it is worked out once. */
function coverOf(stroke: SoftStroke, cols: number, rows: number): StrokeCover {
  const { id, points, radius, rough } = stroke;
  const key = [id, points.length, points.at(-2), points.at(-1), radius, rough, cols, rows].join('|');
  const kept = covers.get(key);
  if (kept) {
    // Drawn just now, it is the last to be let go of.
    covers.delete(key);
    covers.set(key, kept);
    return kept;
  }
  const mask = softMaskOf(stroke, cols, rows);
  const cover = mask ? pictureOf(mask) : NOTHING;
  covers.set(key, cover);
  keptSamples += samplesOf(cover);
  for (const [old, held] of covers) {
    if (keptSamples <= MOST_KEPT || old === key) break;
    covers.delete(old);
    keptSamples -= samplesOf(held);
  }
  return cover;
}

/** What a stroke covers of a part of a map. */
function partOf(stroke: SoftStroke, cols: number, rows: number, within: MapBox, cellPx: number): StrokeCover {
  const [x, y, width, height] = [within.x, within.y, within.width, within.height].map((at) => at / cellPx);
  const mask = softMaskOf(stroke, cols, rows, { x, y, width, height });
  return mask ? pictureOf(mask) : NOTHING;
}

function samplesOf({ width, height }: StrokeCover): number {
  return width * height * SOFT_SAMPLES * SOFT_SAMPLES;
}

function pictureOf(mask: NonNullable<ReturnType<typeof softMaskOf>>): StrokeCover {
  const { left, top, width, height, cover } = mask;
  const picture = document.createElement('canvas');
  picture.width = width;
  picture.height = height;
  const ctx = picture.getContext('2d');
  if (!ctx) return NOTHING;
  const image = ctx.createImageData(width, height);
  for (let i = 0; i < cover.length; i++) image.data[i * 4 + 3] = cover[i];
  ctx.putImageData(image, 0, 0);
  const cells = (samples: number) => samples / SOFT_SAMPLES;
  return { picture, x: cells(left), y: cells(top), width: cells(width), height: cells(height) };
}

function blankCanvas(width: number, height: number): CanvasRenderingContext2D | null {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  const ctx = canvas.getContext('2d');
  if (ctx) ctx.imageSmoothingQuality = 'high';
  return ctx;
}

/** A part of a map, in map pixels. */
export interface MapBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Canvases a picture is put together on and then drawn elsewhere, kept from one time to the next: a new one is slow to begin on. */
const benches = new Map<string, CanvasRenderingContext2D>();

/** A bench of its own for a use, as large as asked at least, wiped clean and unscaled. */
function benchFor(use: 'layer' | 'stroke', width: number, height: number): CanvasRenderingContext2D | null {
  const kept = benches.get(use);
  const [across, down] = [Math.max(1, Math.ceil(width)), Math.max(1, Math.ceil(height))];
  if (!kept || kept.canvas.width < across || kept.canvas.height < down) {
    const made = blankCanvas(Math.max(across, kept?.canvas.width ?? 0), Math.max(down, kept?.canvas.height ?? 0));
    if (made) benches.set(use, made);
    return made;
  }
  kept.setTransform(1, 0, 0, 1, 0, 0);
  kept.globalCompositeOperation = 'source-over';
  kept.clearRect(0, 0, across, down);
  return kept;
}

/** What a layer painted free of the cells is drawn from. */
export interface SoftLayerSource {
  /** Which layer it is, for what was drawn of it to be taken up the next time. */
  readonly id: string;
  /** What its cells are kept in, another one once they are put back to what they were before. */
  readonly keptIn: object;
  readonly cols: number;
  readonly rows: number;
  readonly cellPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly strokes: readonly SoftStroke[];
  /** Draws the cells painted after so many of the strokes, and clears those cleared then; false where a texture has not come yet. */
  cells(ctx: CanvasRenderingContext2D, after: number): boolean;
  /** What a stroke is painted with, or null for a texture that has not come yet. */
  fillOf(stroke: SoftStroke): string | CanvasPattern | null;
}

/** A layer as it is with all but the last of its strokes, which goes on being painted: whole pictures of a map are few. */
interface SettledLayer {
  readonly ctx: CanvasRenderingContext2D;
  readonly keptIn: object;
  /** The strokes on it, by what each is known by. */
  readonly strokes: string[];
}

/** How many settled layers are kept, each as large as it was drawn. */
const MOST_SETTLED = 6;
const settled = new Map<string, SettledLayer>();

function knownBy({ id, points }: SoftStroke): string {
  return `${id}|${points.length}`;
}

/**
 * A layer with its first strokes on it and the cells painted before the next, added to from how it was the last time
 * where it was no further on. Whatever is painted later is painted over what is there, so a cell painted anew since
 * then only covers what it was.
 */
function settledLayer(source: SoftLayerSource, count: number, scale: number): CanvasRenderingContext2D | null {
  const key = `${source.id}|${source.cellPx}|${source.widthPx}x${source.heightPx}|${scale.toFixed(4)}`;
  const wanted = source.strokes.slice(0, count).map(knownBy);
  let held = settled.get(key);
  settled.delete(key);
  const isBefore =
    held?.keptIn === source.keptIn && held.strokes.length <= count && held.strokes.every((one, i) => one === wanted[i]);
  let isWhole = true;
  if (!held || !isBefore) {
    const ctx = blankCanvas(source.widthPx * scale, source.heightPx * scale);
    if (!ctx) return null;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    held = { ctx, keptIn: source.keptIn, strokes: [] };
    isWhole = source.cells(ctx, 0);
  }
  for (let at = held.strokes.length; at < count; at++) {
    isWhole = addStroke(held.ctx, source, at, scale) && isWhole;
    held.strokes.push(wanted[at]);
  }
  // One a texture is still missing from is drawn afresh the next time, once it has come.
  if (isWhole) settled.set(key, held);
  for (const old of settled.keys()) {
    if (settled.size <= MOST_SETTLED) break;
    settled.delete(old);
  }
  return held.ctx;
}

/** Adds a stroke to a layer, and the cells painted between it and the next; false where a texture has not come yet. */
function addStroke(
  ctx: CanvasRenderingContext2D,
  source: SoftLayerSource,
  at: number,
  scale: number,
  within?: MapBox
): boolean {
  const { cols, rows, cellPx, strokes } = source;
  const stroke = strokes[at];
  const fill = source.fillOf(stroke);
  // Of a stroke still being painted only what goes on is worked out, however long it has become.
  const cover = within ? partOf(stroke, cols, rows, within, cellPx) : coverOf(stroke, cols, rows);
  paintStroke(ctx, stroke, cover, fill, cellPx, scale, within);
  return source.cells(ctx, at + 1) && (stroke.fill === null || fill !== null);
}

/**
 * Draws a layer some of which is painted free of the cells: its cells and its strokes in the order they were painted,
 * put together apart from the rest of the map so that what wipes paint away wipes only what is on this layer. Given a
 * part of the map, no more than that of it is put together.
 */
export function drawSoftLayer(ctx: CanvasRenderingContext2D, source: SoftLayerSource, within?: MapBox): void {
  const { widthPx, heightPx, strokes } = source;
  const drawn = Math.abs(ctx.getTransform().a) || 1;
  const scale = Math.min(drawn, LONGEST_PX / Math.max(widthPx, heightPx));
  const under = settledLayer(source, strokes.length - 1, scale);
  if (!under) return;
  const { x, y, width, height } = within ?? { x: 0, y: 0, width: widthPx, height: heightPx };
  const [left, top] = [Math.max(0, Math.floor(x * scale)), Math.max(0, Math.floor(y * scale))];
  const [wide, high] = [Math.ceil((x + width) * scale) - left, Math.ceil((y + height) * scale) - top];
  const layer = wide > 0 && high > 0 ? benchFor('layer', wide, high) : null;
  if (!layer) return;
  layer.drawImage(under.canvas, left, top, wide, high, 0, 0, wide, high);
  layer.setTransform(scale, 0, 0, scale, -left, -top);
  const part = { x: left / scale, y: top / scale, width: wide / scale, height: high / scale };
  addStroke(layer, source, strokes.length - 1, scale, within && part);
  ctx.drawImage(layer.canvas, 0, 0, wide, high, part.x, part.y, part.width, part.height);
}

/** Paints what a stroke covers, or no more than what of it lies in a part of the map. */
function paintStroke(
  layer: CanvasRenderingContext2D,
  stroke: SoftStroke,
  cover: StrokeCover,
  fill: string | CanvasPattern | null,
  cellPx: number,
  scale: number,
  within?: MapBox
): void {
  if (!cover.picture || (stroke.fill && !fill)) return;
  const [x, y, width, height] = [cover.x, cover.y, cover.width, cover.height].map((cells) => cells * cellPx);
  if (!stroke.fill) {
    layer.save();
    layer.globalCompositeOperation = 'destination-out';
    layer.drawImage(cover.picture, x, y, width, height);
    layer.restore();
    return;
  }
  const [left, top] = [Math.max(x, within?.x ?? x), Math.max(y, within?.y ?? y)].map((at) => Math.floor(at * scale));
  const right = Math.ceil(Math.min(x + width, within ? within.x + within.width : Infinity) * scale);
  const bottom = Math.ceil(Math.min(y + height, within ? within.y + within.height : Infinity) * scale);
  const [wide, high] = [right - left, bottom - top];
  const paint = wide > 0 && high > 0 ? benchFor('stroke', wide, high) : null;
  if (!paint) return;
  // Drawn where it lies on the map, so that a texture runs on from one stroke into the next.
  paint.setTransform(scale, 0, 0, scale, -left, -top);
  paint.drawImage(cover.picture, x, y, width, height);
  paint.globalCompositeOperation = 'source-in';
  paint.fillStyle = fill!;
  paint.fillRect(left / scale, top / scale, wide / scale, high / scale);
  layer.drawImage(paint.canvas, 0, 0, wide, high, left / scale, top / scale, wide / scale, high / scale);
}
