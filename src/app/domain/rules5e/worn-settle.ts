import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { homeOf, isUp } from '@axe/domain/rules5e/battle';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { gripOf, hasShieldUp, isInHand } from '@axe/domain/rules5e/grips';
import { breakItem, gearOn } from '@axe/domain/rules5e/item-charges';
import { trueName } from '@axe/domain/rules5e/item-names';
import { isInBrightLight } from '@axe/domain/rules5e/light-sources';
import { rousedBySlaying } from '@axe/domain/rules5e/magic-rings';

/**
 * Has those with a cloak they fly by in the dark do so while no bright light is on them and both their hands are free to
 * hold it by the edges, and no more once either is over (see `CreatureTrait.gloomWings`); and ends what lasts only as
 * long as something is in the hand of whoever it is on (see `BoonGiven.whileHeld`).
 */
export function settleHeldUp(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one) => {
    const wings = one.creature.traits?.find(({ gloomWings }) => gloomWings !== undefined);
    if (wings) spreadWings(battle, one, wings.name, wings.gloomWings ?? 0);
    return dropEffects(one, ({ boon }) => boon?.whileHeld !== undefined && !isInHand(one, boon.whileHeld));
  });
}

function spreadWings(battle: Battle, one: Fighter, name: string, fly: number): void {
  const isOn = one.effects.some((effect) => effect.name === name && effect.boon?.fly !== undefined);
  const mayFly = isUp(one) && !isInBrightLight(battle, one) && gripOf(battle, one).length < 1 && !hasShieldUp(one);
  if (mayFly === isOn) return;
  if (mayFly) one.effects.push({ name, from: one.id, boon: { fly } });
  else one.effects = one.effects.filter((effect) => !(effect.name === name && effect.boon?.fly !== undefined));
}

/**
 * Rouses the rings of elemental command that those who fought somebody wear, as that one is slain, by the older rules:
 * those linked to the plane it was of (see `rousedBySlaying`).
 */
export function rouseRings(battle: Battle, slain: Fighter): Beat[] {
  if (battle.edition !== '5.1') return [];
  return battle.fighters.flatMap((one) => {
    if (homeOf(one) === homeOf(slain) || !isUp(one)) return [];
    const ring = gearOn(one).find((id) => rousedBySlaying(trueName(id), slain.creature));
    const roused = ring && rousedBySlaying(trueName(ring), slain.creature);
    return ring && roused ? breakItem(battle, one, trueName(ring), roused) : [];
  });
}
