import type { Pack } from '@axe/domain/rules5e/arming';
import type { Fighter } from '@axe/domain/rules5e/battle';
import { isTrainedIn, isTrainedWithShield, isWillingToWear } from '@axe/domain/rules5e/clothing';
import { type ArmourId, doffingS, donningS, isArmourName } from '@axe/domain/rules5e/gear-armour';
import { allOf, type Goods, without } from '@axe/domain/rules5e/gear-goods';
import { clothesAmong } from '@axe/domain/rules5e/magic-items';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { SHIELD } from '@axe/domain/rules5e/shields';

/** What one of a party carries to fight with and what they all have, once one has put armour on or taken it off. */
export interface Changed {
  readonly pack: Pack;
  readonly goods: Goods;
  /** The seconds it took. */
  readonly seconds: number;
}

/** What changing goes by: the edition of the rules, and whether anybody is there to help one out of armour. */
export interface ChangingHow {
  readonly edition: RulesEdition;
  readonly isHelped: boolean;
}

/** The armour and the shield somebody has on, by what each goes by among the goods. */
export function armourWornBy({ armour, shield }: Pack): ArmourId[] {
  return [...(armour ? [armour] : []), ...(shield ? [SHIELD] : [])];
}

/**
 * What somebody carries to fight with once they have some magic things on: without the plain armour and the plain shield
 * that a magic suit or a magic shield of those takes the place of, which come `off` for it.
 */
export function packUnder(pack: Pack, gear: readonly string[]): { readonly pack: Pack; readonly off: ArmourId[] } {
  const { armour, shield } = clothesAmong(gear);
  const off = armourWornBy(pack).filter((id) => (isArmourName(id) ? armour : shield) !== undefined);
  if (off.length < 1) return { pack, off };
  const { armour: was, shield: had, ...others } = pack;
  const left = { ...(was && !armour ? { armour: was } : {}), ...(had && !shield ? { shield: had } : {}) };
  return { pack: { ...others, ...left }, off };
}

/**
 * Whether somebody may change their armour as they are, with no fight on: in their own shape and their own body, with
 * nothing of what they wear lying about to be put on again.
 */
export function mayChangeArmour({
  unshaped,
  outside,
  unclad,
}: Pick<Fighter, 'unshaped' | 'outside' | 'unclad'>): boolean {
  return unshaped === undefined && outside === undefined && unclad === undefined;
}

/** Whether somebody knows how to use a suit of armour, or a shield. */
export function isPractisedWith(one: Creature, id: ArmourId): boolean {
  return isArmourName(id) ? isTrainedIn(one, id) : isTrainedWithShield(one);
}

/** Whether somebody would put a suit of armour on, or a shield, as a druid of the older rules would none of metal. */
export function wouldWear(one: Creature, id: ArmourId): boolean {
  return !isArmourName(id) || isWillingToWear(one, id);
}

/**
 * What becomes of the goods of a party as one of them puts on a suit of armour out of them, or takes up a shield: what
 * they had on in its place is among them again. Nothing where the party has none, or they have it on already.
 */
export function armourPutOn(pack: Pack, goods: Goods, id: ArmourId, how: ChangingHow): Changed | null {
  if (armourWornBy(pack).includes(id)) return null;
  const left = without(goods, id);
  if (!left) return null;
  if (!isArmourName(id)) return { pack: { ...pack, shield: true }, goods: left, seconds: donningS({ shield: true }) };
  const { armour: was } = pack;
  const off = was ? doffingS({ armour: was }, how.edition, how.isHelped) : 0;
  return {
    pack: { ...pack, armour: id },
    goods: was ? allOf(left, { [was]: 1 }) : left,
    seconds: off + donningS({ armour: id }),
  };
}

/** The same as one of them takes off the armour or the shield they have on, or nothing where they have not. */
export function armourTakenOff(pack: Pack, goods: Goods, id: ArmourId, how: ChangingHow): Changed | null {
  if (!armourWornBy(pack).includes(id)) return null;
  const { armour, shield, ...others } = pack;
  const isSuit = isArmourName(id);
  const kept = { ...(armour && !isSuit ? { armour } : {}), ...(shield && isSuit ? { shield } : {}) };
  return {
    pack: { ...others, ...kept },
    goods: allOf(goods, { [id]: 1 }),
    seconds: doffingS(isSuit ? { armour: id } : { shield: true }, how.edition, how.isHelped),
  };
}
