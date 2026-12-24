import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween, type Footing } from '@axe/domain/rules5e/battle-ground';
import { calledStill } from '@axe/domain/rules5e/called-out-of';
import { canSeeAt } from '@axe/domain/rules5e/conditions';
import { besideElement } from '@axe/domain/rules5e/elements';
import type { Spell } from '@axe/domain/rules5e/rules-data';

/**
 * Whether a caster has those a spell calls up appear where it chooses: neither those that rise out of something, which
 * do where that is, nor those that take a while to come, nor one that another it called turns into where that stands,
 * nor a copy, which comes to be beside the one it is of.
 */
export function isPlaced(battle: Battle, caster: Fighter, spell: Spell): boolean {
  const { summon: asked } = spell;
  if (spell.kind !== 'summon' || !asked || asked.copies || asked.comesIn || asked.outOf) return false;
  return asked.alone !== 'turns' || calledStill(battle, caster, spell.id).length < 1;
}

/**
 * Where those a spell calls up may appear, wherever there is room for them: within its range, or within 10 feet of what
 * it comes out of there (see `SummonAsked.element`), and where its caster sees for one that has that so (see
 * `Spell.spotSeen`); anywhere, for those nobody chooses a place for.
 */
export function mayAppearAt(battle: Battle, caster: Fighter, spell: Spell): (spot: Footing) => boolean {
  if (!isPlaced(battle, caster, spell)) return () => true;
  const { range = 0, spotSeen, summon } = spell;
  const { grid } = battle.ground;
  const isNear = summon?.element
    ? besideElement(battle, caster, summon.element, range)
    : (spot: Footing) => feetBetween(grid, caster, spot) <= range;
  return (spot) => isNear(spot) && (!spotSeen || canSeeAt(battle, caster, spot));
}
