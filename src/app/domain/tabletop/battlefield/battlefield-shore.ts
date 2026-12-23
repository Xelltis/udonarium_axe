import type { BattlefieldBoard } from '@axe/domain/tabletop/battlefield/battlefield-board';
import type { BattlefieldGroundId } from '@axe/domain/tabletop/battlefield/battlefield-ground';
import type { BattlefieldAmount } from '@axe/domain/tabletop/battlefield/battlefield-request';
import { shareOfCells } from '@axe/domain/tabletop/battlefield/battlefield-shares';
import type { Side } from '@axe/domain/tabletop/cell-steps';
import { FIELD_ATMOSPHERES, type FieldAtmosphere } from '@axe/domain/tabletop/field/field-atmosphere';
import { raisedAt, raiseGround, RAMPS } from '@axe/domain/tabletop/field/field-layout';
import { makeValueNoise, warpedFbm } from '@axe/domain/tabletop/field/field-noise';
import type { MapPoint } from '@axe/domain/tabletop/map-blocks';

/** The ground of a shore from the bottom of the sea up, in the order the field's coast lays its bands. */
const SHORE_BANDS = ['sea', 'shallows', 'sand', 'plain'] as const satisfies readonly BattlefieldGroundId[];

/** How much of what a coast is given lies under deep water, and how much under any. The rest is sand. */
const SEA_SHARE = 0.52;
const WATER_SHARE = 0.74;

/** How much of the lie of a shore is the slope to the sea rather than the noise its inlets come of. */
const SHORE_GRADIENT = 0.86;

/** How wide the bays of a shore are, as a share of the board, and at the narrowest in cells. */
const BAY_SHARE = 0.3;
const LEAST_BAY = 6;

/** The side of the board the sea lies on for each of the slopes the field tilts its ground by. */
const RAMP_SIDES: readonly Side[] = ['w', 'e', 'n', 's'];

/**
 * Lays the sea along one side of a bare board, then its shallows, then the sand, in that order from the
 * side inland, by the field's own way of raising the ground of a coast; the side the sea lies on is
 * told back. Water the noise left inland and land it cut off are taken away, so there is one sea.
 */
export function layShore(board: BattlefieldBoard, amount: BattlefieldAmount, seed: number, rng: () => number): Side {
  const share = shareOfCells('coast', amount);
  const coast = FIELD_ATMOSPHERES.coast;
  const upTo = [share * SEA_SHARE, share * WATER_SHARE, share, 1];
  const shore: FieldAtmosphere = {
    ...coast,
    gradient: SHORE_GRADIENT,
    bands: coast.bands.map((band, at) => ({ ...band, upTo: upTo[at] })),
  };
  const land = makeValueNoise(seed);
  const drift = makeValueNoise(seed + 4409);
  const damp = makeValueNoise(seed + 2237);
  const side = Math.floor(rng() * RAMPS.length);
  const bay = Math.max(LEAST_BAY, board.width * BAY_SHARE);
  const bands = new Uint8Array(board.cells);
  raiseGround(shore, bands, board.width, board.height, (x, y) =>
    raisedAt(shore, x, y, board.width, board.height, bay, land, drift, damp, RAMPS[side])
  );
  bands.forEach((band, index) => board.lay(index, SHORE_BANDS[band]));
  tidyShore(board);
  return RAMP_SIDES[side];
}

/**
 * Leaves one sea and one land beside it, and lays shallows between deep water and land and sand
 * between shallows and land.
 */
function tidyShore(board: BattlefieldBoard): void {
  for (const puddle of board.stretchesOf(board.maskOf('sea', 'shallows')).slice(1)) {
    for (const index of puddle) board.lay(index, 'plain');
  }
  for (const islet of board.stretchesOf(board.maskOf('sand', 'plain')).slice(1)) {
    for (const index of islet) board.lay(index, 'shallows');
  }
  edgeWith(board, 'sea', ['sand', 'plain'], 'shallows');
  edgeWith(board, 'plain', ['sea', 'shallows'], 'sand');
}

/** Lays `edging` over every cell of a kind that lies next to any of the others. */
function edgeWith(
  board: BattlefieldBoard,
  ground: BattlefieldGroundId,
  beside: readonly BattlefieldGroundId[],
  edging: BattlefieldGroundId
): void {
  const others = new Set(beside);
  const edges: number[] = [];
  for (let index = 0; index < board.cells; index++) {
    if (board.at(index) === ground && board.aroundOf(index).some((next) => board.isAny(next, others)))
      edges.push(index);
  }
  for (const index of edges) board.lay(index, edging);
}

/** How far the noise pulls the shore of a lake off a round one. */
const LAKE_RAGGED = 0.9;

/**
 * Lays a lake on the plain about the middle of the board, deep in the middle and shallow round its
 * shore, clear of the edges so that there is a way round it on both hands.
 */
export function layLake(board: BattlefieldBoard, amount: BattlefieldAmount, seed: number, rng: () => number): void {
  const wanted = Math.round(shareOfCells('lake', amount) * board.cells);
  const noise = makeValueNoise(seed + 5501);
  const drift = makeValueNoise(seed + 6607);
  const middle: MapPoint = {
    x: board.width * (0.38 + rng() * 0.24),
    y: board.height * (0.38 + rng() * 0.24),
  };
  const reach = { x: board.width / 2, y: board.height / 2 };
  const spots: { index: number; far: number }[] = [];
  for (let index = 0; index < board.cells; index++) {
    const { x, y } = board.point(index);
    if (board.at(index) !== 'plain' || !isClear(board, index)) continue;
    const round = Math.hypot((x - middle.x) / reach.x, (y - middle.y) / reach.y);
    const ragged = warpedFbm(noise, drift, x / 6, y / 6, 2, 0.6) - 0.5;
    spots.push({ index, far: round + ragged * LAKE_RAGGED });
  }
  spots.sort((left, right) => left.far - right.far);
  for (const { index } of spots.slice(0, wanted)) board.lay(index, 'lake');
  for (const pond of board.stretchesOf(board.maskOf('lake')).slice(1)) {
    for (const index of pond) board.lay(index, 'plain');
  }
  const dry = board.maskOf('lake', 'shallows', 'sea').map((wet) => 1 - wet);
  for (const islet of board.stretchesOf(dry).slice(1)) {
    if (!islet.every((index) => board.at(index) === 'plain' && board.isSpare(index))) continue;
    for (const index of islet) board.lay(index, 'lake');
  }
  edgeWith(board, 'lake', ['plain', 'sand', 'street'], 'shallows');
}

/** Whether a cell lies clear of the edges of the board, of what is set aside and of anything built. */
function isClear(board: BattlefieldBoard, index: number): boolean {
  const { x, y } = board.point(index);
  if (x < 2 || y < 2 || x >= board.width - 2 || y >= board.height - 2) return false;
  if (!board.isSpare(index)) return false;
  return board.aroundOf(index).every((next) => board.isSpare(next) && NATURAL.has(board.at(next)));
}

const NATURAL: ReadonlySet<BattlefieldGroundId> = new Set(['plain', 'lake', 'shallows', 'sand']);
