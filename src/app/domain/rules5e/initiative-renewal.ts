import { decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { heal, tellOf } from '@axe/domain/rules5e/harm';
import { throwFor } from '@axe/domain/rules5e/inspired-dice';
import { type Draw } from '@axe/domain/rules5e/rules-dice';
import { giveUsesBack, mostUsesOf, usesLeftOf } from '@axe/domain/rules5e/stores';

/** The share of its uses one left to itself has to have spent before it takes all of them back once and for all. */
const WORTH_TAKING = 0.5;

/**
 * Gives one who has rolled for who acts first what its features give it back by that (see
 * `CreatureTrait.onInitiative`): those that do it of themselves, and those it may do so often alone, which it is asked
 * about or settles for itself.
 */
export function renewAtInitiative(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  const done: string[] = [];
  for (const { name, onInitiative, perDay } of fighter.creature.traits ?? []) {
    if (!onInitiative || (onInitiative.unless !== undefined && done.includes(onInitiative.unless))) continue;
    const { pool, upTo, ifNone, heals } = onInitiative;
    const most = mostUsesOf(fighter.creature, pool) ?? 0;
    const left = usesLeftOf(fighter, pool);
    if (left >= Math.min(most, upTo ?? most) || (ifNone && left > 0)) continue;
    if (perDay !== undefined) {
      if ((fighter.used[name] ?? 0) >= perDay) continue;
      const takes = decides(
        battle,
        fighter,
        { is: 'order', who: fighter.id, name },
        { id: name, name, left: perDay - (fighter.used[name] ?? 0) },
        () => most - left >= most * WORTH_TAKING
      );
      if (!takes) continue;
      fighter.used[name] = (fighter.used[name] ?? 0) + 1;
    }
    done.push(name);
    beats.push({ is: 'regains', who: fighter.id, name, pool, count: giveUsesBack(fighter, pool, upTo) });
    if (!heals) continue;
    const thrown = throwFor(battle, fighter, heals, name, draw, tellOf(beats));
    beats.push(...heal(battle, fighter, thrown.total, name, fighter.id, thrown));
  }
  return beats;
}
