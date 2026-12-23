import type { Fighter } from '@axe/domain/rules5e/battle';
import { scoreOf } from '@axe/domain/rules5e/conditions';
import type { Ability, TestKind } from '@axe/domain/rules5e/rules-data';

/** The least a d20 test of somebody's comes to: what its die counts as at the least, or all of it, and by what. */
export interface LeastRolled {
  readonly by: string;
  readonly die?: number;
  readonly total?: number;
}

/** A test, by its kind, its ability, and the skill it is made with, or whether one is proficient in it otherwise. */
export interface LeastAsked {
  readonly kind: TestKind;
  readonly ability?: Ability;
  readonly skill?: string;
  readonly isTrained?: boolean;
}

/**
 * What of somebody, or on them, has a test of theirs come to so much at the least (see `CreatureTrait.least`,
 * `BoonGiven.leastFace`), all that bears on it.
 */
export function leastOf(fighter: Fighter, { kind, ability, skill, isTrained }: LeastAsked): LeastRolled[] {
  const { traits, skills } = fighter.creature;
  const lent = fighter.effects.flatMap(({ name, boon }): LeastRolled[] => {
    const { leastFace } = boon ?? {};
    return kind === 'check' && leastFace?.ability === ability ? [{ by: name, die: leastFace?.face }] : [];
  });
  const own = (traits ?? []).flatMap(({ name, least }): LeastRolled[] => {
    if (!least?.tests.includes(kind)) return [];
    if (least.score !== undefined) {
      return least.score === ability ? [{ by: name, total: scoreOf(fighter, least.score) }] : [];
    }
    const isProficient = isTrained || (skill !== undefined && skills?.[skill] !== undefined);
    return isProficient ? [{ by: name, die: least.die }] : [];
  });
  return [...own, ...lent];
}

/** What a die that came up a face comes to with what is added to it, by the least the test may come to. */
export function atLeast(face: number, added: number, least: readonly LeastRolled[]): number {
  const die = least.reduce((most, one) => Math.max(most, one.die ?? 0), face);
  return least.reduce((most, one) => Math.max(most, one.total ?? most), die + added);
}

/** Whether a test comes off whatever its die comes up as, by the least it may come to. */
export function isSureBy(least: readonly LeastRolled[], added: number, dc: number): boolean {
  return atLeast(1, added, least) >= dc;
}
