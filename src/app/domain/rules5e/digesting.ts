import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf } from '@axe/domain/rules5e/battle';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { inflict } from '@axe/domain/rules5e/harm';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { comeOut, heldInside, swallowedOn } from '@axe/domain/rules5e/swallowing';

/**
 * What being inside of a creature does to those in there as its turn begins or ends, and to one as its own begins, by
 * what each says (see `Swallowing.at`); what does it once throws whoever lives through that up again.
 */
export function digest(battle: Battle, fighter: Fighter, when: 'start' | 'end', draw: Draw): Beat[] {
  const beats: Beat[] = [];
  if (when === 'start') beats.push(...harmInside(battle, fighter, 'own', draw));
  for (const one of heldInside(battle, fighter)) {
    const on = swallowedOn(one);
    if (!on) continue;
    const { once } = on.swallowed;
    if (once && when === 'end' && on.fresh) {
      on.fresh = undefined;
      continue;
    }
    beats.push(...harmInside(battle, one, when, draw));
    if (once && when === 'end') beats.push(...comeOut(battle, one, 'thrownUp'));
  }
  return beats;
}

/** Deals somebody what being inside of the creature it is in does to it at a time. */
function harmInside(battle: Battle, one: Fighter, at: 'start' | 'end' | 'own', draw: Draw): Beat[] {
  const on = swallowedOn(one);
  const holder = fighterOf(battle, one.within ?? '');
  if (!on || !holder || (on.swallowed.at ?? 'start') !== at || !on.swallowed.damage) return [];
  const { name, from: by } = on;
  return inflict(battle, holder, one, { damage: on.swallowed.damage }, { name, by }, {}, draw);
}

/**
 * Has each creature dealt so much in the turn that ends by those inside of it that it may not keep them down (see
 * `Swallowing.upset`) make its save of that, and throw all of them up where it does not.
 */
export function throwUp(battle: Battle, draw: Draw): Beat[] {
  return battle.fighters.flatMap((holder): Beat[] => {
    const churned = holder.churned ?? 0;
    holder.churned = undefined;
    if (churned === 0 || holder.dead || holder.gone) return [];
    const inside = heldInside(battle, holder);
    const on = inside.map(swallowedOn).find((one) => one?.swallowed.upset);
    const { upset } = on?.swallowed ?? {};
    if (!on || !upset || churned < upset.least) return [];
    const { beat, made } = rollSave(battle, holder, 'con', upset.dc, { name: on.name, by: undefined }, draw);
    return made ? [beat] : [beat, ...inside.flatMap((one) => comeOut(battle, one, 'thrownUp'))];
  });
}
