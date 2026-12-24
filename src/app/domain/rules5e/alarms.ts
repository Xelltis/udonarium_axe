import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, spellLeft } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { isNoLarger } from '@axe/domain/rules5e/fit-for';

/** How far off the sound of an alarm is heard from what it is laid on, in feet. */
const HEARD_FEET = 60;

/**
 * Those of a side a spell of theirs has told that some come at them (see `Spell.alarms`): whoever comes goes through
 * what that is laid on where any of the side is in it, or as it does so itself, but by the older rules for a tiny one. In
 * the mind of its caster alone it tells that one, however far off; aloud it tells all who are near enough to hear.
 */
export function warnedBy(battle: Battle, side: readonly Fighter[], comers: readonly Fighter[]): Fighter[] {
  const { grid } = battle.ground;
  const some = comers.filter((one) => battle.edition !== '5.1' || !isNoLarger(one, 'tiny') || one.span > 1);
  if (some.length < 1) return [];
  return battle.standing.flatMap((standing): Fighter[] => {
    const { from, cells = [] } = standing;
    const alarms = spellLeft(battle.spellOf, standing)?.alarms;
    const caster = fighterOf(battle, from);
    if (!alarms || !caster || !side.includes(caster)) return [];
    const isOn = (one: Fighter): boolean => footprintOf(grid, one).some((cell) => cells.includes(cell));
    if (![...side, ...some].some(isOn)) return [];
    if (alarms === 'mental') return [caster];
    return side.filter((one) => cells.some((at) => feetBetween(grid, one, { at, span: 1 }) <= HEARD_FEET));
  });
}
