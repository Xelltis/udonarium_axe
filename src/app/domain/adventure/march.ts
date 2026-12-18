import {
  type BattleGround,
  type Footing,
  footprintOf,
  type Reach,
  reachOf,
  wayTo,
} from '@axe/domain/rules5e/battle-ground';

/** What those who go along with somebody have to keep to. */
export interface MarchRules {
  /** The cells the rest of the floor stands on, which may be gone by but not stopped on. */
  readonly taken: ReadonlySet<number>;
  /** The cells not to be set foot on at all. */
  readonly shut: ReadonlySet<number>;
  /** How many steps of its way the follower of a place in the list takes before it has to stop. */
  readonly stepsOf: (follower: number, way: readonly number[]) => number;
}

/**
 * The ways those who go along with somebody walk to come up beside where that one ends, in the order they
 * are given: the one who is nearest first, each to the free cell that is nearest by the ways there are, and
 * of equal ones to the one it takes least to get to. Nobody goes past the one they go with to stand in front
 * of them, unless there is nowhere else to make room. Whoever is as near as can be already stays, and so does
 * whoever is cut off; their ways are empty.
 */
export function planMarch(
  ground: BattleGround,
  leader: Footing,
  followers: readonly Footing[],
  { taken, shut, stepsOf }: MarchRules
): number[][] {
  const { feet: beside } = reachOf(ground, { at: leader.at, span: 1 }, Infinity, { shut });
  const stands = footprintOf(ground.grid, leader);
  const held = new Set([...taken, ...stands]);
  const behind = new Set([...shut, ...stands]);
  const ways: number[][] = followers.map(() => []);
  const nearestFirst = followers
    .map((_, index) => index)
    .sort((a, b) => beside[followers[a].at] - beside[followers[b].at]);
  for (const index of nearestFirst) {
    const follower = followers[index];
    let reach = reachOf(ground, follower, Infinity, { taken: held, shut: behind });
    let end = nearestStand(reach, beside);
    if (end < 0) {
      reach = reachOf(ground, follower, Infinity, { taken: held, shut });
      end = nearestStand(reach, beside);
    }
    const way = wayTo(reach, end);
    let steps = Math.min(stepsOf(index, way), way.length - 1);
    while (steps > 0 && !reach.stops(way[steps])) steps--;
    if (steps > 0) ways[index] = way.slice(0, steps + 1);
    const at = ways[index].at(-1) ?? follower.at;
    for (const cell of footprintOf(ground.grid, { at, span: follower.span })) held.add(cell);
  }
  return ways;
}

/** The cell somebody may stop on that is nearest another, by the feet from that one, and of those the one nearest by; -1 for none. */
function nearestStand({ feet, stops }: Reach, beside: Float64Array): number {
  let end = -1;
  for (let cell = 0; cell < beside.length; cell++) {
    if (!(beside[cell] < Infinity) || !stops(cell)) continue;
    if (end < 0 || beside[cell] < beside[end] || (beside[cell] === beside[end] && feet[cell] < feet[end])) end = cell;
  }
  return end;
}
