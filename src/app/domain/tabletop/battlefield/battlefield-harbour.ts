import type { BattlefieldBoard } from '@axe/domain/tabletop/battlefield/battlefield-board';
import type { BattlefieldGroundId } from '@axe/domain/tabletop/battlefield/battlefield-ground';
import { type BattlefieldCrossing, crossingOver } from '@axe/domain/tabletop/battlefield/battlefield-roads';
import { cellOutside } from '@axe/domain/tabletop/battlefield/battlefield-sites';
import type { BattlefieldTown } from '@axe/domain/tabletop/battlefield/battlefield-town';
import { type Side, SIDE_STEPS } from '@axe/domain/tabletop/cell-steps';

/** How far a pier runs out over the water, in cells. */
const PIER = { least: 3, most: 5 };
/** How far apart two piers stand, in cells, and how long the front of a town that has two is. */
const PIERS_APART = 4;
const TWO_PIER_FRONT = 9;

const DRY: ReadonlySet<BattlefieldGroundId> = new Set(['plain', 'sand', 'road']);
const WET: ReadonlySet<BattlefieldGroundId> = new Set(['shallows', 'sea']);

interface Landing {
  readonly at: number;
  readonly quay: readonly number[];
  readonly over: readonly number[];
}

/**
 * Runs the piers of a town by the sea out from its front: one, or two where its front is long, each
 * straight from a paved quay over the sand and three cells or more out over the water, the first from
 * where a street comes down to it where one does.
 */
export function layPiers(
  board: BattlefieldBoard,
  town: BattlefieldTown,
  sea: Side,
  rng: () => number
): BattlefieldCrossing[] {
  const front = sea === 'n' || sea === 's' ? town.rect.w : town.rect.h;
  const { dx, dy } = SIDE_STEPS[sea];
  const landings: Landing[] = [];
  for (let at = 0; at < front; at++) {
    const landing = landingAt(board, cellOutside(town.rect, sea, at), sea, at);
    if (landing) landings.push(landing);
  }
  const inTown = (index: number) => {
    const { x, y } = board.point(index);
    return board.index(x - dx, y - dy);
  };
  const good = ({ at, quay }: Landing) =>
    (quay.length > 0 && board.at(inTown(quay[0])) === 'street' ? 2 : 0) +
    (quay.length > 0 && town.gates.includes(inTown(quay[0])) ? 2 : 0) -
    Math.abs(at + 0.5 - front / 2) / front -
    quay.length * 0.3;
  const piers: Landing[] = [];
  const wanted = front >= TWO_PIER_FRONT ? 2 : 1;
  while (piers.length < wanted) {
    const open = landings.filter(({ at }) => piers.every((pier) => Math.abs(pier.at - at) >= PIERS_APART));
    if (open.length === 0) break;
    piers.push(open.reduce((best, landing) => (good(landing) > good(best) ? landing : best)));
  }
  return piers.map(({ quay, over }) => {
    const length = Math.min(over.length, PIER.least + Math.floor(rng() * (PIER.most - PIER.least + 1)));
    const planks = over.slice(0, length);
    for (const index of quay) board.lay(index, 'road');
    for (const index of planks) board.lay(index, 'pier');
    return crossingOver(board, planks, 'pier', dx !== 0 ? 'x' : 'y');
  });
}

/**
 * Where a pier may be run out from a cell before a town: the sand to its water and the water it may
 * run over, or null where there is too little.
 */
function landingAt(board: BattlefieldBoard, from: { x: number; y: number }, sea: Side, at: number): Landing | null {
  const { dx, dy } = SIDE_STEPS[sea];
  let { x, y } = from;
  const run = (over: ReadonlySet<BattlefieldGroundId>, most: number) => {
    const cells: number[] = [];
    while (cells.length < most && board.holds(x, y)) {
      const index = board.index(x, y);
      if (!board.isAny(index, over) || board.kept[index]) break;
      cells.push(index);
      x += dx;
      y += dy;
    }
    return cells;
  };
  const quay = run(DRY, Infinity);
  const over = run(WET, PIER.most);
  return over.length >= PIER.least ? { at, quay, over } : null;
}
