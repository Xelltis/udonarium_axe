import type { Battle, Beat, StandingSpell, StandingWall } from '@axe/domain/rules5e/battle';
import { fighterOf, spellLeft } from '@axe/domain/rules5e/battle';
import { loosenHold } from '@axe/domain/rules5e/conditions';
import { ROUNDS_WITHOUT_END } from '@axe/domain/rules5e/rules-data';

/** Whether what a spell left is a wall of stone its caster still concentrates on. */
function isHeldStone(battle: Battle, one: StandingSpell): boolean {
  if (!one.held || !spellLeft(battle.spellOf, one)?.wall?.stone) return false;
  return fighterOf(battle, one.from)?.holding === one.spell;
}

/**
 * Has the walls of stone whose casters have concentrated on them for their whole time stay for good, as it tells: the
 * spell is over, there is nothing left of it to concentrate on or to dispel, and the stone stands till it is broken. A
 * fight that is over makes none of them so: one with time left goes on as a spell that its caster may let go of.
 */
export function settleStone(battle: Battle): Beat[] {
  const over = battle.standing.filter((one) => one.turns <= 0 && isHeldStone(battle, one));
  return over.map((one): Beat => {
    one.held = undefined;
    one.forGood = true;
    one.turns = ROUNDS_WITHOUT_END;
    const caster = fighterOf(battle, one.from);
    if (caster) loosenHold(caster, battle.fighters, battle.standing);
    return { is: 'outlasts', who: one.from, spell: one.spell };
  });
}

/**
 * The upright walls among what spells left that stay for good; one laid flat, a floor over what is under it, is none.
 */
export function lastingWalls(standing: readonly StandingSpell[]): (StandingSpell & { readonly wall: StandingWall })[] {
  return standing.filter(
    (one): one is StandingSpell & { wall: StandingWall } => one.forGood === true && !!one.wall && !one.wall.flat
  );
}
