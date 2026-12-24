import { matterOf, takesGestures } from '@axe/domain/rules5e/barred-uses';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { type Use, weaponsOf } from '@axe/domain/rules5e/blows';
import { hasFullHands } from '@axe/domain/rules5e/grappling';
import { armsOfOwn, gripNameOf, gripOf, hasShieldUp, isHeldThing } from '@axe/domain/rules5e/grips';
import {
  AS_IT_IS,
  handleWeapons,
  type HandsPlan,
  hasHandsFor,
  planToFree,
  planToTake,
} from '@axe/domain/rules5e/hands';
import { wholeOfPart } from '@axe/domain/rules5e/item-stores';
import { magicItemOf } from '@axe/domain/rules5e/magic-items';
import type { CreatureAction } from '@axe/domain/rules5e/rules-data';
import { itemOfBlow } from '@axe/domain/rules5e/weapons';

/** The spells whose material component is a holy symbol itself, which has a cost told but is not used up. */
const TAKE_SYMBOL: readonly string[] = ['bless'];

/**
 * What a fighter does with its hands to use something as it stands, or null where it has none for it: a magic item that
 * is held it takes in hand, and gear in a hand with nothing in it; a spell with gestures, or one that takes a material
 * component, takes a hand with nothing in it, the same for both; what stands in for such a component at no cost may be
 * in that hand instead, or be the holy symbol on a shield; and a spell that strikes with a weapon is cast with the hand
 * that has it.
 */
export function planToUse(battle: Battle, fighter: Fighter, use: Use): HandsPlan | null {
  return plansToUse(battle, fighter)(use);
}

/**
 * What a fighter does with its hands to use any of all it can (see {@link planToUse}), with what is in them looked at but
 * once for all of that: as long as neither it nor the battle is any different.
 */
export function plansToUse(battle: Battle, fighter: Fighter): (use: Use) => HandsPlan | null {
  const isCounted = armsOfOwn(fighter) !== undefined;
  const taken = new Map<CreatureAction, HandsPlan | null | undefined>();
  const planToHold = (action: CreatureAction): HandsPlan | null | undefined => {
    const { name } = action;
    const { id: thing } = wholeOfPart(name);
    if (!taken.has(action))
      taken.set(
        action,
        isHeldThing(fighter, thing) ? planToTake(battle, fighter, gripNameOf(fighter, thing)) : undefined
      );
    return taken.get(action);
  };
  let isFull: boolean | undefined;
  let isArmed: boolean | undefined;
  const hasFocus = new Map<string | undefined, boolean>();
  const mayFocus = (calling?: string): boolean => {
    const known = hasFocus.get(calling) ?? hasFocusUp(battle, fighter, calling);
    hasFocus.set(calling, known);
    return known;
  };
  let freed: HandsPlan | null | undefined;
  return (use) => {
    const { action, cast, standing, released, bursts } = use;
    if (standing || released || bursts) return AS_IT_IS;
    const held = isCounted && !(action.kind === 'ends' && action.uproots) ? planToHold(action) : undefined;
    if (held !== undefined) return held;
    if (action.gear !== undefined) return planToFree(battle, fighter, { isAttack: action.replacesAttack === true });
    if (!cast) return AS_IT_IS;
    const { spell } = cast;
    const isByHand = takesGestures(use);
    const takes = matterOf(use);
    if (!isByHand && !takes) return AS_IT_IS;
    if (!isCounted) return isByHand && (isFull ??= hasFullHands(battle, fighter)) ? null : AS_IT_IS;
    if (spell.blow) {
      isArmed ??= weaponsOf(fighter).some((one) => hasHandsFor(battle, fighter, one));
      return isArmed ? AS_IT_IS : null;
    }
    const isByFocus = takes === 'free' || TAKE_SYMBOL.includes(spell.id);
    if (isByFocus && mayFocus(action.kind === 'spells' ? action.calling : undefined)) return AS_IT_IS;
    if (freed === undefined) freed = planToFree(battle, fighter);
    return freed;
  };
}

/** The callings that cast by an arcane focus. */
const BY_ARCANE_FOCUS: readonly string[] = ['sorcerer', 'warlock', 'wizard'];

/** Whether something in somebody's hands is an arcane focus by the newer book, as any staff and any wand is. */
function isArcaneFocus(name: string): boolean {
  if (name === 'Quarterstaff') return true;
  const item = magicItemOf(itemOfBlow(name) ?? name);
  return item !== null && /^(?:staff|wand)-of-/.test(item.base);
}

/**
 * Whether a fighter has up what it may cast by in place of the components of a spell, of one of its callings where it
 * follows several: on its shield, or in its hand.
 */
function hasFocusUp(battle: Battle, fighter: Fighter, calling?: string): boolean {
  const arms = armsOfOwn(fighter);
  const { shield, held } = (calling === undefined ? arms?.focus : arms?.focusOf?.[calling]) ?? {};
  if (shield && hasShieldUp(fighter)) return true;
  const isArcane = battle.edition !== '5.1' && BY_ARCANE_FOCUS.includes(calling ?? fighter.creature.id);
  return gripOf(battle, fighter).some((name) => held?.includes(name) || (isArcane && isArcaneFocus(name)));
}

/** Has a fighter do with its hands what using something takes of them first (see {@link planToUse}). */
export function readyHands(battle: Battle, fighter: Fighter, use: Use): Beat[] {
  return handleWeapons(battle, fighter, planToUse(battle, fighter, use) ?? AS_IT_IS);
}
