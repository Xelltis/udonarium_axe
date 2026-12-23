import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { cellsOfArea, footprintOf, GROUND, groundIs } from '@axe/domain/rules5e/battle-ground';
import { breathesWater } from '@axe/domain/rules5e/breath';
import { bring, grant } from '@axe/domain/rules5e/harm';
import { depthOfWater, isUnderwater } from '@axe/domain/rules5e/immersion';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/**
 * Whether a creature swims on top of the water it is in: it is out of its depth there, and has to come up for air. One
 * that breathes water is taken to be down in it.
 */
export function swimsOnTop(battle: Battle, fighter: Fighter): boolean {
  return isUnderwater(battle, fighter) && !breathesWater(fighter);
}

/**
 * Has a spell freeze the water where it strikes some, in a square about the cell it strikes: ice lies on it for its
 * time, being no spell any more, that bears whoever comes onto it, and those who swam on top of that water are trapped
 * in it till they break free, or it is gone, with the water as it is then once all settles (see `settleStanding`).
 * Nothing comes of it where the spell strikes no water, or water frozen already.
 */
export function freezeWater(
  battle: Battle,
  caster: Fighter,
  { id, freezes }: Spell,
  left: StandingSpell,
  at: number,
  draw: Draw
): Beat[] {
  const { ground } = battle;
  const isOpenWater = (cell: number): boolean =>
    depthOfWater(ground, cell) > 0 && !ground.frozen?.has(cell) && !groundIs(ground, cell, GROUND.solid);
  if (!freezes || !isOpenWater(at)) return [];
  const square = cellsOfArea(ground, { shape: 'cube', size: freezes.across, range: freezes.across }, caster, at);
  const cells = new Set(square.filter(isOpenWater).concat(at));
  const caught = battle.fighters.filter(
    (one) =>
      !one.dead && !one.gone && swimsOnTop(battle, one) && footprintOf(ground.grid, one).some((cell) => cells.has(cell))
  );
  const { rounds, traps } = freezes;
  battle.standing.push({ ...left, cells: [...cells], centre: at, turns: rounds, forGood: true, ice: true });
  const from = { name: id, by: caster.id, turns: rounds, save: { ability: 'str' as const, dc: left.dc } };
  const beats: Beat[] = [{ is: 'icesOver', who: caster.id, spell: id, whom: caught.map((one) => one.id) }];
  for (const one of caught) {
    const { conditions = [], gives, escapes } = traps;
    for (const given of conditions) beats.push(...bring(battle, one, { ...given, until: 'leaves', escapes }, from));
    if (!gives) continue;
    beats.push(...grant(battle, one, { ...gives, until: 'leaves' }, from, draw));
    const on = one.effects.find((effect) => effect.name === id && effect.from === caster.id && effect.boon);
    if (on) Object.assign(on, { escape: left.dc, escapes });
  }
  return beats;
}
