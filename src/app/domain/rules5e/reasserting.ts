import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween, hasLine } from '@axe/domain/rules5e/battle-ground';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { calledStill } from '@axe/domain/rules5e/called-out-of';
import type { Spell, SummonWay } from '@axe/domain/rules5e/rules-data';
import { mightOf, waysAt } from '@axe/domain/rules5e/summons';

/** How little of its time one who sees to that itself waits for, in rounds, before it takes hold of its dead again: two hours. */
const NEAR_ITS_END = 1200;
/** The same for what is cast at night alone: as long as from one night to the next, for it not to come too late: 13 hours. */
const TILL_NEXT_NIGHT = 7800;

/**
 * Those a caster has made rise by a spell and has under it still, that are near enough for it to be cast on them again,
 * so that they stay under it for as long as if it had only now made them.
 */
export function heldBy(battle: Battle, caster: Fighter, spell: Pick<Spell, 'id' | 'range'>): Fighter[] {
  const { ground } = battle;
  return calledStill(battle, caster, spell.id).filter(
    (one) => !one.gone && feetBetween(ground.grid, caster, one) <= (spell.range ?? 0) && hasLine(ground, caster, one)
  );
}

function heldWays({ spell, level }: Pick<SpellCast, 'spell' | 'level'>): SummonWay[] {
  return spell.summon ? waysAt(spell.summon, spell.level, level) : [];
}

/** How many a cast takes hold of again at the most, whichever kind they are of. */
export function mostHeld(cast: Pick<SpellCast, 'spell' | 'level'>): number {
  return Math.max(1, ...heldWays(cast).map(({ count }) => count));
}

/** Whether a cast takes hold of some again all at once: of a kind it may, or of kinds it may together, and no more of them. */
export function mayHoldAll(battle: Battle, caster: Fighter, cast: SpellCast, whom: readonly Fighter[]): boolean {
  const held = heldBy(battle, caster, cast.spell);
  if (whom.length < 1 || !whom.every((one) => held.includes(one))) return false;
  return heldWays(cast).some(
    ({ count, ids = [] }) => whom.length <= count && whom.every(({ creature }) => ids.includes(creature.id))
  );
}

/** Has a caster take hold again of some it has made rise: they are under it for as long as if that were only now. */
export function holdAgain(battle: Battle, caster: Fighter, cast: SpellCast, whom: readonly Fighter[]): Beat[] {
  const { spell } = cast;
  if (!mayHoldAll(battle, caster, cast, whom)) return [];
  const turns = spell.summon?.lasts;
  for (const one of whom) {
    one.effects = one.effects.map((effect) => (isHold(effect, caster, spell.id) ? { ...effect, turns } : effect));
  }
  return [{ is: 'works', who: caster.id, name: spell.id, wrought: { is: 'reasserted', many: whom.length } }];
}

function isHold({ binds, name, from }: EffectOn, caster: Fighter, spell: string): boolean {
  return binds === true && name === spell && from === caster.id;
}

/**
 * Whom one who sees to that itself takes hold of again by a cast: nobody while all of them are its own for a while yet;
 * and then as much might as it may at once, those whose time runs out the soonest among those alike before others.
 */
export function heldAgain(battle: Battle, caster: Fighter, cast: SpellCast): Fighter[] {
  const left = (one: Fighter): number =>
    one.effects.find((effect) => isHold(effect, caster, cast.spell.id))?.turns ?? Infinity;
  const soon = cast.spell.summon?.atNight ? TILL_NEXT_NIGHT : NEAR_ITS_END;
  const held = heldBy(battle, caster, cast.spell).filter((one) => left(one) <= soon);
  const might = (some: readonly Fighter[]): number => some.reduce((sum, { creature }) => sum + mightOf(creature), 0);
  const each = heldWays(cast).map(({ count, ids = [] }) =>
    held
      .filter(({ creature }) => ids.includes(creature.id))
      .sort((a, b) => left(a) - left(b) || mightOf(b.creature) - mightOf(a.creature))
      .slice(0, count)
  );
  return each.sort((a, b) => might(b) - might(a))[0] ?? [];
}
