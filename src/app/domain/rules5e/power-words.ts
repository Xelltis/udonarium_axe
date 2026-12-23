import { decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canReact, takeReaction } from '@axe/domain/rules5e/battle';
import { dropEffects, hasCondition, isKeptDown } from '@axe/domain/rules5e/conditions';
import type { HitEffect, Spell } from '@axe/domain/rules5e/rules-data';

/** Getting up at once by one's reaction, where a spell lets one. */
export const STANDS_UP = 'Stand Up';

/** The hit points a creature has now: those of the shape it is in, where that has its own. */
function hitPointsOf({ hp, form }: Fighter): number {
  return form?.hp ?? hp;
}

/**
 * What a word of power does to a creature by the hit points it has now (see `Spell.hpAtMost`): it dies, or takes what
 * the word does, or what it does to one with more hit points than that; nothing, where it does nothing to such a one.
 */
export function wordAt(
  { hpAtMost = Infinity, kills, fail = {}, above }: Pick<Spell, 'hpAtMost' | 'kills' | 'fail' | 'above'>,
  target: Fighter
): HitEffect | 'dies' | undefined {
  if (hitPointsOf(target) > hpAtMost) return above;
  return kills ? 'dies' : fail;
}

/**
 * Has one lying down that a word of power healed get up at once, where it has its reaction for that and nothing keeps
 * it down, and it does: one left to itself always does.
 */
export function riseAtWord(battle: Battle, caster: Fighter, target: Fighter, name: string): Beat[] {
  if (!hasCondition(target, 'prone') || isKeptDown(target) || !canReact(target)) return [];
  const option = { id: STANDS_UP, name: STANDS_UP, reaction: true };
  if (!decides(battle, target, { is: 'raised', who: caster.id, name }, option, () => true)) return [];
  takeReaction(target);
  return [
    { is: 'use', who: target.id, name: STANDS_UP, as: 'reaction', targets: [target.id] },
    { is: 'stand', who: target.id },
    ...dropEffects(target, ({ condition }) => condition === 'prone'),
  ];
}
