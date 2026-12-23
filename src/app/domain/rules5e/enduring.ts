import { decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { traitOf } from '@axe/domain/rules5e/conditions';
import { keeperOf } from '@axe/domain/rules5e/protectors';
import { rageOn } from '@axe/domain/rules5e/raging';
import type { CreatureTrait } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** What would leave somebody no hit points: how much in all, how much of it is left past that, and whether it is no damage. */
export interface Felling {
  sum: number;
  past: number;
  loss?: boolean;
}

/** What one that would have no hit points left comes to: how many it has after all, where it holds on, and what is told. */
export interface Endured {
  left?: number;
  beats: Beat[];
}

/**
 * Has what of a creature keeps it on its feet do so as something would leave it no hit points: what a beast has for
 * that against so much damage at once, and else what an adventurer has and will use (see `Enduring`), unless it dies
 * outright of it.
 * What asks a save goes first, as there is more of that to come than of what is done once; and what the book of
 * somebody else does for it last (see `keeperOf`).
 */
export function endure(battle: Battle, target: Fighter, { sum, past, loss }: Felling, draw: Draw): Endured {
  const beats: Beat[] = [];
  const holdOn = ({ name }: CreatureTrait, left: number): Endured => {
    const hp = Math.min(left, target.maxHp);
    return { left: hp, beats: [...beats, { is: 'endures', who: target.id, name, hp }] };
  };
  const relentless = loss ? undefined : traitOf(target, 'relentless');
  if (relentless && !target.used[relentless.name] && sum <= (relentless.upTo ?? Infinity)) {
    target.used[relentless.name] = 1;
    return holdOn(relentless, 1);
  }
  if (past >= target.maxHp) return { beats };
  const own = (target.creature.traits ?? []).filter(({ endures }) => endures && (!endures.raging || rageOn(target)));
  for (const trait of own.sort((a, b) => Number(!a.endures?.save) - Number(!b.endures?.save))) {
    const { name, endures, perDay } = trait;
    const times = target.used[name] ?? 0;
    if (!endures || times >= (perDay ?? Infinity)) continue;
    const about = { is: 'falls', who: target.id, name } as const;
    if (!decides(battle, target, about, { id: name, name }, () => true)) continue;
    target.used[name] = times + 1;
    if (endures.save) {
      const { ability, dc, more } = endures.save;
      const rolled = rollSave(battle, target, ability, dc + more * times, { name, by: target.id }, draw);
      beats.push(rolled.beat);
      if (!rolled.made) continue;
    }
    return holdOn(trait, endures.leaves);
  }
  const keeper = keeperOf(battle, target);
  if (!keeper) return { beats };
  keeper.by.used[keeper.trait.name] = 1;
  return holdOn(keeper.trait, 1);
}
