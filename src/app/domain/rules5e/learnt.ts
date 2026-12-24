import { proficiencyOf } from '@axe/domain/rules5e/gear-kit';
import { isTool } from '@axe/domain/rules5e/proficiencies';
import type { Creature } from '@axe/domain/rules5e/rules-data';

/**
 * A creature with what it has been taught since it was put together, by the days it gave to that: the languages it knows
 * besides, and the tools it is proficient with now.
 */
export function withLearnt(creature: Creature, learnt: readonly string[] | undefined): Creature {
  if (!learnt || learnt.length < 1) return creature;
  const { tongues = [], tools = {} } = creature;
  const tongue = learnt.filter((one) => !isTool(one) && !tongues.includes(one));
  const tool = learnt.filter((one) => isTool(one) && !Object.hasOwn(tools, one));
  const bonus = proficiencyOf(creature);
  return {
    ...creature,
    ...(tongue.length > 0 ? { tongues: [...tongues, ...tongue] } : {}),
    ...(tool.length > 0 ? { tools: { ...tools, ...Object.fromEntries(tool.map((one) => [one, bonus])) } } : {}),
  };
}
