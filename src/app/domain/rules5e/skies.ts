import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import type { BattleGround } from '@axe/domain/rules5e/battle-ground';
import type { SpellsAction } from '@axe/domain/rules5e/rules-data';

/** Whether a fighter knows a spell that is of no use but under the sky (see `SkyAsked`). */
function knowsOneOfTheSky({ spellOf }: Battle, { creature }: Fighter): boolean {
  return [...(creature.actions ?? []), ...(creature.bonus ?? [])]
    .filter((one): one is SpellsAction => one.kind === 'spells')
    .some(({ spells }) => spells.some(({ spell }) => spellOf(spell)?.sky?.needed === true));
}

/**
 * The ground as it would be with the sky over it, to tell what a fighter could do there and cannot here: the ground
 * itself where that makes no difference to it.
 */
export function underSky(battle: Battle, fighter: Fighter): BattleGround {
  const { ground } = battle;
  return ground.outdoors || !knowsOneOfTheSky(battle, fighter) ? ground : { ...ground, outdoors: true };
}
