import type { Fighter } from '@axe/domain/rules5e/battle';
import { scoreOf } from '@axe/domain/rules5e/conditions';
import { ABILITIES, modifierOf, type SpellKnown, type SpellsAction } from '@axe/domain/rules5e/rules-data';

/** How hard a spell of a creature is to resist, and what it adds to hit: what is written, or what its score gives. */
export function castingOf(fighter: Fighter, action: SpellsAction): { dc: number; bonus: number; plus: number } {
  const { saves, cr } = fighter.creature;
  const scores = ABILITIES.map((ability) => scoreOf(fighter, ability));
  const main = [
    action,
    ...((fighter.creature.actions ?? []).filter((one) => one.kind === 'spells') as SpellsAction[]),
    ...(fighter.creature.traits ?? []).filter((one) => one.kind === 'spells'),
  ].find((one) => one.ability !== undefined);
  const at = main?.ability ? ['str', 'dex', 'con', 'int', 'wis', 'cha'].indexOf(main.ability) : -1;
  const plus = action.plus ?? (at >= 0 ? modifierOf(scores[at]) : Math.max(...scores.slice(3).map(modifierOf)));
  const skill = 2 + Math.floor(Math.max(0, Math.ceil(cr) - 1) / 4);
  const best = Math.max(...saves.slice(3), plus + skill);
  return { dc: action.dc ?? main?.dc ?? 8 + best, bonus: action.bonus ?? main?.bonus ?? best, plus };
}

/**
 * The same for one of the spells it casts so: one that goes by another ability than the rest is as much harder to
 * resist, or easier, as the modifier of that is higher or lower than of theirs.
 */
export function castingOfSpell(
  fighter: Fighter,
  action: SpellsAction,
  { by }: SpellKnown
): { dc: number; bonus: number; plus: number } {
  const casting = castingOf(fighter, action);
  if (!by || !action.ability || by === action.ability) return casting;
  const more = modifierOf(scoreOf(fighter, by)) - modifierOf(scoreOf(fighter, action.ability));
  return { dc: casting.dc + more, bonus: casting.bonus + more, plus: casting.plus + more };
}
