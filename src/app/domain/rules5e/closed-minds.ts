import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf, fighterOf, hasBoon, homeOf, isImprisoned, ownBoonsOf } from '@axe/domain/rules5e/battle';
import type { BoonGiven, HitEffect, Spell, Veiled } from '@axe/domain/rules5e/rules-data';
import { isInSanctum } from '@axe/domain/rules5e/sanctums';

/**
 * Who would find something out about a creature, by id, and what it does so by: something of an English name, or, where
 * that is all there is to know of it, a spell of divination.
 */
export interface Prying {
  readonly by?: string;
  readonly name?: string;
  readonly divines?: true;
}

/**
 * Whether a mind is closed (see `BoonGiven.closedMind`): its thoughts are not read nor its feelings felt, and no spell
 * tells where it is or watches it from afar.
 */
export function isMindClosed(fighter: Fighter): boolean {
  return hasBoon(fighter, 'closedMind');
}

/**
 * Whether a creature keeps any of some things about itself from whoever would find it out (see `BoonGiven.veils`): not
 * from its own side where it may give leave, nor from what is no spell where spells alone are kept off. One that keeps
 * off divination does so whatever a spell of that school would find out.
 */
export function isVeiled(
  battle: Battle,
  target: Fighter,
  of: readonly Veiled[],
  { by, name, divines }: Prying
): boolean {
  const veils = boonsOf(target).flatMap((boon) => boon.veils ?? []);
  if (veils.length < 1 && !isInSanctum(battle, 'divining', target)) return false;
  const school = divines ? 'divination' : name === undefined ? undefined : battle.spellOf(name)?.school;
  const prier = by === undefined ? undefined : fighterOf(battle, by);
  const isLet = prier !== undefined && homeOf(prier) === homeOf(target);
  if (school === 'divination' && isInSanctum(battle, 'divining', target)) return true;
  return veils
    .filter(({ unlet, spells }) => !(unlet && isLet) && (!spells || school !== undefined))
    .some((veil) => (veil.divination && school === 'divination') || veil.of?.some((one) => of.includes(one)));
}

/**
 * Whether nothing reads what a creature thinks, or whatever else of what goes on in it is said, for its mind being
 * closed or for what it keeps to itself.
 */
export function isUnread(
  battle: Battle,
  target: Fighter,
  prying: Prying,
  of: readonly Veiled[] = ['thoughts']
): boolean {
  return isMindClosed(target) || isVeiled(battle, target, of, prying);
}

/** Whether a check made with a skill is of what somebody means that is hard to tell that of (see `BoonGiven.unreadable`). */
export function isHardToRead(battle: Battle, skill: string | undefined, at: string | undefined): boolean {
  if (skill !== 'insight' || at === undefined) return false;
  const other = fighterOf(battle, at);
  return other !== undefined && hasBoon(other, 'unreadable');
}

/**
 * Whether something finds nothing of a creature it would find out by magic, where it is and whatever is said besides:
 * one whose mind is closed (see {@link isMindClosed}), one that a spell imprisons, or one that keeps any of that from
 * whoever would find it (see {@link isVeiled}).
 */
export function isUnfound(battle: Battle, target: Fighter, prying: Prying, of: readonly Veiled[] = ['place']): boolean {
  return isMindClosed(target) || isImprisoned(target) || isVeiled(battle, target, of, prying);
}

/**
 * Whether nothing watches a creature through the eyes of another: none does one a spell imprisons, nor by the newer
 * rules a closed mind or one that is not watched from afar.
 */
export function isUnwatched(battle: Battle, target: Fighter, watcher: Fighter): boolean {
  if (isImprisoned(target)) return true;
  if (battle.edition === '5.1') return false;
  const name = watcher.effects.find(({ boon }) => boon?.through)?.name;
  return isMindClosed(target) || isVeiled(battle, target, ['sight'], { by: watcher.id, name });
}

/** Whether an effect has whoever comes under it do as somebody else would have it. */
function controls({ gives, conditions = [] }: HitEffect = {}): boolean {
  return gives?.obeys !== undefined || conditions.some(({ sways }) => sways);
}

/**
 * Whether a spell somebody casts on a creature does nothing to it for its mind being closed: by the older rules any of
 * divination, its own and a friend’s too; by the newer any that has it do as its caster would. One of divination
 * does nothing either to a creature that keeps those off but from whoever it lets (see {@link isVeiled}).
 */
export function isShutToSpell(battle: Battle, target: Fighter, by: string | undefined, spell: Spell): boolean {
  if (spell.school === 'divination' && isVeiled(battle, target, [], { by, name: spell.id })) return true;
  if (!isMindClosed(target)) return false;
  return battle.edition === '5.1' ? spell.school === 'divination' : controls(spell.fail);
}

/**
 * Whether something laid on a creature reads its mind, or tells where it is, which does nothing to a closed one nor to
 * one that keeps that to itself.
 */
export function isShutToGift(battle: Battle, target: Fighter, boon: BoonGiven, prying: Prying): boolean {
  if (boon.bared !== undefined && isUnread(battle, target, prying)) return true;
  return boon.tracked === true && (isMindClosed(target) || isVeiled(battle, target, ['place'], prying));
}

/**
 * What lets a creature know where those of some kinds are that finds out another: none of what does so by magic finds
 * one whose mind is closed, by the older rules none that is a spell, and none that is one that a spell imprisons; nor
 * any one that keeps where it is, or of what kind, from it (see {@link isVeiled}).
 */
export function knowsAbout(battle: Battle, fighter: Fighter, other: Fighter): BoonGiven[] {
  const { edition, spellOf } = battle;
  const laid = fighter.effects.flatMap(({ name, boon }) => (boon?.knows ? [{ boon, name }] : []));
  const own = ownBoonsOf(fighter).flatMap((boon) => (boon.knows ? [{ boon, name: undefined }] : []));
  const all = [...laid, ...own];
  if (all.length < 1) return [];
  const isMagicShut = edition !== '5.1' && isMindClosed(other);
  const isSpellShut = isMindClosed(other) || isImprisoned(other);
  return all
    .filter(({ boon: { knows }, name }) => {
      if (knows?.heard) return true;
      if (isMagicShut || (isSpellShut && name !== undefined && spellOf(name))) return false;
      return !isVeiled(battle, other, knows?.kinds ? ['place', 'kind'] : ['place'], { by: fighter.id, name });
    })
    .map(({ boon }) => boon);
}
