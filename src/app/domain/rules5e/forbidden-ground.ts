import { type Battle, type Fighter, settleBack, type StandingSpell } from '@axe/domain/rules5e/battle';
import { cellsOfArea, type Footing } from '@axe/domain/rules5e/battle-ground';
import { cellsInCircle } from '@axe/domain/rules5e/circles';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import { sanctumBetween } from '@axe/domain/rules5e/sanctums';

/** The grounds left that nobody comes into by magic (see `Spell.forbids`). */
function forbiddenGrounds({ standing, spellOf }: Battle): StandingSpell[] {
  return standing.filter(({ spell }) => spellOf(spell)?.forbids === true);
}

/**
 * The ground left that keeps somebody from going by magic from one space to another, or from another plane where the
 * first is none, for the other being on it and the first not; nothing where none does. Going off to another plane is
 * free to all, but from a place that lets nobody over its edge by magic either way (see `Spell.sanctum`).
 */
export function groundShutTo(battle: Battle, from: Footing | null, to: Footing | null): StandingSpell | undefined {
  const sanctum = sanctumBetween(battle, 'going', from, to);
  if (sanctum || !to) return sanctum;
  return forbiddenGrounds(battle).find(
    (one) => cellsInCircle(battle, one, to) > 0 && (from === null || cellsInCircle(battle, one, from) < 1)
  );
}

/** Whether somebody off the plane may come back to nowhere there, all the free space there being on such ground. */
export function isKeptAway(battle: Battle, one: Fighter): boolean {
  const ground = groundShutTo(battle, null, one);
  if (!ground) return false;
  const { at } = one;
  const isAside = settleBack(battle, one, new Set(ground.cells)).length > 0;
  one.at = at;
  return !isAside;
}

/** Whether a spell may forbid the ground about its caster: none of that lies on what one such as it has already. */
export function mayForbid(battle: Battle, caster: Footing, spell: Spell): boolean {
  const others = forbiddenGrounds(battle).filter(({ within }) => within === caster.within);
  const { area } = spell;
  if (others.length < 1 || !area) return true;
  const taken = new Set(others.flatMap(({ cells = [] }) => cells));
  return !cellsOfArea(battle.ground, area, caster, caster.at).some((cell) => taken.has(cell));
}
