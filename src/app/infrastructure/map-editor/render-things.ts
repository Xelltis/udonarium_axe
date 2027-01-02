import { stairsAmong } from '@axe/domain/map-editor/block-stairs';
import { isSpan } from '@axe/domain/map-editor/bridges';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { isWall } from '@axe/domain/map-editor/thing-catalogue';
import { untwisted } from '@axe/domain/map-editor/thing-hands';
import { wallPlanOf } from '@axe/domain/map-editor/wall-plan';
import { GridType } from '@axe/domain/tabletop/game-table';
import { DoorStyle } from '@axe/domain/tabletop/terrain';
import { drawMark } from '@axe/infrastructure/map-editor/render-steps';
import { renderWalls } from '@axe/infrastructure/map-editor/render-walls';

/** The pictures the things of a map are drawn by from straight above, null for one that is not to hand yet or at all. */
export interface ThingPictures {
  /** A model as it looks from above, as wide and deep as it stands. */
  modelTop(model: string): CanvasImageSource | null;
  /** The top of the stone the walls of a kit are of. */
  wallCap(kit: string): CanvasImageSource | null;
  /** A picture held in the room, by its identifier. */
  picture(identifier: string): CanvasImageSource | null;
}

/** What a hand has to do with the things of a map now, drawn over them. */
export interface ThingMarks {
  readonly picked: readonly SceneThing[];
  /** What is held to be set down, where it would come to stand; null while it is off the board. */
  readonly held: SceneThing | null;
  /** How far round the hand what it strews reaches, in cells; null where it strews nothing. */
  readonly reach?: { readonly x: number; readonly y: number; readonly radius: number } | null;
  /** The box being drawn over the things to pick, corner to corner, in cells. */
  readonly band: { readonly from: { x: number; y: number }; readonly to: { x: number; y: number } } | null;
}

/** Where the light falls from over a map seen from above, as over the table: shadows lie to the north-east. */
const SHADOW_WAY = { x: 0.5, y: -0.55 };
/** How far a shadow reaches for each cell a thing is tall, and how far at most, in cells. */
const SHADOW_REACH = 0.16;
const LONGEST_SHADOW = 0.45;
const SHADOW_ALPHA = 0.32;
/** How many pixels across the silhouettes shadows are drawn by are kept at. */
const SHADOW_PX = 96;

const WALL_FILL = '#77736b';
const WALL_EDGE = '#4a4741';
const DOOR_FILL = '#8a5a2f';
const PLAIN_FILL = '#a59f92';
const GLASS_FILL = 'rgba(150, 200, 240, 0.35)';
const NAME_FILL = '#20242b';
const MARK = '#4aa0ff';
const HELD_ALPHA = 0.7;

const silhouettes = new WeakMap<object, HTMLCanvasElement | null>();

/** The outline of a picture filled in black, which its shadow is drawn by; made once for each picture. */
function silhouetteOf(picture: CanvasImageSource): HTMLCanvasElement | null {
  const known = silhouettes.get(picture);
  if (known !== undefined) return known;
  const canvas = document.createElement('canvas');
  canvas.width = SHADOW_PX;
  canvas.height = SHADOW_PX;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(picture, 0, 0, SHADOW_PX, SHADOW_PX);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, SHADOW_PX, SHADOW_PX);
  }
  const made = ctx ? canvas : null;
  silhouettes.set(picture, made);
  return made;
}

/** How high over the floor the top of a thing is, in cells. */
function topOf({ lift, look }: SceneThing): number {
  return lift + look.height;
}

/** The things of a map in the order they are drawn in: the higher one reaches the later, so a crown lies over what is under it. */
export function drawnOrder(things: readonly SceneThing[]): SceneThing[] {
  return [...things].sort((a, b) => topOf(a) - topOf(b));
}

/** Whether a thing lies on the floor, as a rug or a magic circle does, which walls stand over. */
function isLow(thing: SceneThing): boolean {
  return topOf(thing) < 0.1;
}

/**
 * Draws the things of a map as they look from straight above: one drawn as a model by its picture with
 * its shadow, a block by the picture on its top, the walls of a kit as the bands of stone they run in, and
 * what has none of these as a plain shape with its name.
 */
export function renderThings(
  ctx: CanvasRenderingContext2D,
  things: readonly SceneThing[],
  cellPx: number,
  pictures: ThingPictures,
  gridType: GridType = GridType.SQUARE
): void {
  const { cells, others } = wallPlanOf(things, gridType);
  const [lying, standing] = [others.filter(isLow), others.filter((thing) => !isLow(thing))];
  drawAll(ctx, lying, cellPx, pictures);
  renderWalls(ctx, cells, cellPx, (kit) => pictures.wallCap(kit));
  drawAll(ctx, standing, cellPx, pictures);
  for (const { steps, mark } of stairsAmong(things)) {
    ctx.save();
    for (const step of steps) drawStep(ctx, step, cellPx);
    drawMark(ctx, mark, cellPx);
    ctx.restore();
  }
}

/** Shades a step of a stair the more the lower it lies, with a line along the edge it is stepped up at. */
function drawStep(ctx: CanvasRenderingContext2D, step: SceneThing, cellPx: number): void {
  const [width, depth] = [step.width * cellPx, step.depth * cellPx];
  about(ctx, step, cellPx, () => {
    ctx.fillStyle = `rgba(8, 6, 10, ${Math.max(0, 0.45 - step.look.height * 0.16)})`;
    ctx.fillRect(-width / 2, -depth / 2, width, depth);
    ctx.fillStyle = 'rgba(20, 15, 10, 0.55)';
    ctx.fillRect(-width / 2, -depth / 2, Math.max(1, cellPx / 24), depth);
  });
}

/** Runs a drawing about the middle of a thing, turned as the thing is, in map pixels. */
function about(ctx: CanvasRenderingContext2D, thing: SceneThing, cellPx: number, draw: () => void, x = 0, y = 0): void {
  ctx.save();
  ctx.translate((thing.x + x) * cellPx, (thing.y + y) * cellPx);
  ctx.rotate((thing.turn * Math.PI) / 180);
  draw();
  ctx.restore();
}

/** Draws things from the lowest up, those of one height with all their shadows first: none of them throws one on another. */
function drawAll(
  ctx: CanvasRenderingContext2D,
  things: readonly SceneThing[],
  cellPx: number,
  pictures: ThingPictures
): void {
  const byTop = new Map<number, SceneThing[]>();
  for (const stood of drawnOrder(things)) {
    const alike = byTop.get(topOf(stood));
    if (alike) alike.push(untwisted(stood));
    else byTop.set(topOf(stood), [untwisted(stood)]);
  }
  for (const alike of byTop.values()) {
    for (const thing of alike) shadeUnder(ctx, thing, cellPx, pictures);
    for (const thing of alike) drawThing(ctx, thing, cellPx, pictures);
  }
}

/** Draws the shadow of a thing drawn as a model: the outline of its picture, or of a bridge the whole of its deck. */
function shadeUnder(ctx: CanvasRenderingContext2D, thing: SceneThing, cellPx: number, pictures: ThingPictures): void {
  const top = thing.look.model ? pictures.modelTop(thing.look.model) : null;
  if (!top) return;
  const [width, depth] = [thing.width * cellPx, thing.depth * cellPx];
  const isBridge = isSpan(thing);
  const stands = isBridge ? topOf(thing) : thing.look.height;
  const outline = isBridge || stands <= 0 ? null : silhouetteOf(top);
  if (stands <= 0 || (!isBridge && !outline)) return;
  const reach = Math.min(LONGEST_SHADOW, stands * SHADOW_REACH);
  const lay = () => {
    ctx.globalAlpha *= SHADOW_ALPHA;
    if (outline) ctx.drawImage(outline, -width / 2, -depth / 2, width, depth);
    else {
      ctx.fillStyle = '#000';
      ctx.fillRect(-width / 2, -depth / 2, width, depth);
    }
  };
  about(ctx, thing, cellPx, lay, SHADOW_WAY.x * reach, SHADOW_WAY.y * reach);
}

function drawThing(ctx: CanvasRenderingContext2D, thing: SceneThing, cellPx: number, pictures: ThingPictures): void {
  const { look } = thing;
  const width = thing.width * cellPx;
  const depth = thing.depth * cellPx;
  const top = look.model ? pictures.modelTop(look.model) : null;
  if (top) {
    if (isSpan(thing)) drawSpan(ctx, thing, top, cellPx);
    else about(ctx, thing, cellPx, () => ctx.drawImage(top, -width / 2, -depth / 2, width, depth));
    return;
  }
  const face = look.model ? '' : look.images.top || look.images.floor || look.images.wall;
  const picture = face ? pictures.picture(face) : null;
  about(ctx, thing, cellPx, () => {
    if (picture && look.tiledTexture) drawTiled(ctx, thing, picture, cellPx);
    else if (picture) ctx.drawImage(picture, -width / 2, -depth / 2, width, depth);
    else drawPlain(ctx, thing, width, depth, cellPx, face !== '');
  });
}

/** Fills a block with the tiles of its picture, laid from the corner of the board as the table lays them on its top. */
function drawTiled(ctx: CanvasRenderingContext2D, thing: SceneThing, picture: CanvasImageSource, cellPx: number): void {
  const [width, depth] = [thing.width * cellPx, thing.depth * cellPx];
  const { width: across, height: down } = picture as { width: number; height: number };
  const [wide, high] = [thing.look.tileCellsWide * cellPx, thing.look.tileCellsHigh * cellPx];
  ctx.beginPath();
  ctx.rect(-width / 2, -depth / 2, width, depth);
  ctx.clip();
  ctx.rotate((-thing.turn * Math.PI) / 180);
  const reach = Math.hypot(width, depth) / 2;
  const [x, y] = [thing.x * cellPx, thing.y * cellPx];
  for (let row = Math.floor((y - reach) / high); row * high < y + reach; row++) {
    for (let col = Math.floor((x - reach) / wide); col * wide < x + reach; col++) {
      ctx.drawImage(picture, 0, 0, across, down, col * wide - x, row * high - y, wide, high);
    }
  }
}

/** How much of the picture of a cell of a bridge the rail along either side of it takes. */
const RAIL_SHARE = 0.22;

/**
 * Draws a bridge from the picture of a cell of it: a copy to every cell of its length, its rails along its two sides
 * alone however wide it is.
 */
function drawSpan(ctx: CanvasRenderingContext2D, thing: SceneThing, top: CanvasImageSource, cellPx: number): void {
  const [width, depth] = [thing.width * cellPx, thing.depth * cellPx];
  const { width: across, height: down } = top as { width: number; height: number };
  const [cells, rows] = [thing.width, thing.depth].map((side) => Math.max(1, Math.round(side)));
  const [cell, rail] = [width / cells, Math.min(depth / 2, RAIL_SHARE * cellPx)];
  const row = (depth - rail * 2) / rows;
  about(ctx, thing, cellPx, () => {
    for (let i = 0; i < cells; i++) {
      const x = -width / 2 + i * cell;
      const slice = (from: number, share: number, y: number, high: number) =>
        ctx.drawImage(top, 0, down * from, across, down * share, x, y, cell, high);
      for (let j = 0; j < rows; j++) slice(RAIL_SHARE, 1 - RAIL_SHARE * 2, -depth / 2 + rail + j * row, row);
      slice(0, RAIL_SHARE, -depth / 2, rail);
      slice(1 - RAIL_SHARE, RAIL_SHARE, depth / 2 - rail, rail);
    }
  });
}

/** Draws a thing there is no picture for: a wall as stone, a door as wood across its gap, anything else named. */
function drawPlain(
  ctx: CanvasRenderingContext2D,
  thing: SceneThing,
  width: number,
  depth: number,
  cellPx: number,
  awaited: boolean
): void {
  const { look } = thing;
  const isDoor = look.doorStyle !== DoorStyle.NONE;
  const wall = isWall(thing);
  const glass = !look.model && !awaited && !isDoor;
  ctx.lineWidth = Math.max(1, cellPx / 24);
  ctx.strokeStyle = WALL_EDGE;
  ctx.fillStyle = isDoor ? DOOR_FILL : glass ? GLASS_FILL : wall ? WALL_FILL : PLAIN_FILL;
  if (look.wallLook === 'arch') ctx.globalAlpha *= 0.45;
  ctx.fillRect(-width / 2, -depth / 2, width, depth);
  ctx.strokeRect(-width / 2, -depth / 2, width, depth);
  if (wall || isDoor || glass || !look.name) return;
  ctx.fillStyle = NAME_FILL;
  ctx.font = `${Math.max(8, Math.round(cellPx / 5))}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(look.name, 0, 0, Math.max(width, cellPx) * 0.9);
}

/** Draws what a hand has to do with the things of a map: those picked outlined, the one held, and the box being drawn. */
export function renderThingMarks(
  ctx: CanvasRenderingContext2D,
  marks: ThingMarks,
  cellPx: number,
  pictures: ThingPictures
): void {
  const { picked, held, band, reach } = marks;
  if (held) {
    ctx.save();
    ctx.globalAlpha = HELD_ALPHA;
    drawAll(ctx, [held], cellPx, pictures);
    ctx.restore();
  }
  ctx.save();
  ctx.strokeStyle = MARK;
  ctx.lineWidth = Math.max(1.5, cellPx / 24);
  for (const thing of (held ? [...picked, held] : picked).map(untwisted)) {
    const width = thing.width * cellPx + ctx.lineWidth * 2;
    const depth = thing.depth * cellPx + ctx.lineWidth * 2;
    about(ctx, thing, cellPx, () => {
      ctx.strokeRect(-width / 2, -depth / 2, width, depth);
      // A thing's front is the side it is seen from, which a map from above does not show by itself.
      ctx.beginPath();
      ctx.moveTo(-cellPx * 0.12, depth / 2);
      ctx.lineTo(0, depth / 2 + cellPx * 0.14);
      ctx.lineTo(cellPx * 0.12, depth / 2);
      ctx.stroke();
    });
  }
  if (reach) {
    ctx.beginPath();
    ctx.arc(reach.x * cellPx, reach.y * cellPx, Math.max(0.5, reach.radius) * cellPx, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (band) {
    const { from, to } = band;
    ctx.fillStyle = 'rgba(74, 160, 255, 0.16)';
    const box = [from.x * cellPx, from.y * cellPx, (to.x - from.x) * cellPx, (to.y - from.y) * cellPx] as const;
    ctx.fillRect(...box);
    ctx.strokeRect(...box);
  }
  ctx.restore();
}
