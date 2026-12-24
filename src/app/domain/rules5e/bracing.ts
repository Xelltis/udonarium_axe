import { type AskOption, decide } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canReact, foesOf, isUp, takeReaction } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween } from '@axe/domain/rules5e/battle-ground';

/** What is about to move somebody along the ground, and how it would. */
export interface MovedBy {
  readonly by: Pick<Fighter, 'id' | 'side'>;
  /** What moves them, by its name. */
  readonly name: string;
  /** The cells they would go over, from the one they are on. */
  readonly way: readonly number[];
  /** Whether they would end in a pit. */
  readonly intoPit: boolean;
}

/**
 * How many feet less somebody is moved along the ground against their will, bracing themselves with their reaction as
 * something they wear lets them (see `CreatureTrait.braces`), and the telling of it; none where they do not. One left to
 * itself keeps its feet out of a pit, and beside the foes it is among.
 */
export function bracedBy(
  battle: Battle,
  target: Fighter,
  { by, name, way, intoPit }: MovedBy
): { readonly less: number; readonly beats: Beat[] } {
  const none = { less: 0, beats: [] };
  const trait = target.creature.traits?.find(({ braces }) => braces);
  const most = Math.min(trait?.braces ?? 0, (way.length - 1) * FEET_A_CELL);
  if (!trait || most <= 0 || (target.up ?? 0) > 0 || by.side === target.side || !canReact(target)) return none;
  const options = Array.from({ length: most / FEET_A_CELL }, (_, nth): AskOption => {
    const less = most - nth * FEET_A_CELL;
    return { id: `brace-${less}`, name: trait.name, way: `brace-${less}`, reaction: true };
  });
  const about = { is: 'braces', who: by.id, at: target.id, name } as const;
  const pick = decide(battle, target, about, options, () =>
    intoPit || leavesFoes(battle, target, way[way.length - 1]) ? options[0].id : ''
  );
  const at = options.findIndex(({ id }) => id === pick);
  if (at < 0) return none;
  takeReaction(target);
  const told: Beat = { is: 'use', who: target.id, name: trait.name, as: 'reaction', targets: [] };
  return { less: most - at * FEET_A_CELL, beats: [told] };
}

/** Whether somebody beside a foe now would be beside none on a cell. */
function leavesFoes(battle: Battle, target: Fighter, at: number): boolean {
  const { grid } = battle.ground;
  const isBeside = (space: Pick<Fighter, 'at' | 'span'>): boolean =>
    foesOf(battle, target).some((foe) => isUp(foe) && feetBetween(grid, foe, space) <= FEET_A_CELL);
  return isBeside(target) && !isBeside({ at, span: target.span });
}
