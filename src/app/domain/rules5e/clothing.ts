import { acIn, ARMOUR_WEIGHTS, ARMOURS, type Clothes, WEIGHT_OF } from '@axe/domain/rules5e/gear-armour';
import { IDLE_SHIELD } from '@axe/domain/rules5e/gear-kit';
import {
  type ArmourName,
  type BoonGiven,
  type Creature,
  type CreatureTrait,
  modifierOf,
  type RulesEdition,
} from '@axe/domain/rules5e/rules-data';
import { bareAcOf, clothesOf, defenseOf, shieldOf, type WornApart } from '@axe/domain/rules5e/wearing';

/** What wearing armour one has not been trained in gives, by its name, and holding such a shield by the older rules. */
export const UNTRAINED = 'Untrained Armor';
export const UNTRAINED_SHIELD = 'Untrained Shield';

const HINDERED: BoonGiven = { testsBadly: ['str', 'dex'], noSpells: true };

/** Whether somebody has been trained in a kind of armour. */
export function isTrainedIn({ trainedIn }: Pick<Creature, 'trainedIn'>, armour: ArmourName): boolean {
  if (!trainedIn) return true;
  const { armour: heaviest } = trainedIn;
  return heaviest !== undefined && ARMOUR_WEIGHTS.indexOf(WEIGHT_OF[armour]) <= ARMOUR_WEIGHTS.indexOf(heaviest);
}

/** Whether somebody has been trained in the use of a shield. */
export function isTrainedWithShield({ trainedIn }: Pick<Creature, 'trainedIn'>): boolean {
  return !trainedIn || trainedIn.shield === true;
}

/** Whether somebody would put a kind of armour on, trained in it or not: some will wear nothing made of metal. */
export function isWillingToWear({ trainedIn }: Pick<Creature, 'trainedIn'>, armour: ArmourName): boolean {
  return !(trainedIn?.noMetal && ARMOURS[armour].metal);
}

/** What of some clothes hampers one for want of training in it: armour, and by the older rules a shield as well. */
export function hampersOf(own: Pick<Creature, 'trainedIn'>, clothes: Clothes, edition: RulesEdition): WornApart[] {
  const { armour, shield } = clothes;
  return [
    ...(armour && !isTrainedIn(own, armour) ? ['armour' as const] : []),
    ...(shield && edition === '5.1' && !isTrainedWithShield(own) ? ['shield' as const] : []),
  ];
}

/** What wearing armour one is not trained in does to one, or holding a shield. */
function untrainedIn(what: WornApart, edition: RulesEdition): CreatureTrait {
  const text =
    edition === '5.1'
      ? 'If you wear armor that you lack proficiency with, you have disadvantage on any ability check, saving throw, or attack roll that involves Strength or Dexterity, and you can’t cast spells.'
      : 'If you wear Light, Medium, or Heavy armor and lack training with it, you have Disadvantage on any D20 Test that involves Strength or Dexterity, and you can’t cast spells.';
  return { name: what === 'armour' ? UNTRAINED : UNTRAINED_SHIELD, text, boon: HINDERED };
}

/**
 * A creature that no magic is on with some clothes on in place of whatever it had: the armour class they give it by its
 * own dexterity, and what wearing them does to one that has not been trained to.
 */
export function clothed(creature: Creature, clothes: Clothes, edition: RulesEdition): Creature {
  const { wears: _, tags = [], traits, ...rest } = creature;
  const { armour, shield } = clothes;
  const isIdle = shield === true && edition === '5.2.1' && !isTrainedWithShield(creature);
  const others = tags.filter((tag) => tag !== 'shield' && tag !== IDLE_SHIELD);
  const now = [...others, ...(shield ? ['shield'] : []), ...(isIdle ? [IDLE_SHIELD] : [])];
  const known = traits?.filter(({ name }) => name !== UNTRAINED && name !== UNTRAINED_SHIELD) ?? [];
  const all = [...known, ...hampersOf(creature, clothes, edition).map((what) => untrainedIn(what, edition))];
  const worn: Creature = {
    ...rest,
    ...(now.length > 0 || creature.tags ? { tags: now } : {}),
    ...(all.length > 0 || traits ? { traits: all } : {}),
    ...(armour ? { wears: armour } : {}),
  };
  const dex = modifierOf(creature.scores[1]);
  const base = armour ? acIn(armour, dex) + defenseOf(worn) : bareAcOf(worn);
  return { ...worn, ac: base + shieldOf(worn) };
}

/** A creature in its own hide with a shield, which does something for one that has been trained to use it. */
export function shielded(creature: Creature, edition: RulesEdition): Creature {
  const { tags = [], ac } = creature;
  if (tags.includes('shield')) return creature;
  const isIdle = edition === '5.2.1' && !isTrainedWithShield(creature);
  const held: Creature = { ...creature, tags: [...tags, 'shield', ...(isIdle ? [IDLE_SHIELD] : [])] };
  return { ...held, ac: ac + shieldOf(held) };
}

/** A creature that no magic is on without its armour, its shield or both, the rest of it as it was. */
export function lessWorn(creature: Creature, off: readonly WornApart[], edition: RulesEdition): Creature {
  const { armour, shield } = clothesOf(creature);
  const left: Clothes = {
    ...(armour && !off.includes('armour') ? { armour } : {}),
    ...(shield && !off.includes('shield') ? { shield } : {}),
  };
  if (left.armour === armour && left.shield === shield) return creature;
  if (armour || creature.trainedIn) return clothed(creature, left, edition);
  const { tags, ac, ...rest } = creature;
  return { ...rest, ac: ac - shieldOf(creature), tags: tags?.filter((tag) => tag !== 'shield' && tag !== IDLE_SHIELD) };
}
