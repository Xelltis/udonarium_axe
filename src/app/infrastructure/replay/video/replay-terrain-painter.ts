import type { ReplayBoardPiece } from '@axe/domain/replay/replay-board-view';
import { calcHexFlowerParams } from '@axe/domain/tabletop/hex-flower-geometry';
import { isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { onScreen, type ReplayFrameCanvas } from '@axe/infrastructure/replay/replay-canvas';

/** How far up the screen a block's top is lifted for each cell it stands tall, as a share of a cell. */
const LIFT_PER_CELL = 0.16;
/** The tallest a block is drawn, in cells, so a tower does not cover the room in front of it. */
const LIFT_MAX_CELLS = 3;

type Point = { x: number; y: number };

/**
 * A block of terrain seen from a little south of straight above, the way the table's tilted view
 * shows it: its top lifted by how tall it stands, tiled as many cells to a picture as it asks where
 * it is tiled as dungeon walls are, and the faces turned towards the viewer below it in the picture of its sides,
 * shaded by how squarely they face. On a hex table a block is the patch of hexes the table gives it.
 * It casts a shadow as long as it is tall. A door standing open is moved out of the way it barred.
 */
export function paintTerrain(
  ctx: ReplayFrameCanvas,
  piece: ReplayBoardPiece,
  top: (CanvasImageSource & { width: number; height: number }) | null,
  side: (CanvasImageSource & { width: number; height: number }) | null,
  left: number,
  upper: number,
  width: number,
  height: number,
  grid: number,
  gridType: number,
  scale: number
): void {
  if (piece.view === 0) return;
  ctx.save();
  openDoor(ctx, piece, left, upper, width, height);

  const outline = outlineOf(piece, left, upper, width, height, grid, gridType);
  if (piece.floorOf) {
    // The pieces of a floor lie side by side as one, each showing its part of the picture over all of the map.
    const { cols, rows } = piece.floorOf;
    tracePolygon(ctx, outline, { x: 0, y: 0 });
    ctx.fillStyle = '#5d6270';
    ctx.fill();
    ctx.clip();
    if (top) ctx.drawImage(top, left - piece.x, upper - piece.y, cols * grid, rows * grid);
    ctx.restore();
    return;
  }
  const lift = piece.view === 1 ? 0 : Math.min(LIFT_MAX_CELLS, piece.elevation) * grid * LIFT_PER_CELL;
  const raise = upTheScreen(ctx, lift);

  ctx.save();
  if (lift > 0) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = onScreen(ctx, grid * 0.25);
    ctx.shadowOffsetX = onScreen(ctx, lift * 0.2);
    ctx.shadowOffsetY = onScreen(ctx, lift * 0.35);
  }
  ctx.fillStyle = '#2d3038';
  tracePolygon(ctx, outline, { x: 0, y: 0 });
  ctx.fill();
  ctx.restore();

  const tile = piece.tile ? { x: piece.tile.wide * grid, y: piece.tile.high * grid } : null;
  if (lift > 0) paintSides(ctx, outline, raise, side ?? top, tile);
  if (piece.view === 2) {
    ctx.strokeStyle = 'rgba(20, 22, 28, 0.9)';
    ctx.lineWidth = grid * 0.08;
    tracePolygon(ctx, outline, raise);
    ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.save();
  tracePolygon(ctx, outline, raise);
  ctx.clip();
  const bounds = boundsOf(outline);
  ctx.fillStyle = '#5d6270';
  ctx.fillRect(bounds.x + raise.x, bounds.y + raise.y, bounds.width, bounds.height);
  if (top) {
    paintSurface(ctx, top, bounds.x + raise.x, bounds.y + raise.y, bounds.width, bounds.height, tile);
  }
  ctx.restore();

  ctx.strokeStyle = lift > 0 ? 'rgba(255, 255, 255, 0.18)' : 'rgba(0, 0, 0, 0.35)';
  ctx.lineWidth = Math.max(1 / scale, grid * 0.025);
  tracePolygon(ctx, outline, raise);
  ctx.stroke();
  ctx.restore();
}

/** The outline of a block on the table, round its middle: its rectangle, on a hex table its patch of hexes, or what a piece of a floor is cut to. */
function outlineOf(
  piece: ReplayBoardPiece,
  left: number,
  upper: number,
  width: number,
  height: number,
  grid: number,
  gridType: number
): Point[] {
  const cut = piece.floorOf?.cut;
  if (cut) return cut.map(({ x, y }) => ({ x: left + x * grid, y: upper + y * grid }));
  const cells = Math.min(piece.width, piece.height);
  if (isHexGrid(gridType) && cells >= 1) {
    return calcHexFlowerParams(cells, grid, isFlatTopGrid(gridType)).outline.map((point) => ({
      x: point.x,
      y: point.y,
    }));
  }
  return [
    { x: left, y: upper },
    { x: left + width, y: upper },
    { x: left + width, y: upper + height },
    { x: left, y: upper + height },
  ];
}

/**
 * The faces of a block that turn towards the viewer, each standing on an edge of its outline up
 * to its lifted top.
 *
 * Which faces those are is judged on the screen rather than in the block's own frame: a block
 * turned a quarter round still shows the faces that look down the screen, whichever edges of its
 * own they happen to be.
 */
function paintSides(
  ctx: ReplayFrameCanvas,
  outline: readonly Point[],
  raise: Point,
  picture: (CanvasImageSource & { width: number; height: number }) | null,
  tile: Point | null
): void {
  const { a: ma, b: mb, c: mc, d: md } = ctx.getTransform();
  const shown = outline.map((point) => ({ x: ma * point.x + mc * point.y, y: mb * point.x + md * point.y }));
  const turn = signedArea(shown) >= 0 ? 1 : -1;
  for (let index = 0; index < outline.length; index += 1) {
    const a = outline[index];
    const b = outline[(index + 1) % outline.length];
    const from = shown[index];
    const to = shown[(index + 1) % outline.length];
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length < 0.001) continue;
    const southward = (-(to.x - from.x) / length) * turn;
    if (southward <= 0.05) continue;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(b.x + raise.x, b.y + raise.y);
    ctx.lineTo(a.x + raise.x, a.y + raise.y);
    ctx.closePath();
    ctx.clip();
    const bounds = boundsOf([a, b, { x: a.x + raise.x, y: a.y + raise.y }, { x: b.x + raise.x, y: b.y + raise.y }]);
    const w = bounds.width || 1;
    const h = bounds.height || 1;
    ctx.fillStyle = '#4a4d57';
    ctx.fillRect(bounds.x, bounds.y, w, h);
    if (picture) paintSurface(ctx, picture, bounds.x, bounds.y, w, h, tile);
    ctx.fillStyle = `rgba(0, 0, 0, ${(0.5 - 0.3 * southward).toFixed(3)})`;
    ctx.fillRect(bounds.x, bounds.y, w, h);
    ctx.restore();
  }
}

function tracePolygon(ctx: ReplayFrameCanvas, points: readonly Point[], shift: Point): void {
  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x + shift.x, point.y + shift.y);
    else ctx.lineTo(point.x + shift.x, point.y + shift.y);
  });
  ctx.closePath();
}

/**
 * A step of the given length straight up the screen, in the frame the drawing now stands in.
 *
 * A block is lifted towards the top of the screen whichever way it is turned on the table; lifted
 * along its own frame instead, a block turned a quarter round would rise sideways.
 */
function upTheScreen(ctx: ReplayFrameCanvas, length: number): Point {
  if (length === 0) return { x: 0, y: 0 };
  const { a, b, c, d } = ctx.getTransform();
  const determinant = a * d - b * c;
  if (Math.abs(determinant) < 1e-9) return { x: 0, y: -length };
  const x = c / determinant;
  const y = -a / determinant;
  const reach = Math.hypot(x, y) || 1;
  return { x: (x / reach) * length, y: (y / reach) * length };
}

function boundsOf(points: readonly Point[]): { x: number; y: number; width: number; height: number } {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Twice the area an outline encloses, positive when it runs clockwise on screen. */
function signedArea(points: readonly Point[]): number {
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area;
}

/** Moves an open door out of the way it barred, the way the table moves it. */
function openDoor(
  ctx: ReplayFrameCanvas,
  piece: ReplayBoardPiece,
  left: number,
  top: number,
  width: number,
  height: number
): void {
  const door = piece.door;
  if (!door || !door.open) return;
  const alongY = width < height;
  const mirrored = door.mirrored ? -1 : 1;
  switch (door.style) {
    case 'swing': {
      const hingeX = alongY ? 0 : door.mirrored ? left + width : left;
      const hingeY = alongY ? (door.mirrored ? top + height : top) : 0;
      ctx.translate(hingeX, hingeY);
      ctx.rotate(((alongY ? -95 : 95) * mirrored * Math.PI) / 180);
      ctx.translate(-hingeX, -hingeY);
      return;
    }
    case 'slide':
      if (alongY) ctx.translate(0, height * mirrored);
      else ctx.translate(width * mirrored, 0);
      return;
    default:
      ctx.globalAlpha *= 0.25;
  }
}

/**
 * The repeating pattern of each picture tiles are cut from, made once for the picture: a frame has a
 * pattern to each tiled face, and a video thirty frames a second.
 */
const tilePatterns = new WeakMap<CanvasImageSource, CanvasPattern | null>();
/** The one matrix every pattern is placed through, set anew for each face. */
let tilePlacement: DOMMatrix | null = null;

function tilePatternOf(ctx: ReplayFrameCanvas, picture: CanvasImageSource): CanvasPattern | null {
  const held = tilePatterns.get(picture);
  if (held !== undefined) return held;
  const made = typeof ctx.createPattern === 'function' ? ctx.createPattern(picture, 'repeat') : null;
  tilePatterns.set(picture, made);
  return made;
}

/**
 * A picture laid over a face, stretched to it or, given a cell size, repeated a cell to a tile from
 * the face's top left corner.
 */
function paintSurface(
  ctx: ReplayFrameCanvas,
  picture: CanvasImageSource & { width: number; height: number },
  left: number,
  top: number,
  width: number,
  height: number,
  tile: Point | null
): void {
  const pattern =
    tile && tile.x > 0 && tile.y > 0 && typeof DOMMatrix !== 'undefined' ? tilePatternOf(ctx, picture) : null;
  if (!pattern) {
    ctx.drawImage(picture, left, top, width, height);
    return;
  }
  tilePlacement ??= new DOMMatrix();
  tilePlacement.a = tile!.x / picture.width;
  tilePlacement.d = tile!.y / picture.height;
  tilePlacement.e = left;
  tilePlacement.f = top;
  pattern.setTransform(tilePlacement);
  ctx.fillStyle = pattern;
  ctx.fillRect(left, top, width, height);
}
