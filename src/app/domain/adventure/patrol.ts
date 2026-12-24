import { NOTICED_FEET } from '@axe/domain/adventure/lookout';
import {
  type BattleGround,
  feetBetween,
  type Footing,
  footprintOf,
  hasSight,
  type Reach,
  reachOf,
  wayTo,
} from '@axe/domain/rules5e/battle-ground';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** The feet a band walks in one go of its round. */
export const ROUND_FEET = 25;
/** The fewest feet a go is worth setting out for. */
const LEAST_FEET = 10;
/** The feet a band keeps within of where it was set out, by the ways there are. */
export const BEAT_FEET = 40;

/**
 * The ways the members of a band walk in the next go of their round, in the order they are given: the
 * first to somewhere near that is still within the band's beat, the rest to stand about it and within that beat
 * as well. No shut door is opened, nobody ends on a cell that is taken, and none goes over a cell it shuns, told of each
 * in the same order. The ways are empty where there is nowhere to go.
 */
export function planRound(
  ground: BattleGround,
  members: readonly Footing[],
  taken: ReadonlySet<number>,
  post: number,
  draw: Draw,
  shunned: readonly ReadonlySet<number>[] = []
): number[][] {
  const [first, ...rest] = members;
  if (!first) return [];
  const reach = reachOf(ground, first, ROUND_FEET, { taken, shut: shunned[0] });
  const beat = reachOf(ground, { at: post, span: 1 }, BEAT_FEET).feet;
  const goals = cellsWhere(reach, (cell, feet) => feet >= LEAST_FEET && beat[cell] <= BEAT_FEET);
  const goal = goals[Math.floor(draw() * goals.length)];
  if (goal === undefined) return members.map(() => []);
  const held = new Set([...taken, ...footprintOf(ground.grid, { at: goal, span: first.span })]);
  const ways = [wayTo(reach, goal)];
  for (const [nth, member] of rest.entries()) {
    const { feet, ...way } = reachOf(ground, member, ROUND_FEET * 2, { taken: held, shut: shunned[nth + 1] });
    const near = (cell: number) => feetBetween(ground.grid, { at: cell, span: member.span }, { at: goal, span: 1 });
    const stands = cellsWhere({ feet, ...way }, (cell) => beat[cell] <= BEAT_FEET);
    const end = stands.reduce(
      (best, cell) => (near(cell) < near(best) || (near(cell) === near(best) && feet[cell] < feet[best]) ? cell : best),
      stands[0] ?? member.at
    );
    for (const cell of footprintOf(ground.grid, { at: end, span: member.span })) held.add(cell);
    ways.push(wayTo({ feet, ...way }, end));
  }
  return ways;
}

/**
 * Whether a band set out on a post might, on its round, come to where it makes out somebody on one of
 * some cells, as the doors stand. One that would is no band to walk about while the party has only just
 * come in: nobody is to be set upon before they have taken a step.
 */
export function roundSees(ground: BattleGround, post: number, cells: readonly number[]): boolean {
  const { feet } = reachOf(ground, { at: post, span: 1 }, BEAT_FEET);
  return feet.some((far, from) => {
    if (far > BEAT_FEET) return false;
    const here = { at: from, span: 1 };
    return cells.some((at) => {
      const there = { at, span: 1 };
      return feetBetween(ground.grid, here, there) <= NOTICED_FEET && hasSight(ground, here, there);
    });
  });
}

function cellsWhere({ feet, stops }: Reach, wanted: (cell: number, feet: number) => boolean): number[] {
  const cells: number[] = [];
  for (let cell = 0; cell < feet.length; cell++) if (stops(cell) && wanted(cell, feet[cell])) cells.push(cell);
  return cells;
}
