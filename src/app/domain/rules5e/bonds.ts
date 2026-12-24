import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { dropEffects } from '@axe/domain/rules5e/conditions';

/** Ends the bonds between creatures (see `BoonGiven.bond`) that are too far apart, or one of whom is dead or down. */
export function settleBonds(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one) =>
    dropEffects(one, ({ from, boon }) => {
      if (boon?.bond === undefined) return false;
      const giver = fighterOf(battle, from);
      if (one.dead || !giver || giver.dead || giver.gone || giver.hp <= 0) return true;
      return feetBetween(battle.ground.grid, giver, one) > boon.bond;
    })
  );
}

/** Ends the bonds by a spell of a creature it is cast on again, to whoever gave it one and to those it gave one. */
export function partBonds(battle: Battle, target: Fighter, name: string): Beat[] {
  return battle.fighters.flatMap((one) =>
    dropEffects(
      one,
      (effect) =>
        effect.name === name && effect.boon?.bond !== undefined && (one === target || effect.from === target.id)
    )
  );
}

/** Ends what lasts no longer than till a creature drops to 0 hit points, as it does: on it, and its bonds to others. */
export function endAsDown(battle: Battle, fighter: Fighter): Beat[] {
  return battle.fighters.flatMap((one) =>
    dropEffects(one, ({ from, boon }) =>
      one === fighter ? boon?.tillDown === true : boon?.bond !== undefined && from === fighter.id
    )
  );
}
