import type { BattlefieldBoard } from '@axe/domain/tabletop/battlefield/battlefield-board';
import { ORTHOGONAL_STEPS } from '@axe/domain/tabletop/cell-steps';

/** What a way over a board may cross, and at what cost. */
export interface WayRules {
  /** What setting foot on a cell costs. Infinity for one the way may not go over. */
  readonly costOf: (index: number) => number;
  /** What a turn costs, which is what keeps a way from running in steps. */
  readonly turnCost: number;
  /**
   * What carrying the way straight over a cell it does not set foot on costs, as a bridge is carried
   * over water; Infinity where it may not be. Left out, a way is never carried over anything.
   */
  readonly spanCostOf?: (index: number) => number;
}

/** A way from one cell to another: the cells it sets foot on in order, and the stretches it is carried over. */
export interface Way {
  readonly steps: readonly number[];
  readonly spans: readonly (readonly number[])[];
}

const HEADINGS = ORTHOGONAL_STEPS.length;
/** The heading a way starts with: none, so that its first step turns nothing. */
const NO_HEADING = HEADINGS;
const STATES = HEADINGS + 1;

/**
 * The cheapest way from any of the cells it may start from to any cell it may end at, going from side
 * to side of the cells and never across a corner, or null where there is none.
 */
export function findWay(
  board: BattlefieldBoard,
  from: Iterable<number>,
  isGoal: (index: number) => boolean,
  { costOf, turnCost, spanCostOf }: WayRules
): Way | null {
  const costs = new Float64Array(board.cells * STATES).fill(Infinity);
  const before = new Int32Array(board.cells * STATES).fill(-1);
  const waiting = new WaitingStates();
  const costOn = askedOnce(board.cells, costOf);
  const spanCostOn = spanCostOf && askedOnce(board.cells, spanCostOf);
  for (const index of from) {
    const state = index * STATES + NO_HEADING;
    costs[state] = 0;
    waiting.push(state, 0);
  }
  while (waiting.size > 0) {
    const { state, cost } = waiting.pop();
    if (cost > costs[state]) continue;
    const index = Math.floor(state / STATES);
    if (isGoal(index)) return wayBack(board, before, state);
    const heading = state % STATES;
    const { x, y } = board.point(index);
    for (let next = 0; next < HEADINGS; next++) {
      const [dx, dy] = ORTHOGONAL_STEPS[next];
      let nx = x + dx;
      let ny = y + dy;
      let total = cost + (heading === NO_HEADING || heading === next ? 0 : turnCost);
      while (spanCostOn && board.holds(nx, ny) && spanCostOn(board.index(nx, ny)) < Infinity) {
        total += spanCostOn(board.index(nx, ny));
        nx += dx;
        ny += dy;
      }
      if (!board.holds(nx, ny)) continue;
      const landing = board.index(nx, ny);
      total += costOn(landing);
      const reached = landing * STATES + next;
      if (total >= costs[reached]) continue;
      costs[reached] = total;
      before[reached] = state;
      waiting.push(reached, total);
    }
  }
  return null;
}

/** What each cell costs, asked of the rules the first time a search comes to it alone: it comes to each many times. */
function askedOnce(cells: number, costOf: (index: number) => number): (index: number) => number {
  const known = new Float64Array(cells).fill(NaN);
  return (index) => {
    if (Number.isNaN(known[index])) known[index] = costOf(index);
    return known[index];
  };
}

function wayBack(board: BattlefieldBoard, before: Int32Array, end: number): Way {
  const steps: number[] = [];
  const spans: number[][] = [];
  for (let state = end; state >= 0; state = before[state]) {
    const index = Math.floor(state / STATES);
    steps.push(index);
    if (before[state] < 0) break;
    const from = board.point(Math.floor(before[state] / STATES));
    const to = board.point(index);
    const [dx, dy] = ORTHOGONAL_STEPS[state % STATES];
    const span: number[] = [];
    for (let x = from.x + dx, y = from.y + dy; x !== to.x || y !== to.y; x += dx, y += dy) span.push(board.index(x, y));
    if (span.length > 0) spans.push(span);
  }
  return { steps: steps.reverse(), spans: spans.reverse() };
}

/** What a search has yet to look at, the cheapest first. */
class WaitingStates {
  private readonly states: number[] = [];
  private readonly costs: number[] = [];

  get size(): number {
    return this.states.length;
  }

  push(state: number, cost: number): void {
    let at = this.states.length;
    this.states.push(state);
    this.costs.push(cost);
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if (this.costs[parent] <= cost) break;
      this.states[at] = this.states[parent];
      this.costs[at] = this.costs[parent];
      at = parent;
    }
    this.states[at] = state;
    this.costs[at] = cost;
  }

  pop(): { state: number; cost: number } {
    const top = { state: this.states[0], cost: this.costs[0] };
    const state = this.states.pop()!;
    const cost = this.costs.pop()!;
    const size = this.states.length;
    if (size === 0) return top;
    let at = 0;
    while (true) {
      let child = at * 2 + 1;
      if (child >= size) break;
      if (child + 1 < size && this.costs[child + 1] < this.costs[child]) child++;
      if (this.costs[child] >= cost) break;
      this.states[at] = this.states[child];
      this.costs[at] = this.costs[child];
      at = child;
    }
    this.states[at] = state;
    this.costs[at] = cost;
    return top;
  }
}
