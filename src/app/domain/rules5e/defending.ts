import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import { type Battle, type Beat, type Fighter, isBloodied } from '@axe/domain/rules5e/battle';
import { grant } from '@axe/domain/rules5e/harm';
import type { AttackAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { heldAs, itemOfBlow } from '@axe/domain/rules5e/weapons';

/**
 * Has somebody who attacks with a weapon that may guard them (see `AttackAction.guards`), for the first time in a turn
 * of their own, shift as much of what it adds to its blows to their armour as they will, till their next turn starts:
 * they are asked how much; by themselves all of it once they are down to half their hit points, and none before that.
 * It guards them no longer than they hold it.
 */
export function guardWith(battle: Battle, attacker: Fighter, action: AttackAction, at: string, draw: Draw): Beat[] {
  const { guards } = action;
  const weapon = heldAs(action.name);
  const { guarded = [] } = attacker.spent;
  if (!guards || battle.turn !== attacker.id || guarded.includes(weapon)) return [];
  attacker.spent.guarded = [...guarded, weapon];
  const name = itemOfBlow(weapon) ?? weapon;
  const options = Array.from({ length: guards }, (_, less): AskOption => ({ id: `${less + 1}`, name, ac: less + 1 }));
  const about = { is: 'guards' as const, who: attacker.id, at, name };
  const pick = decide(battle, attacker, about, options, () => (isBloodied(attacker) ? `${guards}` : PASS));
  if (pick === PASS) return [];
  const ac = Number(pick);
  const arms = { weapon, toHit: -ac, toHarm: -ac, whileHeld: true } as const;
  return grant(battle, attacker, { ac, arms, until: 'sourceStart' }, { name, by: attacker.id }, draw);
}
