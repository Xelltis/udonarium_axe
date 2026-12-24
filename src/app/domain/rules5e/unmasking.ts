import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import type { EndingDeed } from '@axe/domain/rules5e/rules-data';

/** The skill somebody goes unseen by. */
const STEALTH = 'stealth';

/** What lies on a creature that is over as it moves by itself. */
const isOverByMoving = ({ boon }: EffectOn): boolean => boon?.endsOnAct === 'stirs';

/** What lies on a creature that is over right after it does anything at all with its turn, or a reaction. */
const isOverByAnything = (one: EffectOn): boolean => one.boon?.endsOnAct === 'any' || isOverByMoving(one);

/**
 * Whether a creature has done something with its turn or a reaction since it stood as told that ends an effect, all of
 * its blows struck: a bonus action ends none that is over by moving.
 */
function endedByActing(one: Fighter, was: Pick<Fighter, 'spent' | 'reacted'>, effect: EffectOn): boolean {
  const { spent, reacted } = one;
  if ((reacted && !was.reacted) || (spent.bonus && !was.spent.bonus && !isOverByMoving(effect))) return true;
  const isUnderWay = (spent.pending?.length ?? 0) > 0;
  return spent.action === true && !isUnderWay && (!was.spent.action || (was.spent.pending?.length ?? 0) > 0);
}

/**
 * Has something done in a fight, and ends what lay on anybody as it began that is over right after they take an action,
 * a bonus action or a reaction (see `BoonGiven.endsOnAct`), all the blows of an action of several being one of those.
 */
export function unmasked(battle: Battle, done: () => Beat[]): Beat[] {
  const under = battle.fighters.flatMap((one) => {
    const effects = one.effects.filter(isOverByAnything);
    return effects.length > 0 ? [{ one, effects, was: { spent: { ...one.spent }, reacted: one.reacted } }] : [];
  });
  const beats = done();
  return under.reduce(
    (all, { one, effects, was }) => [
      ...all,
      ...laidBare(one, (effect) => effects.includes(effect) && endedByActing(one, was, effect)),
    ],
    beats
  );
}

/** Ends what lies on somebody only till it does a deed (see `BoonGiven.endsOnAct`). */
export function endByDoing(fighter: Fighter, deed: EndingDeed): Beat[] {
  return dropEffects(fighter, ({ boon }) => Array.isArray(boon?.endsOnAct) && boon.endsOnAct.includes(deed));
}

/** Ends what is over on somebody as it moves by itself (see `BoonGiven.endsOnAct`). */
export function unmaskByMoving(fighter: Fighter): Beat[] {
  return laidBare(fighter, isOverByMoving);
}

/** Ends what is over on somebody right after an action, a bonus action or a reaction, or as it moves, with no fight on. */
export function unmaskByDoing(fighter: Fighter): Beat[] {
  return laidBare(fighter, isOverByAnything);
}

/** Ends the same on one whose turn ends in the midst of an action of several blows, that being over with it. */
export function unmaskAtEnd(fighter: Fighter): Beat[] {
  return (fighter.spent.pending?.length ?? 0) > 0 ? laidBare(fighter, isOverByAnything) : [];
}

/** Takes some of what lies on a creature off it, and what that made better of its going unseen with it. */
function laidBare(fighter: Fighter, which: (one: EffectOn) => boolean): Beat[] {
  const quieter = fighter.effects.filter(which).reduce((sum, { boon }) => sum + (boon?.checks?.[STEALTH] ?? 0), 0);
  if (fighter.hidden !== undefined) fighter.hidden -= quieter;
  return dropEffects(fighter, which);
}
