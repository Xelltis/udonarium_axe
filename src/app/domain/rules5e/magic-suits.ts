import { isTrainedIn, isWillingToWear } from '@axe/domain/rules5e/clothing';
import { acIn, ARMOUR_ASKS, ARMOUR_WEIGHTS, isArmourName, WEIGHT_OF } from '@axe/domain/rules5e/gear-armour';
import { type GearBook, isKnownAs, STURDY } from '@axe/domain/rules5e/gear-kit';
import { type ArmourName, type Creature, modifierOf } from '@axe/domain/rules5e/rules-data';

/**
 * What tells a magic suit from others of its name, and which armour it is, out of the one word both stand in; nothing
 * for a suit it is never made as by any book.
 */
export function suitIn(
  made: GearBook['made'],
  told: string
): { readonly of: string; readonly suit?: ArmourName } | null {
  const at = told.lastIndexOf('/');
  const last = told.slice(at + 1);
  if (!made || !isArmourName(last)) return { of: told };
  if (!Object.values(made).some((kinds) => kinds.includes(last))) return null;
  return { of: at < 0 ? '' : told.slice(0, at), suit: last };
}

/**
 * The kind of armour somebody is best guarded by, of some, being trained in it and strong enough for it: of two that
 * guard as well the one that makes no noise, and then the lighter. One that is `light` takes no strength and makes no
 * noise, and one that asks for no training suits anybody (`untrained`). Nothing where they can use none of them.
 */
export function bestSuitFor(
  creature: Creature,
  kinds: readonly ArmourName[],
  { light, untrained }: Pick<GearBook, 'light' | 'untrained'> = {}
): ArmourName | undefined {
  const [strength, dexterity] = creature.scores;
  const isEasy = light === true || isKnownAs(creature, STURDY);
  const mayUse = (one: ArmourName): boolean =>
    isWillingToWear(creature, one) &&
    (untrained === true || isTrainedIn(creature, one)) &&
    (isEasy || strength >= (ARMOUR_ASKS[one]?.strength ?? 0));
  const guards = (one: ArmourName): number => acIn(one, modifierOf(dexterity));
  const noise = (one: ArmourName): number => (!light && ARMOUR_ASKS[one]?.loud ? 1 : 0);
  const weight = (one: ArmourName): number => ARMOUR_WEIGHTS.indexOf(WEIGHT_OF[one]);
  return kinds.filter(mayUse).sort((a, b) => guards(b) - guards(a) || noise(a) - noise(b) || weight(a) - weight(b))[0];
}
