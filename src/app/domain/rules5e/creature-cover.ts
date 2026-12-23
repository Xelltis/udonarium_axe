import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { hasCondition, isHere } from '@axe/domain/rules5e/battle';
import {
  areApart,
  FEET_A_CELL,
  type Footing,
  footprintOf,
  hidesHalf,
  type Standing,
} from '@axe/domain/rules5e/battle-ground';
import type { CreatureSize } from '@axe/domain/rules5e/rules-data';

/** How many feet high a creature of a size stands. */
const FEET_HIGH: Readonly<Record<CreatureSize, number>> = {
  tiny: 2.5,
  small: 4,
  medium: 6,
  large: 10,
  huge: 16,
  gargantuan: 24,
};

/** How much of its height one that lies on the ground takes up. */
const LYING = 0.25;

/** The space somebody takes up, as high as it stands, or lies. */
function standingOf(one: Footing | Fighter): Standing {
  const { at, span, up = 0 } = one;
  if (!('creature' in one)) return { at, span, low: up, high: up + span * FEET_A_CELL };
  const lies = one.hp <= 0 || hasCondition(one, 'prone') || hasCondition(one, 'unconscious');
  return { at, span, low: up, high: up + FEET_HIGH[one.creature.size] * (lies ? LYING : 1) };
}

/**
 * Whether other creatures, be they friends or enemies of either, stand between somebody and what comes at it from
 * somewhere so that at least half of it is behind them (see `hidesHalf`), which is half cover. The dead are none of
 * them, nor is whoever is in the very space either is in, as one that rides or holds on to another, or is where nothing
 * out here comes at.
 */
export function isBehindCreatures(battle: Battle, from: Footing, target: Footing): boolean {
  const { ground } = battle;
  const { grid } = ground;
  if (from.within !== undefined || target.within !== undefined) return false;
  const ends = new Set([from, target].flatMap((one) => footprintOf(grid, one)));
  const [left, right] = spread([from, target].map(({ at, span }) => [at % grid.cols, (at % grid.cols) + span]));
  const [top, bottom] = spread(
    [from, target].map(({ at, span }) => [Math.floor(at / grid.cols), Math.floor(at / grid.cols) + span])
  );
  const between = [...battle.fighters, ...(battle.about ?? [])].filter((one) => {
    if (!isHere(one) || one.id === from.id || one.id === target.id || areApart(one, target)) return false;
    const col = one.at % grid.cols;
    const row = Math.floor(one.at / grid.cols);
    if (col >= right || col + one.span <= left || row >= bottom || row + one.span <= top) return false;
    return !footprintOf(grid, one).some((cell) => ends.has(cell));
  });
  return between.length > 0 && hidesHalf(ground, standingOf(from), standingOf(target), between.map(standingOf));
}

function spread(ranges: readonly number[][]): [number, number] {
  return [Math.min(...ranges.map(([least]) => least)), Math.max(...ranges.map(([, most]) => most))];
}
