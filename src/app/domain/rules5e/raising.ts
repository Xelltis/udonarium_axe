import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { grant, heal } from '@axe/domain/rules5e/harm';
import { countsAsOneOf } from '@axe/domain/rules5e/kin';
import { growBack } from '@axe/domain/rules5e/lopping';
import type { BoonGiven, RaiseAsked, Spell } from '@axe/domain/rules5e/rules-data';
import { ABILITIES } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';

/** The seconds a round of a fight is. */
const ROUND_S = 6;

/** What raising one long dead does to whoever does it, till they finish a long rest. */
const TAXED: BoonGiven = {
  noSpells: true,
  attacksBadly: true,
  checksBadly: true,
  savesBadly: [...ABILITIES],
  until: 'longRest',
};

/** Whether the body of somebody is kept as it was as it died (see `BoonGiven.reposes`). */
export function isInRepose({ effects }: Pick<Fighter, 'effects'>): boolean {
  return effects.some(({ boon }) => boon?.reposes === true);
}

/**
 * How long somebody has been dead, in seconds, as what raises the dead counts it: what was counted before the fight
 * going on, and the rounds of that since, none of it while its body is kept as it was.
 */
export function deadSeconds({ round }: Pick<Battle, 'round'>, fighter: Fighter): number {
  const before = fighter.deadFor ?? 0;
  if (!fighter.dead || isInRepose(fighter)) return before;
  return before + Math.max(0, round - (fighter.diedOn ?? 1)) * ROUND_S;
}

/**
 * Whether a spell that raises the dead raises somebody as things stand: one who has not been dead for longer than it
 * reaches back, of a kind it raises, and whose body is whole enough for it, a head being missed by all but what makes
 * the body anew and dust being a body to few (see `RaiseAsked`, `Spell.raisesDust`); one whose
 * body has risen as something else has none left there either, and one whose soul somebody keeps has none to come back
 * (see `Fighter.soulKept`).
 */
export function raises(battle: Pick<Battle, 'round'>, spell: Spell, fighter: Fighter): boolean {
  const { raises: asked, raisesDust, only } = spell;
  if (!fighter.dead || fighter.soulKept || fighter.called || (only && !countsAsOneOf(fighter.creature, only)))
    return false;
  if ((fighter.dust && !raisesDust) || (fighter.headless && !asked?.remakes)) return false;
  if (fighter.risen === 'body' && !asked?.remakes) return false;
  if (asked?.spareUndead && fighter.creature.type === 'undead') return false;
  return deadSeconds(battle, fighter) <= (asked?.within ?? Infinity);
}

/** Throws for the people somebody comes back of, where its body is made anew (see `RaiseAsked.anew`). */
function bodyDrawn(anew: NonNullable<RaiseAsked['anew']>, draw: Draw): { face: number; as: string } {
  const sides = Math.max(...anew.map(([upTo]) => upTo));
  for (;;) {
    const face = rollDie(sides, draw);
    const as = anew.find(([upTo]) => face <= upTo)?.[1];
    if (as !== undefined) return { face, as };
  }
}

/**
 * Raises somebody from the dead by a spell, with as many hit points as that gives back, or all it has, and under what
 * coming back from the dead does to it, where the spell is of those that is an ordeal by (see `RaiseAsked`); and lays
 * on whoever casts it what raising one so long dead does to them, where it does. Of what people its body is, where that
 * is made anew, is told alone: what it can do stays as it was.
 */
export function raiseUp(battle: Battle, caster: Fighter, spell: Spell, target: Fighter, draw: Draw): Beat[] {
  const { whole, remakes, ordeal, taxes = Infinity, anew } = spell.raises ?? {};
  const isTaxing = deadSeconds(battle, target) >= taxes;
  for (const key of ['dead', 'diedOn', 'deadFor', 'dust', 'risen', 'waking', 'saved', 'failed', 'steady'] as const)
    delete target[key];
  if (remakes) {
    delete target.headless;
    growBack(target);
  }
  target.effects = target.effects.filter(({ boon }) => !boon?.reposes);
  const amount = whole ? target.maxHp : (spell.hp ?? 1);
  const beats = [...thaw(target), ...heal(battle, target, amount, spell.id, caster.id)];
  if (target.hp < 1) target.hp = Math.min(target.maxHp, amount);
  if (anew) {
    const wrought = { is: 'reborn' as const, ...bodyDrawn(anew, draw) };
    beats.push({ is: 'works', who: target.id, name: spell.id, wrought });
  }
  const from = { name: spell.id, by: caster.id };
  if (ordeal) beats.push(...grant(battle, target, { ordeal, until: 'cured' }, from, draw));
  if (isTaxing) beats.push(...grant(battle, caster, TAXED, from, draw));
  return beats;
}

/** Has one less taken off the d20 tests of somebody raised from the dead, as it finishes a long rest. */
export function easeOrdeal(fighter: Fighter): Beat[] {
  for (const one of fighter.effects) {
    if (one.boon?.ordeal) one.boon = { ...one.boon, ordeal: one.boon.ordeal - 1 };
  }
  return dropEffects(fighter, ({ boon }) => boon?.ordeal === 0);
}

/**
 * Has so many rounds go by for one who lies dead with no fight on: they count towards how long it has been, but for
 * those its body is kept as it was; and what lies on it for a time runs out, with nobody told of it. One the cold made
 * a statue of thaws in that time.
 */
export function lieDead(fighter: Fighter, rounds: number): Beat[] {
  const kept = Math.max(0, ...fighter.effects.flatMap(({ boon, turns }) => (boon?.reposes ? [turns ?? Infinity] : [])));
  fighter.diedOn = undefined;
  fighter.deadFor = (fighter.deadFor ?? 0) + Math.max(0, rounds - kept) * ROUND_S;
  for (const one of fighter.effects) if (one.turns !== undefined) one.turns -= rounds;
  fighter.effects = fighter.effects.filter(({ turns }) => turns === undefined || turns > 0);
  if (fighter.statue === undefined) return [];
  fighter.statue -= rounds;
  return fighter.statue > 0 ? [] : thaw(fighter);
}

/** Has the ice be gone that somebody dead was a statue of, where it was one. */
function thaw(fighter: Fighter): Beat[] {
  if (fighter.statue === undefined) return [];
  delete fighter.statue;
  return [{ is: 'thaws', who: fighter.id }];
}

/**
 * Counts how long everybody who lies dead has as a fight ends that was fought to some round, for it to be known once
 * the rounds of that are counted no more.
 */
export function countDead({ round, fighters, about = [] }: Pick<Battle, 'round' | 'fighters' | 'about'>): void {
  for (const one of [...fighters, ...about]) if (one.dead) one.deadFor = deadSeconds({ round }, one);
}
