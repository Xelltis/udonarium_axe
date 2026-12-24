import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { BattleGround, Footing, StandingTree } from '@axe/domain/rules5e/battle-ground';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { WALKING_TREE } from '@axe/domain/rules5e/loose-objects';

type Comes = Extract<Beat, { is: 'summon' }>;

/** What of the ground something that stands on it takes away from it as it gets up and goes. */
const STOOD_THERE = GROUND.solid | GROUND.opaque | GROUND.barred;

/** A ground with nothing standing on some of its cells any more. */
export function groundWithout(ground: BattleGround, under: readonly number[]): BattleGround {
  const cells = ground.cells.slice();
  for (const cell of under) cells[cell] &= ~STOOD_THERE;
  return { ...ground, cells };
}

/** A ground with something standing on some of its cells that makes so much of them. */
export function groundWith(ground: BattleGround, under: readonly number[], bars: number): BattleGround {
  const cells = ground.cells.slice();
  for (const cell of under) cells[cell] |= bars;
  return { ...ground, cells };
}

/** How far each cell of a thing is from its first, in columns and rows. */
export function shapeOfCells(
  { grid: { cols } }: BattleGround,
  cells: readonly number[],
  at: number
): [across: number, down: number][] {
  return cells.map((cell) => [(cell % cols) - (at % cols), Math.floor(cell / cols) - Math.floor(at / cols)]);
}

/** A ground some trees have gone from that stood there by themselves; one of a grove that goes leaves that as it is. */
export function groundWithoutTrees(ground: BattleGround, gone: readonly StandingTree[]): BattleGround {
  const own = gone.filter(({ id }) => id !== undefined);
  if (own.length < 1) return ground;
  const isLeft = ({ at }: Footing): boolean => !own.some((one) => one.at === at);
  return {
    ...groundWithout(
      ground,
      own.flatMap(({ cells = [] }) => cells)
    ),
    trees: ground.trees?.filter(isLeft),
    plants: ground.plants?.filter(isLeft),
  };
}

/** A ground with a tree on it that has taken root there, or was not taken from there after all. */
export function groundWithTree(ground: BattleGround, tree: StandingTree): BattleGround {
  const { at, span, cells = [], bars = 0 } = tree;
  return {
    ...groundWith(ground, cells, bars),
    trees: [...(ground.trees ?? []), tree],
    plants: [...(ground.plants ?? []), { at, span }],
  };
}

/** Has one that magic put life into go about as the tree it was, for that to stand where it is again once it is over. */
export function goAsTree(ground: BattleGround, fighter: Fighter, tree: StandingTree, beat: Comes): Comes {
  const { id, at, span, cells = [], bars = 0 } = tree;
  if (id === undefined) return beat;
  fighter.madeOf = { id, kind: WALKING_TREE, cells: shapeOfCells(ground, cells, at), span, bars };
  return { ...beat, thing: id };
}
