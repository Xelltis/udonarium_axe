import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { canAct, dropEffects } from '@axe/domain/rules5e/conditions';
import { SHIELD_S } from '@axe/domain/rules5e/gear-armour';
import { isOwn } from '@axe/domain/rules5e/gear-kit';
import { gripOf, hasShieldUp } from '@axe/domain/rules5e/grips';
import { handsLeft } from '@axe/domain/rules5e/hands';
import { gearOn } from '@axe/domain/rules5e/item-charges';
import { trueName } from '@axe/domain/rules5e/item-names';
import { wholeOfPart } from '@axe/domain/rules5e/item-stores';
import { isCurse, itemBehind } from '@axe/domain/rules5e/magic-items';
import { withPact } from '@axe/domain/rules5e/pact-arms';
import { wearsPlainly } from '@axe/domain/rules5e/stilled-magic';
import { wearsArmour } from '@axe/domain/rules5e/wearing';
import { uncladOf } from '@axe/domain/rules5e/worn-in-shape';

/** Ends what gives one without armour a base for its armour class (see `BoonGiven.acBase`) on whoever puts any on. */
export function settleDonned(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one) => {
    const over = wearsArmour(one) ? one.effects.filter(({ boon }) => boon?.acBase !== undefined) : [];
    if (over.length < 1) return [];
    const told = over.map(({ from, name }): Beat => ({ is: 'fade', who: from, spell: name }));
    return [...dropEffects(one, (effect) => over.includes(effect)), ...told];
  });
}

/**
 * Ends what something magic gave whoever wore or held it, once that is off them or does nothing for them any more: taken
 * off or put away, broken, or their attunement to it over.
 */
export function settleUnworn(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one) => {
    if (one.effects.length < 1) return [];
    const on = gearOn(one).map(wholeOf);
    return endGivenBy(one, (id) => !on.includes(id));
  });
}

/** The spells that end as a thing they are cast with is taken off. */
const ENDS_AS_OFF: Readonly<Record<string, string>> = { 'disguise-self': 'hat-of-disguise' };

/** Ends what some things gave one who has just taken them off, or put others on in their place (see `settleUnworn`). */
export function endUnworn(fighter: Fighter, off: readonly string[]): Beat[] {
  const gone = off.map(wholeOf);
  const cast = dropEffects(fighter, ({ name, from }) => from === fighter.id && gone.includes(ENDS_AS_OFF[name]));
  return [...cast, ...endGivenBy(fighter, (id) => gone.includes(id))];
}

/** Ends what the things somebody has given to itself by have laid on it, those that are off by what they go by. */
function endGivenBy(fighter: Fighter, isOff: (id: string) => boolean): Beat[] {
  return dropEffects(fighter, ({ name, from, binds }: EffectOn): boolean => {
    if (from !== fighter.id || binds || isCurse(name)) return false;
    const id = wholeOf(name);
    return itemBehind(id)?.sort === 'gear' && isOff(id);
  });
}

/** What the thing goes by, known as what it is, that a name is of or of a part of. */
function wholeOf(name: string): string {
  return wholeOfPart(trueName(name)).id;
}

/** What it goes by that hovers about whoever it guards once it is called (see `BoonGiven.shieldAloft`). */
const ANIMATED = 'animated-shield';

/**
 * Has a shield that hovers about somebody stop as they can act no more, and one that hovers no longer come back to their
 * arm, or fall to the floor where they have no hand for it: they have to put it on again then (see `Fighter.unworn`).
 * With no fight on there is always the time to take it.
 */
export function settleShields(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one): Beat[] => {
    if (!gearOn(one).some((id) => wholeOf(id) === ANIMATED)) return [];
    const over = canAct(one) ? [] : dropEffects(one, ({ boon }) => boon?.shieldAloft === true);
    const isItself = one.form === undefined && one.outside === undefined && !isOwn(one.creature);
    if (battle.leisure || one.dead || !isItself || !hasShieldUp(one)) return over;
    if (handsLeft(battle, one) >= gripOf(battle, one).length) return over;
    one.unworn = [...(one.unworn ?? []), 'shield'];
    one.unclad = (one.unclad ?? 0) + SHIELD_S;
    one.creature = withPact(uncladOf(one.creature.enchanted ?? one.creature, battle.edition, one.unworn), one.pact);
    wearsPlainly(one);
    return [...over, { is: 'sheds', who: one.id, what: 'shield' }];
  });
}
