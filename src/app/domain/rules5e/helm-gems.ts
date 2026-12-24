import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isStillCreature } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { BRILLIANT_HELM, DIAMONDS, GEMS, HELM_LIGHT } from '@axe/domain/rules5e/brilliant-helm';
import { askSaves } from '@axe/domain/rules5e/harm';
import { breakItem, gearOn } from '@axe/domain/rules5e/item-charges';
import { trueName } from '@axe/domain/rules5e/item-names';
import { partOf } from '@axe/domain/rules5e/item-stores';
import type { SaveAsked } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';
import { usesLeftOf } from '@axe/domain/rules5e/stores';

/** How hard the beams of light such a helm goes up in are to get away from, and how far they go, in feet. */
const BEAMS_DC = 17;
const BEAMS = 60;

function wearersIn(battle: Battle): Fighter[] {
  return battle.fighters.filter((one) => gearOn(one).some((id) => trueName(id) === BRILLIANT_HELM));
}

/**
 * Has the helms about shed light while any of the undead is near one with a diamond in it, and be no more than helms as
 * the last of their gems is gone.
 */
export function settleHelms(battle: Battle): Beat[] {
  return wearersIn(battle).flatMap((one) => {
    if (GEMS.every((gem) => usesLeftOf(one, gem) < 1)) return breakItem(battle, one, BRILLIANT_HELM, 'gone');
    const isNear = battle.fighters.some(
      (other) =>
        other.creature.type === 'undead' &&
        isStillCreature(other) &&
        feetBetween(battle.ground.grid, one, other) <= HELM_LIGHT
    );
    const isLit = isNear && !one.dead && usesLeftOf(one, DIAMONDS) > 0;
    const name = partOf(BRILLIANT_HELM, 'light');
    const isOn = one.effects.some((effect) => effect.name === name);
    if (isLit && !isOn) one.effects.push({ name, from: one.id, boon: { sheds: { bright: 0, dim: HELM_LIGHT } } });
    if (!isLit && isOn) one.effects = one.effects.filter((effect) => effect.name !== name);
    return [];
  });
}

/**
 * Rolls for the helm of one that has taken fire damage for failing a save against a spell: on a 1 of a d20 beams of light
 * go out of it at everybody near but its wearer, as hard as there are gems left in it, and it is destroyed.
 */
export function flareUp(battle: Battle, who: Fighter, draw: Draw): Beat[] {
  if (!wearersIn(battle).includes(who)) return [];
  const face = rollDie(20, draw);
  if (face !== 1) return [{ is: 'flares', who: who.id, name: BRILLIANT_HELM, face }];
  const count = GEMS.reduce((sum, gem) => sum + usesLeftOf(who, gem), 0);
  const struck = battle.fighters.filter(
    (one) => one !== who && isStillCreature(one) && feetBetween(battle.ground.grid, who, one) <= BEAMS
  );
  const damage = [{ dice: `${count}`, type: 'radiant' as const }];
  const asked: SaveAsked = { save: 'dex', dc: BEAMS_DC, byMagic: true, fail: { damage } };
  return [
    { is: 'flares', who: who.id, name: BRILLIANT_HELM, face, count },
    ...breakItem(battle, who, BRILLIANT_HELM, 'gone'),
    ...askSaves(battle, who, struck, asked, { name: BRILLIANT_HELM, origin: who }, draw),
  ];
}
