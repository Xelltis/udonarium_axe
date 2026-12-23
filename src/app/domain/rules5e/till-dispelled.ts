import type { Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';

/**
 * Has what of a creature is `over` last on till it is dispelled where its spell says so and its caster has concentrated
 * on it for its whole time (see `Spell.outlasts`), which takes it out of what is over: nobody concentrates on it any
 * more, and it runs out no more. One called up so is under nobody from then on, though it stays on the side it is on.
 */
export function lastTillDispelled(fighter: Fighter, over: Set<EffectOn>): Beat[] {
  return [...over].flatMap((one): Beat[] => {
    if (!one.outlasts) return [];
    over.delete(one);
    delete one.outlasts;
    delete one.held;
    delete one.turns;
    if (one.binds) {
      fighter.calledBy = undefined;
      fighter.follows = undefined;
    }
    return [{ is: 'outlasts', who: one.from, spell: one.name }];
  });
}
