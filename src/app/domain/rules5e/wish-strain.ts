import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf } from '@axe/domain/rules5e/battle';
import { hurt } from '@axe/domain/rules5e/harm';
import { ROUNDS_A_DAY } from '@axe/domain/rules5e/rounds';
import { ROUNDS_WITHOUT_END, type Spell } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDice, rollDie } from '@axe/domain/rules5e/rules-dice';

/** How likely whoever strains itself by a wish is never to make one again, in a hundred. */
const LOST_FOR_GOOD = 33;
/** What strength such a one is left with, and the dice of how many days for. */
const SPENT_STR = 3;
const SPENT_DAYS = '2d4';
/** What each level of a spell costs such a one that casts any before it has rested. */
const EACH_LEVEL = 'd10';

/**
 * Has whoever wishes for anything but another spell be worn out by that: its strength is next to nothing for some days,
 * each spell it casts before it has rested through a night hurts it, and it may never wish for anything again.
 */
export function wearByWish(caster: Fighter, { id }: Pick<Spell, 'id'>, draw: Draw): Beat[] {
  const { id: who } = caster;
  const { total: days } = rollDice(SPENT_DAYS, draw);
  const face = rollDie(100, draw);
  const isLost = face <= LOST_FOR_GOOD;
  caster.effects = caster.effects.filter(({ boon }) => !boon?.worn);
  caster.effects.push(
    { name: id, from: who, until: 'longRest', boon: { worn: true } },
    { name: id, from: who, turns: days * ROUNDS_A_DAY, boon: { scores: { str: SPENT_STR }, recovers: true } }
  );
  if (isLost) caster.effects.push({ name: id, from: who, turns: ROUNDS_WITHOUT_END, boon: { forgets: [id] } });
  return [{ is: 'works', who, name: id, wrought: { is: 'wornOut', days, face, ...(isLost ? { lost: true } : {}) } }];
}

/** Has a spell somebody worn out by a wish casts hurt it, by the level that is cast at, which nothing keeps off. */
export function painOfCasting(battle: Battle, caster: Fighter, spell: Spell, level: number, draw: Draw): Beat[] {
  if (level < 1 || spell.notSpell || !boonsOf(caster).some(({ worn }) => worn)) return [];
  const thrown = rollDice(`${level}${EACH_LEVEL}`, draw);
  const parts = [{ type: 'necrotic' as const, amount: thrown.total, thrown }];
  return hurt(battle, caster, parts, { name: 'wish', by: caster.id, loss: true }, draw);
}

/** Whether somebody can never cast a spell again (see `BoonGiven.forgets`). */
export function hasForgotten(fighter: Fighter, spell: string): boolean {
  return boonsOf(fighter).some(({ forgets }) => forgets?.includes(spell));
}

/** Takes two days off how long somebody is weak after a wish for a day they spent at rest. */
export function recoverFromWish(fighter: Fighter): void {
  for (const one of fighter.effects) {
    if (one.boon?.recovers && one.turns !== undefined) one.turns = Math.max(0, one.turns - ROUNDS_A_DAY);
  }
}
