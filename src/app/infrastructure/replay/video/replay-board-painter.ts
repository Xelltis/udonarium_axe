import {
  footprintOf,
  type ReplayBoardPiece,
  type ReplayBoardScene,
  ReplayPieceShape,
} from '@axe/domain/replay/replay-board-view';
import { coverRect } from '@axe/domain/replay/replay-picture-fit';
import { easeInOut } from '@axe/domain/replay/replay-route';
import { type ReplayPieceState, replayPieceStateAt, STILL_PIECE } from '@axe/domain/replay/video/replay-board-motion';
import type { ReplayCameraFrame } from '@axe/domain/replay/video/replay-video-camera';
import type { ReplayVideoRect } from '@axe/domain/replay/video/replay-video-layout';
import type { ReplayBoardSegment, ReplayMotion } from '@axe/domain/replay/video/replay-video-timeline';
import {
  HEX_CUT_OVERLAP_PX,
  hexCellCenter,
  hexCircumradius,
  hexSpacing,
  hexStartAngle,
  isFlatTopGrid,
  isHexGrid,
  traceHexPath,
} from '@axe/domain/tabletop/hex-geometry';
import type { PictureEffectPainter } from '@axe/infrastructure/replay/picture-effect-painter';
import { onScreen, type ReplayFrameAssets, type ReplayFrameCanvas } from '@axe/infrastructure/replay/replay-canvas';
import {
  defaultDarknessLayer,
  type LayerFactory,
  paintReplayDarkness,
} from '@axe/infrastructure/replay/replay-darkness-painter';
import {
  type FigureEffects,
  paintCard,
  paintCoin,
  paintDie,
  paintFigure,
  paintLight,
  paintMask,
  paintNote,
} from '@axe/infrastructure/replay/video/replay-piece-painter';
import { paintTerrain } from '@axe/infrastructure/replay/video/replay-terrain-painter';

/** What to draw of the board for one frame. */
export interface ReplayBoardPaint {
  /** The board as it stands at the end of the moment. */
  scene: ReplayBoardScene;
  /** The board as it stood at its start, for pieces leaving and faces being turned over. */
  before: ReplayBoardScene | null;
  camera: ReplayCameraFrame;
  area: ReplayVideoRect;
  /** The beat being played, and how far into it the frame is. */
  beat: { segment: ReplayBoardSegment; localMs: number } | null;
  /** The piece whose turn it is to speak, ringed where it stands. */
  highlight: { identifier: string; color: string; localMs: number } | null;
  /** How much the board is darkened, from 0 for none. */
  dim: number;
  labelSize: number;
  popSize: number;
  fontFamily: string;
  /**
   * How far into the video the frame is, in milliseconds: the clock the effects on the figures'
   * pictures run on, so that they move on from one beat to the next as the table's do.
   */
  clockMs: number;
}

const BACKDROP = '#0b0d12';
const TABLE_FALLBACK = '#262a33';
const POP_MS = 1_400;
const BEAM_MS = 1_000;

/** Which kinds lie under which, whatever their height: the ground first, standing figures last. */
const LAYER_OF_SHAPE: Readonly<Record<string, number>> = {
  [ReplayPieceShape.Terrain]: 0,
  [ReplayPieceShape.Mask]: 1,
  [ReplayPieceShape.Note]: 2,
  [ReplayPieceShape.Card]: 3,
  [ReplayPieceShape.Coin]: 4,
  [ReplayPieceShape.Die]: 4,
  [ReplayPieceShape.Light]: 4,
  [ReplayPieceShape.Figure]: 5,
};

/**
 * What is darkened with the ground, as the table darkens it: the terrain, masks, notes, cards, dice,
 * coins and lights. Figures stand above the dark, as the board draws only those the seat sees.
 */
const GROUND_SHAPES: ReadonlySet<string> = new Set([
  ReplayPieceShape.Terrain,
  ReplayPieceShape.Mask,
  ReplayPieceShape.Note,
  ReplayPieceShape.Card,
  ReplayPieceShape.Die,
  ReplayPieceShape.Coin,
  ReplayPieceShape.Light,
]);

interface PlacedPiece {
  piece: ReplayBoardPiece;
  state: ReplayPieceState;
  /** The same piece as it stood before the beat, for the face it showed. */
  earlier: ReplayBoardPiece | null;
}

/**
 * Draws the board as the camera sees it into an area of the frame.
 *
 * The room's background lies behind, the table with its picture on it, the pictures laid on its floor
 * and its grid over them, then what lies on the ground, then the darkness and the fog, then the
 * figures, each as it stands at that moment of the beat.
 * Names are written under the figures, values rise over their pieces, effects are drawn from
 * caster to target, and the speaker is ringed where they stand. A figure's picture shows the effects
 * laid on it as they look at the frame's moment, where a painter for them is given; it is drawn as it
 * is where none is.
 */
export function paintReplayBoard(
  ctx: ReplayFrameCanvas,
  paint: ReplayBoardPaint,
  assets: ReplayFrameAssets,
  darknessLayerOf: LayerFactory = defaultDarknessLayer,
  pictures: PictureEffectPainter | null = null
): void {
  const { area, camera, scene } = paint;
  const scale = area.width / camera.width;
  const toScreen = (x: number, y: number) => ({
    x: area.x + (x - camera.x) * scale,
    y: area.y + (y - camera.y) * scale,
  });

  ctx.save();
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.width, area.height);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  paintRoom(ctx, scene, area, assets);

  ctx.save();
  ctx.translate(area.x - camera.x * scale, area.y - camera.y * scale);
  ctx.scale(scale, scale);
  paintTable(ctx, scene, assets);
  paintFloorPictures(ctx, scene, assets, camera);
  paintGrid(ctx, scene, scale, camera);

  const placed = placePieces(paint);
  const ground = placed.filter((one) => GROUND_SHAPES.has(one.piece.shape));
  const standing = placed.filter((one) => !GROUND_SHAPES.has(one.piece.shape));
  const effects = pictures ? { painter: pictures, clockMs: paint.clockMs } : null;
  for (const one of ground) paintPiece(ctx, one, scene.gridSize, scene.gridType, assets, scale, effects);
  if (scene.overlay) {
    paintReplayDarkness(
      ctx,
      scene.overlay,
      {
        left: 0,
        top: 0,
        width: scene.width * scene.gridSize,
        height: scene.height * scene.gridSize,
        onBoard: (value) => value,
      },
      darknessLayerOf
    );
  }
  if (scene.fog) paintFog(ctx, scene.fog);
  if (paint.highlight) paintHighlight(ctx, standing, scene.gridSize, paint.highlight);
  for (const one of standing) paintPiece(ctx, one, scene.gridSize, scene.gridType, assets, scale, effects);
  ctx.restore();

  for (const one of placed) {
    if (!one.piece.showsName || one.piece.name.length < 1 || one.state.alpha <= 0.01) continue;
    const at = positionOf(one);
    const size = footprintOf(one.piece, scene.gridSize);
    const foot = toScreen(at.x + size.width / 2, at.y + size.height);
    paintLabel(ctx, one.piece.name, foot.x, foot.y + paint.labelSize * 0.35, paint, one.state.alpha);
  }

  if (paint.beat) {
    const where = (identifier: string) => {
      const one = placed.find((candidate) => candidate.piece.identifier === identifier);
      if (!one) return null;
      const at = positionOf(one);
      const size = footprintOf(one.piece, scene.gridSize);
      return {
        centre: toScreen(at.x + size.width / 2, at.y + size.height / 2),
        top: toScreen(at.x + size.width / 2, at.y),
      };
    };
    paintBeams(ctx, paint.beat.segment, paint.beat.localMs, where, scale * scene.gridSize);
    paintPops(ctx, paint.beat.segment, paint.beat.localMs, where, paint.popSize, paint.fontFamily);
  }

  if (paint.dim > 0) {
    ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(1, paint.dim)})`;
    ctx.fillRect(area.x, area.y, area.width, area.height);
  }
  ctx.restore();
}

/** The fog over the ground nobody has walked to, laid whole over what lies there, as the table lays it. */
function paintFog(ctx: ReplayFrameCanvas, fog: NonNullable<ReplayBoardScene['fog']>): void {
  if (fog.shapes.length < 1) return;
  ctx.save();
  ctx.fillStyle = fog.color;
  ctx.beginPath();
  for (const shape of fog.shapes) {
    shape.forEach((point, index) => (index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y)));
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();
}

/**
 * The background of the room, filling the area behind the table, darkened a little so the table
 * stands out. A room with none has the table's own picture spread behind it, blurred and dark, so a
 * table narrower than the picture does not stand between black bars.
 */
function paintRoom(ctx: ReplayFrameCanvas, scene: ReplayBoardScene, area: ReplayVideoRect, assets: ReplayFrameAssets) {
  ctx.fillStyle = BACKDROP;
  ctx.fillRect(area.x, area.y, area.width, area.height);
  const room = assets.imageOf(scene.backgroundImageIdentifier);
  if (room) {
    const rect = coverRect(room, area);
    ctx.drawImage(room, area.x + rect.x, area.y + rect.y, rect.width, rect.height);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(area.x, area.y, area.width, area.height);
    return;
  }
  const surface = assets.imageOf(scene.imageIdentifier);
  const ambient = surface ? ambientOf(surface, area) : null;
  if (ambient) ctx.drawImage(ambient, area.x, area.y, area.width, area.height);
}

const ambientCache = new WeakMap<object, { width: number; height: number; canvas: OffscreenCanvas }>();

/** A picture spread over an area, blurred and darkened once and kept, since blurring every frame costs too much. */
function ambientOf(picture: CanvasImageSource & { width: number; height: number }, area: ReplayVideoRect) {
  const width = Math.max(1, Math.round(area.width / 4));
  const height = Math.max(1, Math.round(area.height / 4));
  const known = ambientCache.get(picture);
  if (known && known.width === width && known.height === height) return known.canvas;
  if (typeof OffscreenCanvas === 'undefined') return null;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) return null;
  const rect = coverRect(picture, { width, height });
  context.filter = `blur(${Math.max(2, Math.round(width / 60))}px) brightness(0.4) saturate(0.8)`;
  context.drawImage(picture, rect.x - width * 0.05, rect.y - height * 0.05, rect.width * 1.1, rect.height * 1.1);
  ambientCache.set(picture, { width, height, canvas });
  return canvas;
}

/** The table itself, with its picture stretched over it. */
function paintTable(ctx: ReplayFrameCanvas, scene: ReplayBoardScene, assets: ReplayFrameAssets): void {
  const width = scene.width * scene.gridSize;
  const height = scene.height * scene.gridSize;
  const surface = assets.imageOf(scene.imageIdentifier);

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = onScreen(ctx, 40);
  ctx.fillStyle = TABLE_FALLBACK;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
  if (surface) ctx.drawImage(surface, 0, 0, width, height);
}

/**
 * The pictures laid on the floor, back to front, each as large, turned about its middle and opaque as
 * it says, cut to the board: to the table as it is drawn, and on a table of hexes to its hexes, as the
 * table cuts them. One whose picture is not to hand is left out.
 */
function paintFloorPictures(
  ctx: ReplayFrameCanvas,
  scene: ReplayBoardScene,
  assets: ReplayFrameAssets,
  camera: ReplayCameraFrame
): void {
  if (scene.floorPictures.length < 1) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, scene.width * scene.gridSize, scene.height * scene.gridSize);
  ctx.clip();
  if (isHexGrid(scene.gridType)) {
    ctx.beginPath();
    traceBoardHexes(ctx, scene, camera);
    ctx.clip();
  }
  for (const picture of scene.floorPictures) {
    const drawn = assets.imageOf(picture.imageIdentifier);
    if (!drawn || !(picture.opacity > 0)) continue;
    const width = picture.width * scene.gridSize;
    const height = picture.height * scene.gridSize;
    ctx.save();
    ctx.globalAlpha *= picture.opacity;
    ctx.translate(picture.x + width / 2, picture.y + height / 2);
    ctx.rotate((picture.rotate * Math.PI) / 180);
    ctx.drawImage(drawn, -width / 2, -height / 2, width, height);
    ctx.restore();
  }
  ctx.restore();
}

/** The grid over the table, where the table shows it. */
function paintGrid(ctx: ReplayFrameCanvas, scene: ReplayBoardScene, scale: number, camera: ReplayCameraFrame): void {
  if (!scene.gridShow) return;
  const width = scene.width * scene.gridSize;
  const height = scene.height * scene.gridSize;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();
  ctx.strokeStyle = scene.gridColor;
  ctx.lineWidth = 1 / scale;
  ctx.beginPath();
  if (isHexGrid(scene.gridType)) traceHexGrid(ctx, scene, camera);
  else if (scene.gridType === 0) traceSquareGrid(ctx, scene, width, height);
  ctx.stroke();
  ctx.restore();
}

function traceSquareGrid(ctx: ReplayFrameCanvas, scene: ReplayBoardScene, width: number, height: number): void {
  for (let column = 1; column < scene.width; column += 1) {
    ctx.moveTo(column * scene.gridSize, 0);
    ctx.lineTo(column * scene.gridSize, height);
  }
  for (let row = 1; row < scene.height; row += 1) {
    ctx.moveTo(0, row * scene.gridSize);
    ctx.lineTo(width, row * scene.gridSize);
  }
}

/** The hex cells the camera can see, traced as the table draws them. */
function traceHexGrid(ctx: ReplayFrameCanvas, scene: ReplayBoardScene, camera: ReplayCameraFrame): void {
  const isFlatTop = isFlatTopGrid(scene.gridType);
  const radius = hexCircumradius(scene.gridSize);
  const { colSpacing, rowSpacing } = hexSpacing(scene.gridSize, isFlatTop);
  const start = hexStartAngle(isFlatTop);
  const firstColumn = Math.max(0, Math.floor(camera.x / colSpacing) - 1);
  const lastColumn = Math.min(
    Math.ceil((scene.width * scene.gridSize) / colSpacing) + 1,
    Math.ceil((camera.x + camera.width) / colSpacing) + 1
  );
  const firstRow = Math.max(0, Math.floor(camera.y / rowSpacing) - 1);
  const lastRow = Math.min(
    Math.ceil((scene.height * scene.gridSize) / rowSpacing) + 1,
    Math.ceil((camera.y + camera.height) / rowSpacing) + 1
  );
  for (let row = firstRow; row <= lastRow; row += 1) {
    for (let column = firstColumn; column <= lastColumn; column += 1) {
      const centre = hexCellCenter(column, row, colSpacing, rowSpacing, isFlatTop);
      traceHexPath(ctx, centre.x, centre.y, radius, start);
    }
  }
}

/**
 * The hexes of the board the camera can see, each as the table cuts the board's ground to it: a hair
 * wider than the hex, so the hexes meet without a seam (`HEX_CUT_OVERLAP_PX`).
 */
function traceBoardHexes(ctx: ReplayFrameCanvas, scene: ReplayBoardScene, camera: ReplayCameraFrame): void {
  const isFlatTop = isFlatTopGrid(scene.gridType);
  const radius = hexCircumradius(scene.gridSize) + HEX_CUT_OVERLAP_PX;
  const { colSpacing, rowSpacing } = hexSpacing(scene.gridSize, isFlatTop);
  const start = hexStartAngle(isFlatTop);
  const firstColumn = Math.max(0, Math.floor(camera.x / colSpacing) - 1);
  const lastColumn = Math.min(scene.width - 1, Math.ceil((camera.x + camera.width) / colSpacing) + 1);
  const firstRow = Math.max(0, Math.floor(camera.y / rowSpacing) - 1);
  const lastRow = Math.min(scene.height - 1, Math.ceil((camera.y + camera.height) / rowSpacing) + 1);
  for (let row = firstRow; row <= lastRow; row += 1) {
    for (let column = firstColumn; column <= lastColumn; column += 1) {
      const centre = hexCellCenter(column, row, colSpacing, rowSpacing, isFlatTop);
      traceHexPath(ctx, centre.x, centre.y, radius, start);
    }
  }
}

/**
 * Every piece to draw, in the order to draw them: those on the board now, and those leaving it. A piece
 * the board did not draw as the beat began, as one stepping out of stealth or out of the dark, shows
 * nothing of where it set out from: it comes in where it ends up rather than along its way there.
 */
function placePieces(paint: ReplayBoardPaint): PlacedPiece[] {
  const motionsOf = new Map<string, ReplayMotion[]>();
  for (const motion of paint.beat?.segment.motions ?? []) {
    const list = motionsOf.get(motion.targetId);
    if (list) list.push(motion);
    else motionsOf.set(motion.targetId, [motion]);
  }
  const localMs = paint.beat?.localMs ?? 0;
  const earlierOf = new Map((paint.before?.pieces ?? []).map((piece) => [piece.identifier, piece]));
  const placed: PlacedPiece[] = [];
  const present = new Set<string>();

  for (const piece of paint.scene.pieces) {
    present.add(piece.identifier);
    const earlier = earlierOf.get(piece.identifier) ?? null;
    const moves = motionsOf.get(piece.identifier);
    const motions = moves && !earlier ? moves.map(arrivingWhereItEnds) : moves;
    const state = motions ? replayPieceStateAt(motions, localMs) : STILL_PIECE;
    placed.push({ piece, state, earlier });
  }
  for (const piece of paint.before?.pieces ?? []) {
    if (present.has(piece.identifier)) continue;
    const motions = motionsOf.get(piece.identifier);
    if (!motions?.some((motion) => motion.kind === 'depart')) continue;
    placed.push({ piece, state: replayPieceStateAt(motions, localMs), earlier: piece });
  }

  return placed.sort(
    (a, b) =>
      (LAYER_OF_SHAPE[a.piece.shape] ?? 5) - (LAYER_OF_SHAPE[b.piece.shape] ?? 5) ||
      a.piece.z - b.piece.z ||
      a.piece.y - b.piece.y
  );
}

/** A move of a piece that was not drawn where it set out from, as an arrival where it ends, timed as the move. */
function arrivingWhereItEnds(motion: ReplayMotion): ReplayMotion {
  return motion.kind === 'path' ? { ...motion, kind: 'arrive', route: [] } : motion;
}

function positionOf(one: PlacedPiece): { x: number; y: number } {
  return one.state.position ?? { x: one.piece.x, y: one.piece.y };
}

function paintPiece(
  ctx: ReplayFrameCanvas,
  one: PlacedPiece,
  grid: number,
  gridType: number,
  assets: ReplayFrameAssets,
  scale: number,
  effects: FigureEffects | null
): void {
  const { state } = one;
  if (state.alpha <= 0.001 || state.scaleX <= 0.001) return;
  const piece = state.showsBefore && one.earlier ? one.earlier : one.piece;
  const at = positionOf(one);
  const size = footprintOf(piece, grid);
  const picture = assets.imageOf(piece.imageIdentifier);
  const height =
    piece.shape === ReplayPieceShape.Card && picture ? (size.width * picture.height) / picture.width : size.height;

  ctx.save();
  ctx.globalAlpha *= state.alpha;
  ctx.translate(at.x + size.width / 2 + state.shakeX * grid, at.y + size.height / 2 - state.lift * grid);
  ctx.rotate((((state.rotate ?? piece.rotate) + state.shakeAngle) * Math.PI) / 180);
  ctx.scale(state.scale * state.scaleX, state.scale);

  const left = -size.width / 2;
  const top = -size.height / 2;
  switch (piece.shape) {
    case ReplayPieceShape.Figure:
      paintFigure(
        ctx,
        picture,
        left,
        top,
        size.width,
        size.height,
        scale,
        piece.opacity,
        effects && { ...effects, code: piece.pictureEffects }
      );
      break;
    case ReplayPieceShape.Card:
      paintCard(ctx, piece, picture, left, top, size.width, height, grid);
      break;
    case ReplayPieceShape.Die:
      paintDie(ctx, piece, picture, left, top, size.width, size.height);
      break;
    case ReplayPieceShape.Coin:
      paintCoin(ctx, picture, left, top, size.width, size.height);
      break;
    case ReplayPieceShape.Terrain:
      paintTerrain(
        ctx,
        piece,
        picture,
        assets.imageOf(piece.sideImageIdentifier),
        left,
        top,
        size.width,
        size.height,
        grid,
        gridType,
        scale
      );
      break;
    case ReplayPieceShape.Light:
      paintLight(ctx, piece, picture, grid);
      break;
    case ReplayPieceShape.Mask:
      paintMask(ctx, piece, picture, left, top, size.width, size.height, grid, gridType);
      break;
    case ReplayPieceShape.Note:
      paintNote(ctx, piece, left, top, size.width, size.height, grid);
      break;
  }
  ctx.restore();
}

/** A soft ring round the feet of whoever is speaking, breathing as they talk. */
function paintHighlight(
  ctx: ReplayFrameCanvas,
  placed: readonly PlacedPiece[],
  grid: number,
  highlight: NonNullable<ReplayBoardPaint['highlight']>
): void {
  const one = placed.find((candidate) => candidate.piece.identifier === highlight.identifier);
  if (!one) return;
  const at = positionOf(one);
  const size = footprintOf(one.piece, grid);
  const appear = easeInOut(Math.min(1, highlight.localMs / 400));
  const breath = 0.75 + 0.25 * Math.sin(highlight.localMs / 260);
  ctx.save();
  ctx.globalAlpha *= appear * breath;
  ctx.strokeStyle = highlight.color || '#ffffff';
  ctx.lineWidth = grid * 0.08;
  ctx.shadowColor = highlight.color || '#ffffff';
  ctx.shadowBlur = onScreen(ctx, grid * 0.4);
  ctx.beginPath();
  ctx.ellipse(
    at.x + size.width / 2,
    at.y + size.height * 0.9,
    size.width * 0.62,
    size.height * 0.22,
    0,
    0,
    Math.PI * 2
  );
  ctx.stroke();
  ctx.restore();
}

/** A name set under a piece, white on a dark outline so it reads on any table. */
function paintLabel(
  ctx: ReplayFrameCanvas,
  text: string,
  x: number,
  y: number,
  type: Pick<ReplayBoardPaint, 'labelSize' | 'fontFamily'>,
  alpha: number
): void {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = `700 ${type.labelSize}px ${type.fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
  ctx.lineWidth = Math.max(3, type.labelSize * 0.22);
  ctx.strokeText(text, x, y);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, x, y);
  ctx.restore();
}

type ScreenOf = (identifier: string) => { centre: { x: number; y: number }; top: { x: number; y: number } } | null;

function paintBeams(
  ctx: ReplayFrameCanvas,
  segment: ReplayBoardSegment,
  localMs: number,
  where: ScreenOf,
  cell: number
): void {
  for (const beam of segment.beams) {
    const elapsed = localMs - beam.startMs;
    if (elapsed < 0 || elapsed > BEAM_MS) continue;
    const from = where(beam.fromId);
    if (!from) continue;
    const reach = easeInOut(Math.min(1, elapsed / 400));
    const fade = elapsed > BEAM_MS - 300 ? (BEAM_MS - elapsed) / 300 : 1;
    ctx.save();
    ctx.globalAlpha *= fade;
    ctx.strokeStyle = '#ffd166';
    ctx.shadowColor = '#ffb703';
    ctx.shadowBlur = cell * 0.5;
    ctx.lineWidth = Math.max(4, cell * 0.12);
    ctx.lineCap = 'round';
    for (const id of beam.toIds) {
      const to = where(id);
      if (!to) continue;
      ctx.beginPath();
      ctx.moveTo(from.centre.x, from.centre.y);
      ctx.lineTo(
        from.centre.x + (to.centre.x - from.centre.x) * reach,
        from.centre.y + (to.centre.y - from.centre.y) * reach
      );
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** A change of value rising over its piece: the difference large, what it came to small beneath. */
function paintPops(
  ctx: ReplayFrameCanvas,
  segment: ReplayBoardSegment,
  localMs: number,
  where: ScreenOf,
  size: number,
  fontFamily: string
): void {
  for (const pop of segment.pops) {
    const elapsed = localMs - pop.startMs;
    if (elapsed < 0 || elapsed > POP_MS) continue;
    const anchor = where(pop.targetId);
    if (!anchor) continue;
    const grow = elapsed < 180 ? 0.6 + (elapsed / 180) * 0.5 : elapsed < 300 ? 1.1 - ((elapsed - 180) / 120) * 0.1 : 1;
    const rise = easeInOut(elapsed / POP_MS) * size * 1.2;
    const fade = elapsed > POP_MS - 400 ? (POP_MS - elapsed) / 400 : 1;
    const x = anchor.top.x;
    const y = anchor.top.y - size * 0.4 - rise;
    const delta = `${pop.delta > 0 ? '+' : ''}${pop.delta}`;

    ctx.save();
    ctx.globalAlpha *= fade;
    ctx.translate(x, y);
    ctx.scale(grow, grow);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.font = `900 ${size}px ${fontFamily}`;
    ctx.lineWidth = size * 0.16;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
    ctx.strokeText(delta, 0, 0);
    ctx.fillStyle = pop.delta < 0 ? '#ff6b6b' : '#6bff9e';
    ctx.fillText(delta, 0, 0);
    const detail = `${pop.label} ${pop.value}`.trim();
    ctx.font = `700 ${size * 0.45}px ${fontFamily}`;
    ctx.lineWidth = size * 0.1;
    ctx.strokeText(detail, 0, size * 0.55);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(detail, 0, size * 0.55);
    ctx.restore();
  }
}
