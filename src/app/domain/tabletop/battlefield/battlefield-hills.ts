import type { BattlefieldBoard } from '@axe/domain/tabletop/battlefield/battlefield-board';
import type { BattlefieldClimateId } from '@axe/domain/tabletop/battlefield/battlefield-climate';
import type { BattlefieldGroundId } from '@axe/domain/tabletop/battlefield/battlefield-ground';
import type { BattlefieldAmount } from '@axe/domain/tabletop/battlefield/battlefield-request';
import { shareOfCells } from '@axe/domain/tabletop/battlefield/battlefield-shares';
import { SHORE_RISE_CELLS } from '@axe/domain/tabletop/field/field-layout';
import { makeValueNoise, warpedFbm } from '@axe/domain/tabletop/field/field-noise';
import type { MapPoint, MapRect } from '@axe/domain/tabletop/map-blocks';

/** The raised kinds of ground from the lowest up, each a step over the one before. */
const RAISED = ['hill', 'mountain', 'peak'] as const satisfies readonly BattlefieldGroundId[];

/** How far across a mass of mountains is, in cells to the fold of its noise. */
const MASS = 8.5;
/** How strongly the mountains gather over and under a fort, which leaves it the only way between them. */
const PASS = 0.55;
/** How much of what is raised is let be bare rock and not only hill, and how much of it a peak. */
const ROCK_SHARE = 0.78;
const PEAK_SHARE = 0.5;
/** The smallest rise left standing, in cells. */
const LEAST_RISE = 5;

/**
 * Raises mountains on the plain in masses: rock in the heart of each with peaks where it stands highest,
 * and a skirt of hills round it. Round a fort they gather to its north and south, so that it holds the
 * pass between them.
 */
export function layMountains(
  board: BattlefieldBoard,
  amount: BattlefieldAmount,
  fort: MapRect | null,
  seed: number
): void {
  const wanted = Math.round(shareOfCells('mountain', amount) * board.cells);
  if (wanted === 0) return;
  const noise = makeValueNoise(seed + 7151);
  const drift = makeValueNoise(seed + 8171);
  const spots: { index: number; high: number }[] = [];
  for (let index = 0; index < board.cells; index++) {
    if (board.at(index) !== 'plain' || !board.isSpare(index)) continue;
    if (board.aroundOf(index).some((next) => !board.isSpare(next) || !COUNTRY.has(board.at(next)))) continue;
    const { x, y } = board.point(index);
    const high = warpedFbm(noise, drift, x / MASS, y / MASS, 2, 0.6) + (fort ? passAt({ x, y }, fort) * PASS : 0);
    spots.push({ index, high });
  }
  spots.sort((left, right) => right.high - left.high);
  const raised = spots.slice(0, wanted);
  raised.forEach(({ index }, at) => {
    const share = at / raised.length;
    board.lay(index, share < PEAK_SHARE ? 'peak' : share < ROCK_SHARE ? 'mountain' : 'hill');
  });
  for (const rise of board.stretchesOf(board.maskOf(...RAISED))) {
    if (rise.length < LEAST_RISE) for (const index of rise) board.lay(index, 'plain');
  }
  settleSlopes(board);
}

/** What the ground beside a mountain may be: open country, not something built. */
const COUNTRY: ReadonlySet<BattlefieldGroundId> = new Set(['plain', 'sand', ...RAISED]);

/** How far a point lies in the band north and south of a fort the mountains gather in, from none to wholly. */
function passAt({ x, y }: MapPoint, fort: MapRect): number {
  const beside = y >= fort.y - 1 && y < fort.y + fort.h + 1;
  if (beside) return 0;
  const off = (x - fort.x - fort.w / 2) / (fort.w * 0.75);
  return Math.exp(-off * off);
}

const WET: ReadonlySet<BattlefieldGroundId> = new Set(['shallows', 'river', 'lake', 'sea']);

/**
 * Settles what is raised so that it goes up a step at a time: no ground stands more than one step over
 * the lowest beside it, plain and road being the lowest, and none of it stands at the water. A mountain
 * so has a hill at its foot all the way round, and a peak rock on every side; and a road cut through
 * them has slopes on either hand.
 */
export function settleSlopes(board: BattlefieldBoard): void {
  const ranks = new Int8Array(board.cells);
  const raised: number[] = [];
  for (let index = 0; index < board.cells; index++) {
    const rank = (RAISED as readonly BattlefieldGroundId[]).indexOf(board.at(index)) + 1;
    ranks[index] = rank > 0 ? rank : board.isAny(index, WET) ? -1 : 0;
    if (rank > 0) raised.push(index);
  }
  lowerTo(board, raised, ranks, 1);
  for (const index of raised) board.lay(index, ranks[index] > 0 ? RAISED[ranks[index] - 1] : 'plain');
}

/** Lowers the values of cells until none is more than a step over the least beside it. */
function lowerTo(
  board: BattlefieldBoard,
  cells: readonly number[],
  values: { [at: number]: number },
  step: number
): void {
  let settled = false;
  while (!settled) {
    settled = true;
    for (const index of cells) {
      let least = Infinity;
      for (const next of board.aroundOf(index)) least = Math.min(least, values[next]);
      if (values[index] <= least + step) continue;
      values[index] = least + step;
      settled = false;
    }
  }
}

type Beds = Readonly<Partial<Record<BattlefieldGroundId, number>>>;

/** How far each kind of water's bed lies under the board, in cells. The water itself stands at the board. */
const BEDS: Beds = { shallows: -0.25, river: -0.45, lake: -0.8, sea: -0.8 };
/** The same where lava runs in place of fresh water, which is all there is to see of its bed, its rim set hard. */
const LAVA_BEDS: Beds = { river: -0.2, lake: -0.2, sea: -0.8 };

/** The most the ground may rise from a cell to the next and still be walked up, in cells. */
const WALKED_STEP = 1;
/** The most the ground may stand at the edge of the board, over the land there would be beyond it, in cells. */
const EDGE_STEP = 0.5;
/**
 * How high the ground of each raised kind lies, as a share of `relief`: hills a gentle rise, the rock round
 * a mountain and the ground it stands on twice that. The mountain itself rises from there.
 */
const RISES = [0, 0.25, 0.5, 0.5];

/**
 * How high each cell of a laid out board stands, in cells over the board: the plain on the board, or a
 * little over it where there is water, which stands at the board; hills, rock and the ground under a
 * mountain by their shares of `relief` over it, but nothing more than a step a piece walks up over what
 * lies beside it, nor standing up from the edge of the board like a wall.
 */
export function levelsOf(
  board: BattlefieldBoard,
  relief: number,
  climate: BattlefieldClimateId
): { levels: Float64Array; land: number } {
  const beds = climate === 'volcano' ? LAVA_BEDS : BEDS;
  const wet = board.maskOf(...WET).some((cell) => cell === 1);
  const land = wet ? SHORE_RISE_CELLS : 0;
  const levels = new Float64Array(board.cells);
  const raised: number[] = [];
  for (let index = 0; index < board.cells; index++) {
    const ground = board.at(index);
    const rank = (RAISED as readonly BattlefieldGroundId[]).indexOf(ground) + 1;
    levels[index] = land + (beds[ground] === undefined ? 0 : beds[ground] - land) + RISES[rank] * relief;
    if (rank === 0) continue;
    raised.push(index);
    const { x, y } = board.point(index);
    const atEdge = x === 0 || y === 0 || x === board.width - 1 || y === board.height - 1;
    if (atEdge) levels[index] = Math.min(levels[index], land + EDGE_STEP);
  }
  lowerTo(board, raised, levels, WALKED_STEP);
  return { levels, land };
}
