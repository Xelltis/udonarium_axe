import type { Battle, EffectOn } from '@axe/domain/rules5e/battle';
import type { Footing } from '@axe/domain/rules5e/battle-ground';

/**
 * The space of what a spell sent out that made somebody afraid, as that one is afraid of it as well as of its caster;
 * nothing for any other fear, nor once it is gone.
 */
export function sentAlong(battle: Battle, { name, from }: EffectOn): Footing | undefined {
  const { at, up } = battle.standing.find((one) => one.spell === name && one.from === from) ?? {};
  return at === undefined ? undefined : { at, span: 1, ...(up ? { up } : {}) };
}
