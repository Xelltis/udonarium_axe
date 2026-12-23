import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { isUnderwater } from '@axe/domain/rules5e/immersion';
import type { Festering } from '@axe/domain/rules5e/rules-data';
import { ownOf } from '@axe/domain/rules5e/struck-things';

/**
 * What being on fire is by the newer rules: harm as each turn begins, till it is put out, which one does on itself by
 * lying down and rolling on the ground. The older rules have each thing that sets one alight say its own.
 */
export const BURNING: Festering = {
  kind: 'fire',
  damage: [{ dice: '1d4', type: 'fire' }],
  tended: { how: 'douse', rolls: true },
};

/** Whether something that lies on somebody is a flame, which water puts out: on the one it is on, or on a thing there. */
export function isAflame(on: EffectOn): boolean {
  return on.festers?.tended?.how === 'douse' || ownOf(on)?.alight === true;
}

/** Puts out every flame on somebody, and on the things that hold it. */
export function quench(one: Fighter): Beat[] {
  for (const on of one.effects) if (on.thing && ownOf(on)?.alight) on.thing = { ...on.thing, alight: undefined };
  return dropEffects(one, ({ festers }) => festers?.tended?.how === 'douse');
}

/** Puts out every flame on whoever is under water altogether now. */
export function quenchUnderwater(battle: Battle): Beat[] {
  return battle.fighters
    .filter((one) => !one.gone && one.within === undefined && one.effects.some(isAflame) && isUnderwater(battle, one))
    .flatMap(quench);
}
