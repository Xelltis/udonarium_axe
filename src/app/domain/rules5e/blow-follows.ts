import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isNoLarger } from '@axe/domain/rules5e/fit-for';
import { inflict } from '@axe/domain/rules5e/harm';
import { addStep } from '@axe/domain/rules5e/many-blows';
import type { AttackAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/**
 * What a hit leaves whoever struck it in its own turn to do yet to the one hit: what a run straight at that one ends in
 * (see `HitEffect.charged`), and what so many hits of an attack of several on the same one bring (see `StepsFollowed`),
 * with what they lay on it before that.
 */
export function followHit(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  action: AttackAction,
  draw: Draw
): Beat[] {
  if (battle.turn !== attacker.id || target.dead) return [];
  const { spent } = attacker;
  const charged = action.hit?.charged;
  if (charged?.then && (spent.run ?? 0) >= charged.moved && isNoLarger(target, action.maxSize)) {
    addStep(spent, charged.then, target.id);
  }
  const { follows } = spent;
  if (!follows?.of.includes(action.name)) return [];
  follows.landed.push(target.id);
  if (follows.landed.filter((id) => id === target.id).length !== (follows.hits ?? 1)) return [];
  if (!isNoLarger(target, follows.maxSize)) return [];
  addStep(spent, follows.step, target.id);
  const from = { name: action.name, by: attacker.id };
  return follows.lays ? inflict(battle, attacker, target, follows.lays, from, { asked: true }, draw) : [];
}
