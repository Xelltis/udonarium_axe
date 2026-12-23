import { type AskOption, decide } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, DroppedWeapon, Fighter, GearInShape } from '@axe/domain/rules5e/battle';
import { weaponsOn } from '@axe/domain/rules5e/dropped-weapons';
import { isHanded } from '@axe/domain/rules5e/grappling';
import { countLeft, heldThingsOf } from '@axe/domain/rules5e/grips';
import { emptyArms } from '@axe/domain/rules5e/imbued';
import { isKeptByChange } from '@axe/domain/rules5e/kept-in-change';
import { isCurse, magicItemOf, placeOf, withGear } from '@axe/domain/rules5e/magic-items';
import type { Creature, RulesEdition, ShapeAsked, Spell } from '@axe/domain/rules5e/rules-data';
import { IMPROVISED } from '@axe/domain/rules5e/weapons';
import {
  type ArmourWeight,
  armourWorn,
  inArmourOf,
  lessWorn,
  outOfArmour,
  WEIGHT_OF,
  withShield,
  type WornApart,
} from '@axe/domain/rules5e/wearing';

/** The seconds it takes to put some armour on, by its weight, and to put on whatever else there is. */
const DON_S: Readonly<Record<ArmourWeight, number>> = { light: 60, medium: 300, heavy: 600 };
const DON_REST_S = 6;

/** The seconds it takes to put on some of what somebody wears alone (see `Fighter.unworn`). */
export function secondsToDon(own: Creature, off: readonly WornApart[]): number {
  const armour = off.includes('armour') ? armourWorn(own) : undefined;
  return (armour ? DON_S[WEIGHT_OF[armour]] : 0) + (off.includes('shield') ? DON_REST_S : 0);
}

/**
 * Whether a shape can wear what somebody goes about with: any where things change in size and shape to fit it; and
 * where they stay as they are, one as large as they are that has hands like them (see `ShapeAsked.wears`).
 */
function fitsShape(own: Creature, form: Creature, wears: ShapeAsked['wears'], edition: RulesEdition): boolean {
  return wears === true || (own.size === form.size && isHanded(own, edition) && isHanded(form, edition));
}

/**
 * Somebody in a shape that wears what they do: the magic of whatever of it fits works, a shield is held up by a shape
 * that has hands, and the armour class goes by the armour where that is better than the hide of the shape.
 */
export function wornInShape(own: Creature, shaped: Creature, form: Creature, edition: RulesEdition): Creature {
  const { gear = [], tags = [] } = own;
  const isShielded = tags.includes('shield') && isHanded(form, edition);
  const plain = isShielded ? withShield(shaped) : shaped;
  const inHide = withGear(plain, gear, edition);
  if (!armourWorn(own)) return inHide;
  const clad = withGear(inArmourOf(plain, own), gear, edition);
  return { ...clad, ac: Math.max(clad.ac, inHide.ac) };
}

/**
 * What becomes of what a fighter goes about with as it takes a shape by something that has it choose: it is worn, where
 * the shape can wear it; where it stays as it is, it may become part of the shape; or it falls. Nobody asked, it is
 * worn, or else part of the shape. What has fallen off it already lies there still.
 */
export function gearInShape(
  battle: Battle,
  fighter: Fighter,
  form: Creature,
  { id: spell, shape }: Pick<Spell, 'id' | 'shape'>
): GearInShape {
  if (fighter.unclad !== undefined) return 'fallen';
  const wears = shape?.wears;
  const fits = fitsShape(fighter.unshaped ?? fighter.creature, form, wears, battle.edition);
  const usual = fits ? 'worn' : 'merged';
  const ways: GearInShape[] = [
    ...(fits ? ['worn' as const] : []),
    ...(wears === 'merged' ? ['merged' as const] : []),
    'fallen',
  ];
  const options = ways.map((gear): AskOption => ({ id: gear, name: spell, gear }));
  const picked = decide(battle, fighter, { is: 'wears', who: fighter.id, name: spell }, options, () => usual);
  return ways.find((gear) => gear === picked) ?? usual;
}

/** Whether something is no part of what somebody puts on: a weapon, a thing held to be used, or the hold a curse has. */
function isUnworn(id: string): boolean {
  const item = magicItemOf(id);
  return isCurse(id) || (item !== null && ['weapon', 'hand'].includes(placeOf(item)));
}

/**
 * Somebody without the armour, the shield and whatever magic they wear, but with their weapons and what they hold; or,
 * where that is told, without so much of it alone (see `Fighter.unworn`).
 */
export function uncladOf(own: Creature, edition: RulesEdition, unworn?: readonly WornApart[]): Creature {
  const bare = own.bare ?? own;
  if (unworn) return withGear(lessWorn(bare, unworn), own.gear, edition);
  return withGear(outOfArmour(bare), own.gear?.filter(isUnworn), edition);
}

/** Somebody as they go about: without what they have to put on again (see `Fighter.unclad`), where there is any. */
export function asTheyGo(
  own: Creature,
  { unclad, unworn }: Pick<Fighter, 'unclad' | 'unworn'>,
  edition: RulesEdition
): Creature {
  return unclad === undefined ? own : uncladOf(own, edition, unworn);
}

/**
 * Has all that a fighter in a shape goes about with lie where it stands: its weapons and what it holds to be picked up
 * again as it is itself once more, and what it wears till it has the time to put that on (see `dress`).
 */
export function shed(battle: Battle, fighter: Fighter): Beat[] {
  const { id: who, at, unshaped: own } = fighter;
  if (fighter.unclad !== undefined || !own) return [];
  const itself: Fighter = { ...fighter, creature: own, form: undefined };
  const names = [...weaponsOn(battle, itself), ...heldThingsOf(itself)].filter((name) => name !== IMPROVISED);
  const lying = names.flatMap((name) =>
    Array.from({ length: countLeft(battle, itself, name) }, (): DroppedWeapon => ({ who, name, at, own: true }))
  );
  const armour = armourWorn(own);
  battle.dropped = [...(battle.dropped ?? []), ...lying];
  fighter.grip = [];
  fighter.unclad = armour ? DON_S[WEIGHT_OF[armour]] : DON_REST_S;
  fighter.unshaped = uncladOf(own, battle.edition);
  return [...names.flatMap((name) => emptyArms(fighter, name)), { is: 'sheds', who }];
}

/** Whether a fighter may put on again what fell off it, once it is itself with no fight on (see `shed`). */
export function mayDress({ unclad, form }: Pick<Fighter, 'unclad' | 'form'>): boolean {
  return unclad !== undefined && !form;
}

/** Has a fighter put on again what fell off it, where it may; it is what it was with that as the board is read anew. */
export function dress(fighter: Fighter): Beat[] {
  if (!mayDress(fighter)) return [];
  fighter.unclad = undefined;
  fighter.unworn = undefined;
  return [{ is: 'dresses', who: fighter.id }];
}

/**
 * Whether a fighter has what it carries to hand as it is: not in a shape that has gone into, or beside which it lies, as
 * it does in any but one that wears it (see `gearInShape`), and one a creature of the books changes into by itself.
 */
export function hasGearAtHand({ form, unshaped }: Fighter): boolean {
  if (!form || !unshaped) return true;
  if (form.gear) return form.gear === 'worn';
  return (
    form.keeps !== undefined && !['hitDice', 'kind', 'features'].includes(form.keeps) && isKeptByChange(form.keeps)
  );
}
