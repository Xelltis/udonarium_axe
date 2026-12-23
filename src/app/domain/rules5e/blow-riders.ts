import type { Battle, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf, ownBoonsOf } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { hasFriendBeside } from '@axe/domain/rules5e/battle-rolls';
import { isUnarmed, isWeaponBlow } from '@axe/domain/rules5e/blows';
import { traitOf } from '@axe/domain/rules5e/conditions';
import { isSizedBlow } from '@axe/domain/rules5e/growing';
import { fallsOn, isRolled, rollsOf } from '@axe/domain/rules5e/harm';
import { isSworn, SWORN_HARM } from '@axe/domain/rules5e/oaths';
import { isAmong } from '@axe/domain/rules5e/pact-arms';
import type { AttackAction, BoonGiven, DamageRoll, HitEffect, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { diceOf, diceText, type RollMode } from '@axe/domain/rules5e/rules-dice';
import { decidesEachTime } from '@axe/domain/rules5e/standing-answers';
import { UNARMED } from '@axe/domain/rules5e/weapons';

/** How a blow was struck, for what is added to it by how. */
export interface BlowStruck {
  /** Whether it was struck from afar. */
  far: boolean;
  /** Whether it is the attack of a spell, and no weapon's. */
  spell: boolean;
  /** How its attack roll was made. */
  mode: RollMode;
  /** The dice of a brutal strike, where it is one (see `strikesBrutally`). */
  brutal?: string;
  /** How many of the dice of a sneak attack are given up for something else (see `strikesCunningly`). */
  forgone?: number;
  /** What of the attacker's is dealt once a turn that it keeps for another blow (see {@link keptBack}). */
  kept?: readonly OnceMark[];
}

/** What of the attacker's is dealt once a turn, by where that is marked, and the traits that have it so. */
const ONCE_A_TURN = { sneaked: 'sneakAttack', blessed: 'divineStrike', preyed: 'oncePerTurnBlow' } as const;
type OnceMark = keyof typeof ONCE_A_TURN;
const ONCE_MARKS = Object.keys(ONCE_A_TURN) as readonly OnceMark[];

/** What rides on a blow that hit, and what of the attacker's it uses up. */
export interface BlowRiders {
  damage: DamageRoll[];
  /** The dice taken off all the damage of it (see `BoonGiven.blowsLess`). */
  less?: string;
  /** The effects on the attacker that were there for one blow, and go with this one. */
  spent: EffectOn[];
  /** What it deals once a turn that this blow deals, with the dice of each. */
  once: Partial<Record<OnceMark, string>>;
}

/** Whether what a boon adds to the blows of the one who has it is added to this one, at one so many feet off. */
function bearsOn(
  edition: RulesEdition,
  { hitsBy, hitsWithin }: BoonGiven,
  action: AttackAction,
  { far, spell }: BlowStruck,
  feet: number
): boolean {
  const { by } = action;
  if (hitsWithin !== undefined) return feet <= hitsWithin;
  if (hitsBy === 'sized') return isSizedBlow(edition, action);
  if (hitsBy === 'weapon') return isWeaponBlow(action) && !isUnarmed(action);
  if (spell) return false;
  if (hitsBy === undefined) return true;
  if (hitsBy === 'anyStrength') return by === 'str';
  return !far && (hitsBy === 'melee' || by === 'str');
}

/** What a run straight at a target adds to the blow of a charge at the end of it. */
function chargeOf(attacker: Fighter, action: AttackAction): DamageRoll[] {
  const charge = traitOf(attacker, 'charge');
  if (!charge || charge.with !== action.name || (attacker.spent.run ?? 0) < (charge.moved ?? 20)) return [];
  return charge.hit?.damage ?? [];
}

/**
 * The dice of a sneak attack, once in anybody's turn: on a blow with a weapon, of an adventurer's a ranged one or one
 * struck with dexterity, that had advantage, or that had no disadvantage while a friend is beside the target.
 */
function sneakOf(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  { by, to }: AttackAction,
  { spell, mode, forgone = 0 }: BlowStruck
): DamageRoll[] {
  const sneak = traitOf(attacker, 'sneakAttack');
  if (!sneak?.dice || spell || (by === 'str' && to !== 'ranged')) return [];
  if (attacker.spent.sneaked || mode === 'disadvantage') return [];
  if (mode !== 'advantage' && !hasFriendBeside(battle, attacker, target)) return [];
  const dice = diceOf(sneak.dice);
  if (!dice || forgone < 1) return [{ dice: sneak.dice, type: 'same' }];
  return forgone < dice.count ? [{ dice: diceText({ ...dice, count: dice.count - forgone }), type: 'same' }] : [];
}

/**
 * The dice of a strike blessed by a god or by nature, which one blow with a weapon in its own turn deals: by the newer
 * rules one a spell has it strike with a weapon too, and any of a beast it is in the shape of, but no unarmed strike.
 */
function blessingOf(battle: Battle, attacker: Fighter, action: AttackAction, { spell }: BlowStruck): DamageRoll[] {
  const blessed = traitOf(attacker, 'divineStrike');
  if (!blessed || attacker.spent.blessed || battle.turn !== attacker.id) return [];
  const isArmed = isWeaponBlow(action) && !isUnarmed(action);
  if (battle.edition === '5.1' ? spell : !isArmed && !(attacker.form && !spell)) return [];
  return blessed.hit?.damage ?? (blessed.dice ? [{ dice: blessed.dice, type: 'radiant' }] : []);
}

/**
 * What a trait adds to one blow with a weapon a turn, its own turn alone unless the trait has it in anybody's: what of
 * it is rolled against the one struck as things are now, which may be only while the attacker is under something of a
 * name, or to some blows alone (see `CreatureTrait.onlyIf`).
 */
function onceOf(
  battle: Battle,
  attacker: Fighter,
  target: Fighter | undefined,
  { name, by }: AttackAction,
  { far, spell, mode }: BlowStruck
): DamageRoll[] {
  const once = traitOf(attacker, 'oncePerTurnBlow');
  if (!once || spell || attacker.spent.preyed || !(once.anyTurn || battle.turn === attacker.id)) return [];
  if (once.with && !attacker.effects.some((one) => one.name === once.with)) return [];
  const { onlyIf = {} } = once;
  if (onlyIf.by !== undefined && onlyIf.by !== by) return [];
  if (onlyIf.with && !isAmong(attacker.creature, name, onlyIf.with)) return [];
  if (onlyIf.reckless && !attacker.spent.reckless) return [];
  const when = { far, advantage: mode === 'advantage' };
  return (once.hit?.damage ?? []).filter((roll) => isRolled(battle, roll, attacker, target, when));
}

/** What the features of somebody add to every blow of theirs from near, or to those alone they say (see `onlyIf`). */
function everyOf({ creature }: Fighter, { name }: AttackAction): DamageRoll[] {
  return (creature.traits ?? []).flatMap(({ does, hit, onlyIf }): DamageRoll[] => {
    if (does !== 'everyBlow') return [];
    if (onlyIf?.with && !isAmong(creature, name, onlyIf.with)) return [];
    return onlyIf?.armed && name.endsWith(UNARMED) ? [] : (hit?.damage ?? []);
  });
}

/**
 * The dice of its weapon a critical hit rolls more of, where it is struck from near by one whose features have it do so
 * (see `CreatureTrait.critDice`): so many of one of the dice the weapon deals as it is held.
 */
function critDiceOf(
  battle: Battle,
  attacker: Fighter,
  target: Fighter | undefined,
  { hit, plus, weapon }: AttackAction,
  { far, spell }: BlowStruck
): DamageRoll[] {
  const more = (attacker.creature.traits ?? []).reduce((sum, { critDice = 0 }) => sum + critDice, 0);
  if (more < 1 || far || spell || (plus === undefined && !weapon)) return [];
  const sides = /d(\d+)/.exec(rollsOf(battle, hit ?? {}, attacker, target, { far })[0]?.dice ?? '')?.[1];
  return sides ? [{ dice: `${more}d${sides}`, type: 'same', when: 'crit' }] : [];
}

/**
 * What an attack deals more as the die of its roll comes up 20, whatever it is made with (see
 * `CreatureTrait.onTwenty`).
 */
function twentyOf({ creature }: Fighter): DamageRoll[] {
  return (creature.traits ?? []).flatMap(({ onTwenty }): DamageRoll[] =>
    onTwenty ? [{ dice: `${onTwenty}`, type: 'same', when: 'twenty' }] : []
  );
}

/**
 * What a blow that hit deals more than is written of it: what a charge that ends in it adds, a sneak attack, the
 * blessing of a god, what the boons of the one who struck add to its blows with a weapon, those of its own traits among
 * them, what a mark it laid on the one it hit adds to any of its attacks, and what a trait adds to its blows from near,
 * to every one or to one a turn; and what it deals less as one that is smaller than it was. A blow at a thing, as a
 * section of a wall, has no target to bear a mark, to be caught off its guard or to be struck by a god; what the books
 * add to a creature alone is left out as the rolls are made (see `fallsOn`), and neither a boon of one blow nor what is
 * added once a turn that adds only that is used up on it. A blow that deals no damage has none of all that (see
 * `AttackAction.harmless`). Nothing is marked as dealt here (see `useUp`).
 */
export function ridersOf(
  battle: Battle,
  attacker: Fighter,
  target: Fighter | undefined,
  action: AttackAction,
  struck: BlowStruck
): BlowRiders {
  if (action.harmless) return { damage: [], spent: [], once: {} };
  const lands = (roll: DamageRoll): boolean => fallsOn(roll, target);
  const feet = target ? feetBetween(battle.ground.grid, attacker, target) : Infinity;
  const adds = (boon: BoonGiven): boolean => bearsOn(battle.edition, boon, action, struck, feet);
  const lent = attacker.effects.filter((one) => one.boon?.hits?.some(lands) && adds(one.boon));
  const own = ownBoonsOf(attacker).filter((boon) => boon.hits && adds(boon));
  const marked = (target?.effects ?? []).filter(
    ({ from, boon }) => from === attacker.id && boon?.marked && !(boon.markedBy === 'weapon' && struck.spell)
  );
  const every = struck.spell || action.to === 'ranged' ? [] : everyOf(attacker, action);
  const isKept = (mark: OnceMark): boolean => struck.kept?.includes(mark) === true;
  const once: Record<OnceMark, DamageRoll[]> = {
    sneaked: target && !isKept('sneaked') ? sneakOf(battle, attacker, target, action, struck) : [],
    blessed: target && !isKept('blessed') ? blessingOf(battle, attacker, action, struck) : [],
    preyed: isKept('preyed') ? [] : onceOf(battle, attacker, target, action, struck),
  };
  const less = isSizedBlow(battle.edition, action) && boonsOf(attacker).find(({ blowsLess }) => blowsLess)?.blowsLess;
  return {
    ...(less ? { less } : {}),
    damage: [
      ...chargeOf(attacker, action),
      ...critDiceOf(battle, attacker, target, action, struck),
      ...once.sneaked,
      ...once.blessed,
      ...(struck.brutal ? [{ dice: struck.brutal, type: 'same' as const }] : []),
      ...lent.flatMap((one) => one.boon?.hits ?? []),
      ...own.flatMap((boon) => boon.hits ?? []),
      ...marked.flatMap((one) => one.boon?.marked ?? []),
      ...(isSworn(attacker, target, action) ? [SWORN_HARM] : []),
      ...every,
      ...twentyOf(attacker),
      ...once.preyed,
    ],
    spent: lent.filter((one) => one.boon?.once === true),
    once: Object.fromEntries(
      ONCE_MARKS.flatMap((mark) =>
        once[mark].length > 0 ? [[mark, once[mark].map(({ dice }) => dice).join('+')]] : []
      )
    ),
  };
}

/** Marks what a blow deals once a turn as dealt. */
export function useUp(attacker: Fighter, { once }: BlowRiders): void {
  for (const mark of ONCE_MARKS) if (once[mark] !== undefined) attacker.spent[mark] = true;
}

/**
 * What of the attacker's that is dealt once a turn it keeps for another blow, asked of each as the blow hits: the books
 * say that it may be dealt, and leave to it with which. One left to itself deals it at once. What goes with the first
 * hit of a turn whatever its wielder would is not asked about (see `CreatureTrait.compels`).
 */
export function keptBack(
  battle: Battle,
  attacker: Fighter,
  target: Fighter | undefined,
  action: AttackAction,
  struck: BlowStruck,
  at: string
): readonly OnceMark[] {
  const { once } = ridersOf(battle, attacker, target, action, struck);
  return ONCE_MARKS.filter((mark) => {
    const trait = traitOf(attacker, ONCE_A_TURN[mark]);
    if (once[mark] === undefined || !trait || trait.compels) return false;
    const about = { is: 'struck', who: attacker.id, at, name: action.name } as const;
    const option = { id: trait.name, name: trait.name, dice: `+${once[mark]}` };
    return !decidesEachTime(battle, attacker, about, option, () => true);
  });
}

/** An effect with what rides on the blow added to its damage, and with what is to be taken off that. */
export function withRiders(hit: HitEffect, { damage, less }: BlowRiders): HitEffect {
  const lessened = less ? { ...hit, lessBy: less } : hit;
  return damage.length > 0 ? { ...lessened, damage: [...(hit.damage ?? []), ...damage] } : lessened;
}
