import type { Matrix3D } from '@axe/core/transform/matrix-3d';
import { drawnScaleAt, pageOfTablePoint, TablePoint } from '@axe/domain/tabletop/camera/table-camera';
import { PickTarget } from '@axe/domain/tabletop/pick/pick-index';
import type { Solid } from '@axe/domain/tabletop/solid/solid';
import { solidSamplePoints } from '@axe/domain/tabletop/solid/solid-points';
import { lyingPlaceOfOwners } from '@axe/domain/tabletop/world/lying-order';
import { TableWorldCoin } from '@axe/domain/tabletop/world/table-coins';
import { EyeAxes, pointOnFace, spriteBoxCorners, TableWorldSprite } from '@axe/domain/tabletop/world/table-sprites';

/** The part a coin is drawn as, among the parts a piece's boxes are named by. */
export const COIN_PART = 'coin';

/** How many points round a coin's rim its box is drawn round. */
const RIM_POINTS = 32;

/** A box on the page, in page pixels from its top left corner. */
export interface PageBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** A point of the page, in page pixels. */
export interface PagePoint {
  readonly x: number;
  readonly y: number;
}

/** A part of a piece as it is drawn on the page. */
export interface PagePart extends PageBox {
  /** How many page pixels a table pixel across its middle is drawn as, facing the eye. */
  readonly scale: number;
  /**
   * For a part drawn with one sprite, where its corners are drawn, round from its top left as a
   * picture on it is read.
   */
  readonly corners?: readonly [PagePoint, PagePoint, PagePoint, PagePoint];
  /** For a part drawn with one sprite, how large it is on the table, in table pixels across and down. */
  readonly size?: { readonly width: number; readonly height: number };
  /**
   * For a part whose box is larger than where it is drawn, as a sphere's is, the outline round where
   * it is drawn, in page pixels, which what is put over the box is cut to.
   */
  readonly outline?: readonly PagePoint[];
}

/** A piece as it is drawn on the page: the box round all of it, and its parts by name. */
export interface PiecePageBoxes {
  readonly whole: PageBox;
  readonly parts: ReadonlyMap<string, PagePart>;
  /** How near the eye its nearest point is drawn: of two pieces, the nearer is drawn over the other. */
  readonly nearness: number;
  /**
   * For a piece drawn only with sprites lying flat on a face, as a card, the place of the last of them
   * drawn in the order the canvas draws such sprites in, one over another.
   */
  readonly lyingPlace?: number;
  /**
   * For a piece drawn only with sprites lying flat on the floor, on the ground, as a range or a card
   * on the floor, or a block lying flat on the ground, as a floor tile: that it lies on the ground,
   * under everything standing on the floor, however far it reaches.
   */
  readonly onGround?: true;
  /**
   * For a sheet laid on the floor under everything on it, as a picture laid on the floor, its place
   * among such sheets: drawn under every other piece, those lying on the ground among them, and over
   * the sheets with a lower place.
   */
  readonly beneath?: number;
}

/** How far off the ground under it a sprite lying flat may lie and still lie on the ground, in table pixels. */
const ON_GROUND_PX = 4;

/**
 * Whether a sprite lies flat on the ground: lying on a face that is level, as the floor is, within a
 * little of the ground under its middle, or following the raised ground as little off it.
 */
function liesOnGround(sprite: TableWorldSprite, groundAt?: (x: number, y: number) => number): boolean {
  if (sprite.order === undefined || sprite.facing === 'eye') return false;
  if (sprite.drapes) return sprite.drapes.liftPx <= ON_GROUND_PX;
  if (Math.abs(sprite.facing.across.z) > 0.5 || Math.abs(sprite.facing.down.z) > 0.5) return false;
  const ground = groundAt?.(sprite.centre.x, sprite.centre.y) ?? 0;
  return Math.abs(sprite.centre.z - ground) <= ON_GROUND_PX;
}

/** The name of the part of a piece a sprite draws, as its identifier names it after its `#`. */
export function partOf(sprite: TableWorldSprite): string {
  return sprite.id.slice(sprite.id.lastIndexOf('#') + 1);
}

function boxRound(points: readonly { x: number; y: number }[]): PageBox {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const point of points) {
    left = Math.min(left, point.x);
    top = Math.min(top, point.y);
    right = Math.max(right, point.x);
    bottom = Math.max(bottom, point.y);
  }
  return { left, top, width: right - left, height: bottom - top };
}

function nearnessOf(scene: Matrix3D, point: TablePoint): number {
  return point.x * scene.m13 + point.y * scene.m23 + point.z * scene.m33 + scene.m43;
}

/** How many page pixels a table pixel at a point, running along the eye's right, is drawn as. */
function scaleAt(scene: Matrix3D, eye: EyeAxes, point: TablePoint): number {
  const from = pageOfTablePoint(scene, point.x, point.y, point.z);
  const to = pageOfTablePoint(scene, point.x + eye.right.x, point.y + eye.right.y, point.z + eye.right.z);
  return Math.hypot(to.x - from.x, to.y - from.y);
}

/** The points a part of a piece is drawn round, gathered from its sprites, and its size where it has one sprite. */
interface GatheredPart {
  readonly points: TablePoint[];
  readonly middle: TablePoint;
  sprites: number;
  readonly size: { readonly width: number; readonly height: number } | null;
}

/** How many points along each side of its box a sprite lying over the raised ground is boxed round by. */
const DRAPED_SIDE_POINTS = 16;

/**
 * The corners and the rim of a sprite lying over the raised ground, as `groundAt` tells how high the
 * ground stands at a point: the corners first, in the order its own corners go round.
 */
function drapedPoints(
  sprite: TableWorldSprite,
  eye: EyeAxes,
  liftPx: number,
  groundAt: (x: number, y: number) => number
): TablePoint[] {
  const over = (x: number, y: number): TablePoint => ({ x, y, z: groundAt(x, y) + liftPx });
  const corners = spriteBoxCorners(sprite, eye).map((corner) => over(corner.x, corner.y));
  const rim: TablePoint[] = [];
  for (let side = 0; side < 4; side++) {
    const from = corners[side];
    const to = corners[(side + 1) % 4];
    for (let i = 1; i < DRAPED_SIDE_POINTS; i++) {
      const share = i / DRAPED_SIDE_POINTS;
      rim.push(over(from.x + (to.x - from.x) * share, from.y + (to.y - from.y) * share));
    }
  }
  return [...corners, ...rim];
}

/**
 * What a piece's boxes were last worked out from, and the boxes: kept by whoever works the boxes out
 * again and again through one camera over one ground, so that a piece whose sprites and coins are the
 * very same as before is handed back the very same boxes.
 */
export interface KeptPieceBoxes {
  readonly sprites: readonly TableWorldSprite[];
  readonly coins: readonly TableWorldCoin[];
  readonly lyingPlace: number | undefined;
  readonly boxes: PiecePageBoxes;
}

/** The sprites and coins one piece is drawn with. */
interface PieceDrawn {
  readonly sprites: TableWorldSprite[];
  readonly coins: TableWorldCoin[];
}

/**
 * Where the pieces drawn on the table show on the page, through a matrix from `tableSceneMatrix`: for
 * each piece, the box round all of it and a box round each of its parts, a part made of more than one
 * sprite boxed whole. A coin is boxed round its rims, as the part `coin`. A sprite following the
 * raised ground is boxed round where it lies over it, as `groundAt` tells how high the ground stands
 * at a point, where given. Where `kept` is given, a piece drawn as it was when they were kept is
 * handed back its kept boxes, and `kept` is left with the boxes of the pieces drawn now.
 */
export function piecePageBoxes(
  sprites: readonly TableWorldSprite[],
  coins: readonly TableWorldCoin[],
  scene: Matrix3D,
  eye: EyeAxes,
  groundAt?: (x: number, y: number) => number,
  kept?: Map<string, KeptPieceBoxes>
): Map<string, PiecePageBoxes> {
  const drawn = new Map<string, PieceDrawn>();
  const drawnOf = (owner: string): PieceDrawn => {
    let piece = drawn.get(owner);
    if (!piece) drawn.set(owner, (piece = { sprites: [], coins: [] }));
    return piece;
  };
  for (const sprite of sprites) drawnOf(sprite.owner).sprites.push(sprite);
  for (const coin of coins) drawnOf(coin.id).coins.push(coin);
  const places = lyingPlaceOfOwners(sprites);
  const boxes = new Map<string, PiecePageBoxes>();
  for (const [owner, piece] of drawn) {
    const lyingPlace = places.get(owner);
    const was = kept?.get(owner);
    if (
      was &&
      was.lyingPlace === lyingPlace &&
      sameItems(was.sprites, piece.sprites) &&
      sameItems(was.coins, piece.coins)
    ) {
      boxes.set(owner, was.boxes);
      continue;
    }
    const box = pieceBoxes(piece, lyingPlace, scene, eye, groundAt);
    boxes.set(owner, box);
    kept?.set(owner, { sprites: piece.sprites, coins: piece.coins, lyingPlace, boxes: box });
  }
  if (kept) for (const owner of kept.keys()) if (!drawn.has(owner)) kept.delete(owner);
  return boxes;
}

function sameItems<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

/** The boxes of one piece, drawn with these sprites and coins, at this place among the pieces lying flat. */
function pieceBoxes(
  piece: PieceDrawn,
  lyingPlace: number | undefined,
  scene: Matrix3D,
  eye: EyeAxes,
  groundAt?: (x: number, y: number) => number
): PiecePageBoxes {
  const parts = new Map<string, GatheredPart>();
  const add = (
    part: string,
    points: TablePoint[],
    middle: TablePoint,
    sprites: number,
    size: GatheredPart['size'] = null
  ) => {
    const kept = parts.get(part);
    if (kept) {
      kept.points.push(...points);
      kept.sprites += sprites;
    } else parts.set(part, { points: [...points], middle, sprites, size });
  };
  let standing = false;
  let offGround = false;
  for (const sprite of piece.sprites) {
    if (sprite.order === undefined) standing = true;
    if (!liesOnGround(sprite, groundAt)) offGround = true;
    const corners =
      sprite.drapes && groundAt
        ? drapedPoints(sprite, eye, sprite.drapes.liftPx, groundAt)
        : spriteBoxCorners(sprite, eye);
    const size = sprite.box
      ? { width: sprite.box.width, height: sprite.box.height }
      : { width: sprite.widthPx, height: sprite.heightPx };
    add(partOf(sprite), corners, sprite.box ? middleOf(corners) : sprite.centre, 1, size);
  }
  for (const coin of piece.coins) {
    const rim: TablePoint[] = [];
    for (let i = 0; i < RIM_POINTS; i++) {
      const turn = (i / RIM_POINTS) * Math.PI * 2;
      const across = coin.x + Math.cos(turn) * coin.radiusPx;
      const down = coin.y + Math.sin(turn) * coin.radiusPx;
      rim.push(
        pointOnFace(coin.face, across, down, coin.base),
        pointOnFace(coin.face, across, down, coin.base + coin.thicknessPx)
      );
    }
    add(COIN_PART, rim, pointOnFace(coin.face, coin.x, coin.y, coin.base + coin.thicknessPx / 2), 0);
  }
  const onPage: { x: number; y: number }[] = [];
  let nearness = -Infinity;
  const pageParts = new Map<string, PagePart>();
  for (const [part, { points, middle, sprites, size }] of parts) {
    const projected = points.map((point) => pageOfTablePoint(scene, point.x, point.y, point.z));
    onPage.push(...projected);
    for (const point of points) nearness = Math.max(nearness, nearnessOf(scene, point));
    const box = { ...boxRound(projected), scale: scaleAt(scene, eye, middle) };
    if (sprites !== 1) pageParts.set(part, box);
    else {
      const [a, b, c, d] = projected.map((point) => ({ x: point.x, y: point.y }));
      pageParts.set(part, { ...box, corners: [a, b, c, d], ...(size ? { size } : {}) });
    }
  }
  const lying = standing ? undefined : lyingPlace;
  return {
    whole: boxRound(onPage),
    parts: pageParts,
    nearness,
    ...(lying === undefined ? {} : { lyingPlace: lying }),
    ...(lying === undefined || offGround ? {} : { onGround: true }),
  };
}

/**
 * The order the pieces are drawn over each other in on the page, from 1 for the one under all the
 * rest. Of two pieces, the nearer the eye is drawn over the other; but a piece lying on the ground,
 * as a range or a card on the floor, is drawn under every piece that does not, however near the eye
 * it reaches, as nothing standing on the floor is seen through the ground, and a block lying flat on
 * the ground, as a floor tile, under every sheet lying on it. Pieces drawn only lying flat, as cards
 * on the table, are drawn over each other in the order the canvas draws them in, wherever they
 * overlap and however near the eye the rest of them reaches, and are stacked so among the places
 * their nearness gives them, those on the ground among their own. A sheet laid on the floor beneath
 * everything, as a picture laid on the floor, is drawn under all of them, in the order of its place.
 */
export function drawnRanks(boxes: ReadonlyMap<string, PiecePageBoxes>): Map<string, number> {
  const order = [...boxes].sort(
    ([, a], [, b]) =>
      Number(a.beneath === undefined) - Number(b.beneath === undefined) ||
      (a.beneath !== undefined && b.beneath !== undefined ? a.beneath - b.beneath : 0) ||
      Number(!a.onGround) - Number(!b.onGround) ||
      (a.onGround ? Number(a.lyingPlace !== undefined) - Number(b.lyingPlace !== undefined) : 0) ||
      a.nearness - b.nearness
  );
  const ranks = new Map(order.map(([owner], rank) => [owner, rank + 1]));
  for (const onGround of [true, false]) {
    const lying = order.filter(([, piece]) => piece.lyingPlace !== undefined && !!piece.onGround === onGround);
    const slots = lying.map(([owner]) => ranks.get(owner)!);
    const byPlace = [...lying].sort(([, a], [, b]) => a.lyingPlace! - b.lyingPlace!);
    byPlace.forEach(([owner], index) => ranks.set(owner, slots[index]));
  }
  return ranks;
}

/** The part a block's top is boxed as, among the parts its boxes are named by. */
export const TOP_PART = 'top';

/**
 * Where the blocks are drawn on the page, from the shapes picking finds them by: for each, the box
 * round all of it, and its top as the part `top`, with its corners where its top has four. A block
 * whose top lies, at some corner of it, no higher off the ground under it than a sheet lying on the
 * ground does, as a floor tile, lies on the ground, as `groundAt` tells how high the ground stands
 * at a point, where given: a tile at the edge of raised ground is lifted by the ground within it,
 * whatever lies under a corner reaching past it. Where `kept` is given, a target boxed before is
 * handed back the boxes it was given then, none among them, and one boxed now is kept there.
 */
export function blockPageBoxes(
  targets: readonly PickTarget[],
  scene: Matrix3D,
  eye: EyeAxes,
  groundAt?: (x: number, y: number) => number,
  kept?: WeakMap<PickTarget, PiecePageBoxes | null>
): Map<string, PiecePageBoxes> {
  const boxes = new Map<string, PiecePageBoxes>();
  for (const target of targets) {
    let box = kept?.get(target);
    if (box === undefined) {
      box = blockBoxes(target, scene, eye, groundAt);
      kept?.set(target, box);
    }
    if (box) boxes.set(target.id, box);
  }
  return boxes;
}

/** The boxes of one block, from its target, or null for one with no top to box. */
function blockBoxes(
  target: PickTarget,
  scene: Matrix3D,
  eye: EyeAxes,
  groundAt?: (x: number, y: number) => number
): PiecePageBoxes | null {
  const solids = target.shapes.flatMap((shape) => (shape.kind === 'solid' ? [shape.solid] : []));
  if (solids.length) return solidPageBoxes(solids, scene, eye);
  const sheet = sheetPageBoxes(target, scene, eye);
  if (sheet) return sheet;
  const all: TablePoint[] = [];
  const tops: TablePoint[] = [];
  let flat = true;
  let lowCorner = false;
  for (const shape of target.shapes) {
    const onFace = shape.kind === 'on-face' ? shape : null;
    const prism = onFace ? onFace.shape : shape;
    if (prism.kind !== 'prism') continue;
    if (onFace || prism.roofAt) flat = false;
    const at = (x: number, y: number, z: number): TablePoint =>
      onFace ? pointOnFace(onFace.frame, x, y, z) : { x, y, z };
    for (const corner of prism.outline) {
      const top = at(corner.x, corner.y, prism.roofAt ? prism.roofAt(corner.x, corner.y) : prism.top);
      tops.push(top);
      all.push(top, at(corner.x, corner.y, prism.base));
      if (flat && prism.top - (groundAt?.(corner.x, corner.y) ?? 0) <= ON_GROUND_PX) lowCorner = true;
    }
  }
  const onGround = flat && lowCorner;
  if (!tops.length) return null;
  const onPage = (points: TablePoint[]) => points.map((point) => pageOfTablePoint(scene, point.x, point.y, point.z));
  const topOnPage = onPage(tops);
  const middle = {
    x: tops.reduce((sum, point) => sum + point.x, 0) / tops.length,
    y: tops.reduce((sum, point) => sum + point.y, 0) / tops.length,
    z: tops.reduce((sum, point) => sum + point.z, 0) / tops.length,
  };
  const top: PagePart = { ...boxRound(topOnPage), scale: scaleAt(scene, eye, middle) };
  const [a, b, c, d] = topOnPage.map((point) => ({ x: point.x, y: point.y }));
  return {
    whole: boxRound(onPage(all)),
    parts: new Map([[TOP_PART, tops.length === 4 ? { ...top, corners: [a, b, c, d] } : top]]),
    nearness: Math.max(...all.map((point) => nearnessOf(scene, point))),
    ...(onGround ? { onGround: true } : {}),
  };
}

/**
 * Where a sheet laid on the floor under everything on it, as a picture laid on the floor, is drawn on
 * the page, from the shape it is picked by, a quad lying on the floor or a sheet over the raised
 * ground: the box round its corners, as the whole and as its top with those corners and its size on
 * the table, beneath every other piece at its place in the target's order. Null for a target made of
 * anything else.
 */
function sheetPageBoxes(target: PickTarget, scene: Matrix3D, eye: EyeAxes): PiecePageBoxes | null {
  const [shape] = target.shapes;
  if (target.shapes.length !== 1 || (shape.kind !== 'quad' && shape.kind !== 'draped')) return null;
  const corners: TablePoint[] =
    shape.kind === 'quad'
      ? [...shape.corners]
      : [
          [shape.box.x, shape.box.y],
          [shape.box.x + shape.box.width, shape.box.y],
          [shape.box.x + shape.box.width, shape.box.y + shape.box.height],
          [shape.box.x, shape.box.y + shape.box.height],
        ].map(([x, y]) => ({ x, y, z: shape.heightAt(x, y) }));
  const onPage = corners.map((point) => pageOfTablePoint(scene, point.x, point.y, point.z));
  const middle = {
    x: corners.reduce((sum, point) => sum + point.x, 0) / corners.length,
    y: corners.reduce((sum, point) => sum + point.y, 0) / corners.length,
    z: corners.reduce((sum, point) => sum + point.z, 0) / corners.length,
  };
  const [a, b, c, d] = onPage.map((point) => ({ x: point.x, y: point.y }));
  const whole = boxRound(onPage);
  const size = {
    width: Math.hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y),
    height: Math.hypot(corners[3].x - corners[0].x, corners[3].y - corners[0].y),
  };
  return {
    whole,
    parts: new Map([[TOP_PART, { ...whole, scale: scaleAt(scene, eye, middle), corners: [a, b, c, d], size }]]),
    nearness: Math.max(...corners.map((point) => nearnessOf(scene, point))),
    onGround: true,
    beneath: target.order,
  };
}

/** The part a range standing up off the table is drawn as, among the parts a piece's boxes are named by. */
export const SOLID_PART = 'solid';

/**
 * Where solids are drawn on the page: the box round them, as the whole and as their one part, and
 * the outline round where they are drawn, which that part is cut to. They are put under everything
 * standing on the table, as a range lying on the ground is, since a piece is seen through them and
 * the pointer resting on it is for the piece. Only what lies in front of the eye is drawn on the page,
 * so the points behind it are left out; null where none is in front of it.
 */
function solidPageBoxes(solids: readonly Solid[], scene: Matrix3D, eye: EyeAxes): PiecePageBoxes | null {
  const points = solids
    .flatMap((solid) => solidSamplePoints(solid))
    .filter((point) => drawnScaleAt(scene, point.x, point.y, point.z) > 0);
  if (points.length === 0) return null;
  const onPage = points.map((point) => pageOfTablePoint(scene, point.x, point.y, point.z));
  const whole = boxRound(onPage);
  const middle = {
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
    z: points.reduce((sum, point) => sum + point.z, 0) / points.length,
  };
  return {
    whole,
    parts: new Map([[SOLID_PART, { ...whole, scale: scaleAt(scene, eye, middle), outline: convexHull(onPage) }]]),
    nearness: Math.max(...points.map((point) => nearnessOf(scene, point))),
    onGround: true,
  };
}

/**
 * The outline round where a block is drawn on the page, from the prisms picking finds it by, the corners
 * of their feet and tops run round: null for a block found by no prism, or with a corner behind the eye.
 */
export function blockOutlineOnPage(target: PickTarget, scene: Matrix3D): PagePoint[] | null {
  const corners: TablePoint[] = [];
  for (const shape of target.shapes) {
    const onFace = shape.kind === 'on-face' ? shape : null;
    const prism = onFace ? onFace.shape : shape;
    if (prism.kind !== 'prism') continue;
    const at = (x: number, y: number, z: number): TablePoint =>
      onFace ? pointOnFace(onFace.frame, x, y, z) : { x, y, z };
    for (const { x, y } of prism.outline) corners.push(at(x, y, prism.base), at(x, y, prism.top));
  }
  if (corners.length < 1 || corners.some(({ x, y, z }) => drawnScaleAt(scene, x, y, z) <= 0)) return null;
  return convexHull(corners.map(({ x, y, z }) => pageOfTablePoint(scene, x, y, z)));
}

/** The smallest convex outline round some points of the page, running round them. */
export function convexHull(points: readonly PagePoint[]): PagePoint[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length < 3) return sorted;
  const cross = (o: PagePoint, a: PagePoint, b: PagePoint) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: PagePoint[] = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop();
    lower.push(point);
  }
  const upper: PagePoint[] = [];
  for (const point of [...sorted].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop();
    upper.push(point);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/**
 * The CSS `matrix3d` that draws a box of an element, of the size given and with its origin at its
 * top left, onto four corners of the page, round from its top left: the perspective of a flat thing
 * drawn in 3D, so the element lies exactly where that thing is drawn.
 */
export function quadMatrix(
  width: number,
  height: number,
  corners: readonly [PagePoint, PagePoint, PagePoint, PagePoint]
): number[] | null {
  if (!(width > 0) || !(height > 0)) return null;
  const [p0, p1, p2, p3] = corners;
  const dx1 = p1.x - p2.x;
  const dx2 = p3.x - p2.x;
  const dy1 = p1.y - p2.y;
  const dy2 = p3.y - p2.y;
  const sx = p0.x - p1.x + p2.x - p3.x;
  const sy = p0.y - p1.y + p2.y - p3.y;
  const den = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(den) < 1e-9) return null;
  const g = (sx * dy2 - dx2 * sy) / den;
  const h = (dx1 * sy - sx * dy1) / den;
  const a = p1.x - p0.x + g * p1.x;
  const b = p3.x - p0.x + h * p3.x;
  const c = p0.x;
  const d = p1.y - p0.y + g * p1.y;
  const e = p3.y - p0.y + h * p3.y;
  const f = p0.y;
  return [a / width, d / width, 0, g / width, b / height, e / height, 0, h / height, 0, 0, 1, 0, c, f, 0, 1];
}

/**
 * The box on the page round points of a part drawn with one sprite, given in the part's own pixels off
 * its top left, as it is drawn: the outline of the cells a pedestal stands on, which reaches past the
 * pedestal's own box on a hex grid. Null for a part drawn otherwise, or for no points.
 */
export function partOutlineBox(part: PagePart, points: readonly PagePoint[]): PageBox | null {
  if (!part.corners || !part.size || points.length < 1) return null;
  const m = quadMatrix(part.size.width, part.size.height, part.corners);
  if (!m) return null;
  return boxRound(
    points.map(({ x, y }) => {
      const w = m[3] * x + m[7] * y + m[15];
      return { x: (m[0] * x + m[4] * y + m[12]) / w, y: (m[1] * x + m[5] * y + m[13]) / w };
    })
  );
}

/**
 * How far past all that is known of where a piece is drawn some of it may still reach: as far as the
 * piece is large, as the handles round its pedestal do, and some pixels more, as a label by a point
 * an element is put on does.
 */
const FAR_OFF = { pieceTimes: 1, pagePx: 160 } as const;

/**
 * Whether all a piece draws on the page lies so far off the view that nothing of it can be seen: its
 * box and the points of the page round what else of it is drawn, beyond one side of the view by as
 * much as the piece is large and some pixels more. Never for a box or a point not worked out to a
 * number.
 */
export function lyingFarOff(whole: PageBox, points: readonly PagePoint[], view: PageBox): boolean {
  const corners = [
    { x: whole.left, y: whole.top },
    { x: whole.left + whole.width, y: whole.top + whole.height },
  ];
  const extent = boxRound([...corners, ...points]);
  const margin = Math.max(whole.width, whole.height) * FAR_OFF.pieceTimes + FAR_OFF.pagePx;
  const sides = [extent.left, extent.top, extent.width, extent.height, margin];
  if (!sides.every(Number.isFinite)) return false;
  return (
    extent.left > view.left + view.width + margin ||
    extent.left + extent.width < view.left - margin ||
    extent.top > view.top + view.height + margin ||
    extent.top + extent.height < view.top - margin
  );
}

/** The middle of four corners. */
function middleOf(corners: readonly TablePoint[]): TablePoint {
  const sum = corners.reduce((total, point) => ({ x: total.x + point.x, y: total.y + point.y, z: total.z + point.z }), {
    x: 0,
    y: 0,
    z: 0,
  });
  return { x: sum.x / corners.length, y: sum.y / corners.length, z: sum.z / corners.length };
}
