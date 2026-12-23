import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { foesOf } from '@axe/domain/rules5e/battle';
import type { Ability } from '@axe/domain/rules5e/rules-data';

/** What it is worth that one held somewhere finds it the harder to break loose. */
const HELD = 2;
/** What it is worth that one looks the worse for those of the other side who hide from it. */
const SOUGHT = 1.5;
/** What it is worth that one that hides as easily as it breathes does so the worse. */
const SNEAKS = 0.5;

/** The ability one breaks loose the best by of what holds it, where it may try: strength, or dexterity. */
function breaksBy({ creature: { scores }, effects }: Fighter): Ability | undefined {
  const held = effects.filter(({ escape }) => escape !== undefined);
  if (held.length < 1) return undefined;
  return held.every(({ escapes }) => escapes?.by === 'str') || scores[0] >= scores[1] ? 'str' : 'dex';
}

/**
 * What it is worth to have somebody make the checks of some abilities at a disadvantage: the more where it has to break
 * loose by one of those, where any of its foes hide from it, or where it hides itself.
 */
export function worthOfDulling(battle: Battle, target: Fighter, abilities: readonly Ability[]): number {
  const asked: Partial<Record<Ability, number>> = {};
  const add = (ability: Ability, worth: number): void => void (asked[ability] = (asked[ability] ?? 0) + worth);
  const by = breaksBy(target);
  if (by) add(by, HELD);
  if (foesOf(battle, target).some(({ hidden }) => hidden !== undefined)) add('wis', SOUGHT);
  const hides = [...(target.creature.actions ?? []), ...(target.creature.bonus ?? [])].some(
    (one) => one.kind === 'takes' && one.quickly?.takes.includes('hide') === true
  );
  if (hides || target.hidden !== undefined) add('dex', SNEAKS);
  return abilities.reduce((sum, ability) => sum + (asked[ability] ?? 0), 0);
}
