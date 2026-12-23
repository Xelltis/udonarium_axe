import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { homeOf, isBloodied, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { canSee, dropEffects } from '@axe/domain/rules5e/conditions';
import { countLeft } from '@axe/domain/rules5e/grips';
import { hears } from '@axe/domain/rules5e/hushed';
import { turnWild } from '@axe/domain/rules5e/madness';
import type { Creature, CreatureAction, CreatureTrait } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';
import { heldAs } from '@axe/domain/rules5e/weapons';

/** The trait a creature goes berserk by. */
function berserkOf({ traits = [] }: Creature): CreatureTrait | undefined {
  return traits.find(({ berserk }) => berserk !== undefined);
}

/** Has a creature gone berserk come to itself where it is hale enough for that again (see `CreatureTrait.berserk`). */
export function calmDown(fighter: Fighter): Beat[] {
  const isHale =
    berserkOf(fighter.creature)?.berserk === 'bloodied' ? !isBloodied(fighter) : fighter.hp >= fighter.maxHp;
  return isHale ? dropEffects(fighter, ({ wild, wildWith }) => wild === true && wildWith === undefined) : [];
}

/**
 * Has a creature that may go berserk (see `CreatureTrait.berserk`) do so as its turn starts, on a 6 of a d6: it is against everybody
 * from then on, and on each of its turns goes for the nearest creature it sees.
 */
export function goBerserk(fighter: Fighter, draw: Draw): Beat[] {
  const trait = berserkOf(fighter.creature);
  if (!trait?.berserk || fighter.effects.some(({ wild }) => wild)) return [];
  const { berserk } = trait;
  if (berserk === 'bloodied' ? !isBloodied(fighter) : fighter.hp > berserk.under) return [];
  const face = rollDie(6, draw);
  const on = face === 6;
  if (on) {
    fighter.effects.push({ name: trait.name, from: fighter.id, wild: true });
    fighter.home = homeOf(fighter);
    fighter.side = 'wild';
  }
  return [{ is: 'berserk', who: fighter.id, on, face }];
}

/** How far off whoever is driven to a frenzy by a curse has to be from everybody for that to let go of them, in feet. */
const ALONE = 60;

/**
 * Has one a curse drives to a frenzy (see `CreatureTrait.crazes`) save against that as another harms it: failing it, it
 * goes for whoever is nearest with its action on each of its turns, and with the weapon the curse is on alone.
 */
export function goCrazed(battle: Battle, who: Fighter, harmer: Fighter, draw: Draw): Beat[] {
  const trait = who.creature.traits?.find(({ crazes }) => crazes !== undefined);
  if (!trait?.crazes || who === harmer || !isUp(who) || who.effects.some(({ wild }) => wild)) return [];
  const { dc, blow, by } = trait.crazes;
  if (by === 'foes' && homeOf(harmer) === homeOf(who) && harmer.side !== 'wild') return [];
  const { beat, made } = rollSave(battle, who, 'wis', dc, { name: trait.name, by: undefined, magic: true }, draw);
  if (made) return [beat];
  who.effects.push({ name: trait.name, from: who.id, wild: true, wildWith: blow });
  return [beat, ...turnWild(who, trait.name)];
}

/** Has one a curse drove to a frenzy come to itself as its turn starts with nobody near that it sees or hears. */
export function comeRound(battle: Battle, who: Fighter): Beat[] {
  if (!who.effects.some(({ wildWith }) => wildWith !== undefined)) return [];
  const isNear = (one: Fighter): boolean =>
    one !== who &&
    !one.dead &&
    !one.gone &&
    feetBetween(battle.ground.grid, who, one) <= ALONE &&
    (canSee(battle, who, one) || hears(battle, who, one));
  return battle.fighters.some(isNear) ? [] : dropEffects(who, ({ wildWith }) => wildWith !== undefined);
}

/** Whether one in such a frenzy is kept from an action by it, having the weapon of it yet: from all but blows with that. */
export function isBesideTheFrenzy(battle: Battle, who: Fighter, action: CreatureAction): boolean {
  const blow = who.effects.find(({ wildWith }) => wildWith !== undefined)?.wildWith;
  if (blow === undefined || countLeft(battle, who, blow) < 1) return false;
  if (action.kind === 'attack') return heldAs(action.name) !== blow;
  if (action.kind !== 'multi' || !action.attackAction) return true;
  return !action.steps.some(({ of }) => of.some((name) => heldAs(name) === blow));
}
