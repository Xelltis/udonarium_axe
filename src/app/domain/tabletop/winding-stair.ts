import { bundledMapModelName } from '@axe/core/storage/bundled-models';
import type { DrawnBlock } from '@axe/domain/tabletop/drawn-block';

/** The stair that winds round a post, by the name of its model. */
export const SPIRAL_STAIR = 'prop_spiralStair';

/** How many treads it has from one floor up to the next, once round, the last of them level with that. */
const TREADS = 16;
/** How thick what hangs over whoever walks under a tread is, as a share of how high the stair goes. */
const TREAD_THICK = 0.15;
/** How far its post is from the middle of it, as a share of how wide the stair is. */
const POST_SHARE = 0.05;

type Winding = Pick<
  DrawnBlock,
  'altitude' | 'depth' | 'height' | 'location' | 'modelIdentifier' | 'modelTurn' | 'posZ' | 'rotate' | 'width'
>;

/** Whether a block is a stair that winds round a post, each tread of it stood on as high as it is. */
export function windsUp({ modelIdentifier }: Pick<DrawnBlock, 'modelIdentifier'>): boolean {
  return !!modelIdentifier && (bundledMapModelName(modelIdentifier) ?? modelIdentifier) === SPIRAL_STAIR;
}

/**
 * Where a point of the table lies about the post of a stair: how far from it, as a share of its width, and how far
 * round it, of once round, from where it is come onto.
 */
function aboutPost(
  { location, width, depth, rotate, modelTurn }: Winding,
  cellPx: number,
  x: number,
  y: number
): { readonly far: number; readonly round: number } {
  const wide = Math.max(1, width * cellPx);
  const [dx, dy] = [x - (location.x + wide / 2), y - (location.y + (depth * cellPx) / 2)];
  // It is come onto from the side its model faces, which is the south as made, and goes up clockwise as looked down on.
  const from = 90 + rotate + Number(modelTurn || 0);
  const round = (((Math.atan2(dy, dx) * 180) / Math.PI - from) / 360) % 1;
  return { far: Math.hypot(dx, dy) / wide, round: round < 0 ? round + 1 : round };
}

/** How high the tread under a point of a stair that winds is over the foot of the stair, in table pixels. */
export function treadHeightPxAt(stair: Winding, cellPx: number, x: number, y: number): number {
  const tread = Math.round(aboutPost(stair, cellPx, x, y).round * TREADS) || TREADS;
  return (tread / TREADS) * stair.height * cellPx;
}

/** How thick the treads of a stair that winds are, in table pixels. */
export function treadThickPx({ height }: Pick<Winding, 'height'>, cellPx: number): number {
  return height * cellPx * TREAD_THICK;
}

/** Whether a point lies in the post of a stair that winds, where nobody stands. */
export function isInPost(stair: Winding, cellPx: number, x: number, y: number): boolean {
  return aboutPost(stair, cellPx, x, y).far <= POST_SHARE;
}
