import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import type { SpellCast, Use } from '@axe/domain/rules5e/blows';
import type { SmallAction } from '@axe/domain/rules5e/rules-data';
import { reshapedBy } from '@axe/domain/rules5e/shape-ways';
import { formFor } from '@axe/domain/rules5e/shapes';
import { harmARound, mightOf } from '@axe/domain/rules5e/summons';

/** What a hit point more is worth to somebody in a shape, against what a hit point of harm to a foe is. */
const HIT_POINT = 0.5;

/** What one more hit point spares, for a new shape to be worth an action: less than so many is not. */
const LEAST_GAINED = 10;

/**
 * What turning those a spell of a fighter's keeps in a shape into others comes to, and whom of them: the hit points the
 * new shapes have over what is left of the old, where they have any of their own, and how much mightier they are.
 */
export function bestReshaping(battle: Battle, fighter: Fighter, { cast }: Use): { worth: number; targets: string[] } {
  const none = { worth: 0, targets: [] };
  if (!cast?.spell.shape) return none;
  const each = battle.fighters.flatMap((one) => {
    const worth = worthOfReshaping(battle, fighter, cast, one);
    return worth > 0 ? [{ worth, id: one.id }] : [];
  });
  return each.reduce(
    (all, { worth, id }) => ({ worth: all.worth + worth, targets: [...all.targets, id] }),
    none as { worth: number; targets: string[] }
  );
}

function worthOfReshaping(battle: Battle, fighter: Fighter, { spell }: SpellCast, target: Fighter): number {
  const { shape: asked } = spell;
  const { form: was, creature } = target;
  if (!asked || !was || asked.on === 'self' || target.side !== fighter.side) return 0;
  if (!reshapedBy(fighter, target, spell.id)) return 0;
  const form = formFor(battle, fighter, asked, target, was.id);
  const gained = form && was.hp !== undefined ? form.hp - was.hp : 0;
  if (!form || gained < LEAST_GAINED) return 0;
  return Math.max(0, gained * HIT_POINT + mightOf(form) - mightOf(creature));
}

/**
 * What going back to its own shape is worth to one that may leave the one a spell keeps it in: what it deals more a
 * round as itself, once nothing is left of the hit points that came with the shape.
 */
export function worthOfLeavingShape({ effects, unshaped, creature, tempHp }: Fighter, { ends }: SmallAction): number {
  const isKept = effects.some(({ quits, name }) => quits === true && ends?.includes(name));
  if (!isKept || !unshaped || tempHp > 0) return 0;
  return Math.max(0, harmARound(unshaped) - harmARound(creature));
}

/** Whether something of a side's own has turned a foe of it into something weaker, which it is best left as. */
export function isTurnedBy({ fighters }: Battle, { side }: Fighter, { form, effects }: Fighter): boolean {
  if (!form) return false;
  return effects.some(
    ({ shapes, from }) => shapes === true && fighters.some((one) => one.id === from && one.side === side)
  );
}
