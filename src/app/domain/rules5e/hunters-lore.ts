import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf } from '@axe/domain/rules5e/battle';
import { traitOf } from '@axe/domain/rules5e/conditions';
import { type ConditionName, type Creature, DAMAGE_KINDS, type DamageKind } from '@axe/domain/rules5e/rules-data';

/** The spell whose mark tells of whoever it is on. */
const MARK = 'hunters-mark';

/** What is known of the one under somebody's mark: all that hurts it less, or more, and no condition can do to it. */
export interface Lore {
  readonly who: string;
  readonly immune: readonly (DamageKind | 'nonmagical')[];
  readonly proof: readonly ConditionName[];
  readonly resists: readonly (DamageKind | 'nonmagical')[];
  /** The kinds of damage it resists where no magical weapon deals them. */
  readonly withstands: readonly DamageKind[];
  readonly vulnerable: readonly DamageKind[];
  /** What it takes the worse for whose weapon deals it (see `Creature.weakTo`). */
  readonly weakTo?: Creature['weakTo'];
}

/** What a ranger knows of whoever is under its mark, what is laid on them counted in, or null where nobody is. */
export function loreOf(battle: Battle, ranger: Fighter): Lore | null {
  if (!traitOf(ranger, 'knowsMarked')) return null;
  const marked = battle.fighters.find(
    ({ dead, effects }) =>
      !dead && effects.some(({ name, from, boon }) => name === MARK && from === ranger.id && boon?.marked)
  );
  if (!marked) return null;
  const { immune = [], conditionImmune = [], resists = [], withstands = [], vulnerable = [], weakTo } = marked.creature;
  const boons = boonsOf(marked);
  const withEach = <T>(own: readonly T[], laid: readonly T[]): T[] => [...new Set([...own, ...laid])];
  return {
    who: marked.id,
    immune: withEach(
      immune,
      boons.flatMap((boon) => boon.immune ?? [])
    ),
    proof: withEach(
      conditionImmune,
      boons.flatMap((boon) => boon.proofAgainst ?? [])
    ),
    resists: withEach(
      resists,
      boons.flatMap((boon) => [...(boon.resists ?? []), ...(boon.resistsOneOf?.slice(0, 1) ?? [])])
    ),
    withstands,
    vulnerable: boons.some((boon) => boon.vulnerable) ? DAMAGE_KINDS : vulnerable,
    ...(weakTo ? { weakTo } : {}),
  };
}
