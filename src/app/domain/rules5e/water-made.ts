import { type Battle, type Beat, type Fighter, foesOf, isUp, type StandingSpell } from '@axe/domain/rules5e/battle';
import { cellsOfArea, FEET_A_CELL, feetBetween, footprintOf, hasLine } from '@axe/domain/rules5e/battle-ground';
import { isAflame, quench } from '@axe/domain/rules5e/burning';
import { douseLamps } from '@axe/domain/rules5e/lamps-doused';
import type { DamageRoll, EffectArea, Spell } from '@axe/domain/rules5e/rules-data';
import { averageOf, type Draw } from '@axe/domain/rules5e/rules-dice';
import { endSpell } from '@axe/domain/rules5e/save-holds';
import { harmOfGallon, splash } from '@axe/domain/rules5e/soaking';
import { leaveOut } from '@axe/domain/rules5e/standing-gaps';
import { cellCount } from '@axe/domain/tabletop/fog/cell-grid';

/** What water made or unmade does in a cube, beside in a vessel: rain that puts out flames, or fog that is gone. */
export type WaterWork = 'rains' | 'dries';

export const WATER_WORKS: readonly WaterWork[] = ['rains', 'dries'];

/** The spells whose areas are of fog, as both books have it; those of gas or of smoke are none. */
const OF_FOG: ReadonlySet<string> = new Set(['fog-cloud', 'cloudkill']);

/** How many of its turns something is reckoned to go on harming somebody, where nobody puts an end to it. */
const TURNS_ON = 2;

/** Whether such a spell has anything to do anywhere: a flame out in the open, one water harms, or fog. */
export function mayWater(battle: Battle, does: WaterWork): boolean {
  if (does === 'dries') return battle.standing.some(isFog);
  return (
    battle.standing.some(({ alight = [] }) => alight.length > 0) ||
    battle.fighters.some((one) => one.effects.some(isAflame) || (isUp(one) && harmOfGallon(one).length > 0))
  );
}

/** Whether the middle of the cube may be put at a cell by somebody from where it stands. */
export function mayWaterAt({ ground }: Battle, caster: Fighter, { range = 0 }: Spell, at: number): boolean {
  if (at < 0 || at >= cellCount(ground.grid)) return false;
  const spot = { at, span: 1 };
  return feetBetween(ground.grid, caster, spot) <= range && hasLine(ground, caster, spot);
}

/** Has such a spell do what it does in a cube with its middle at a cell. */
export function waterAt(
  battle: Battle,
  caster: Fighter,
  { id }: Spell,
  does: WaterWork,
  area: EffectArea,
  at: number,
  draw: Draw
): Beat[] {
  const cells = new Set(cellsOfArea(battle.ground, area, caster, at));
  const is = does === 'rains' ? 'rained' : 'dried';
  const told: Beat = { is: 'works', who: caster.id, name: id, wrought: { is, at } };
  if (does === 'dries') return [told, ...dryUp(battle, cells)];
  const wet = battle.fighters.flatMap((one) => splash(battle, one, gallonsOn(battle, one, area, cells), draw));
  return [told, ...douse(battle, cells), ...douseLamps(battle, { cells }, draw), ...wet];
}

/** The gallons of water that fall as rain over the whole of the cube. */
const GALLONS = 10;

/** How many of the gallons that fall over a cube fall on somebody: as much of them as it takes up of the cube. */
function gallonsOn(battle: Battle, one: Fighter, { size }: EffectArea, cells: ReadonlySet<number>): number {
  if (one.within !== undefined || one.gone) return 0;
  const under = footprintOf(battle.ground.grid, one).filter((cell) => cells.has(cell)).length;
  return (GALLONS * under) / (size / FEET_A_CELL) ** 2;
}

/**
 * Puts out every flame out in the open on some cells: what burns those there on and on, where that can be put out, the
 * things on fire that hold them, and the webs that burn, which are not burnt away then.
 */
export function douse(battle: Battle, cells: ReadonlySet<number>): Beat[] {
  for (const standing of battle.standing) {
    if (!standing.alight) continue;
    const alight = standing.alight
      .map((one) => ({ ...one, cells: one.cells.filter((cell) => !cells.has(cell)) }))
      .filter((one) => one.cells.length > 0);
    standing.alight = alight.length > 0 ? alight : undefined;
  }
  return battle.fighters.flatMap((one) => {
    if (one.gone || one.within !== undefined || !footprintOf(battle.ground.grid, one).some((cell) => cells.has(cell)))
      return [];
    return quench(one);
  });
}

/** Has the fog on some cells be gone for good, a spell being over where none of its own is left. */
function dryUp(battle: Battle, cells: ReadonlySet<number>): Beat[] {
  return battle.standing.filter(isFog).flatMap((one) => {
    const left = (one.cells ?? []).filter((cell) => !cells.has(cell));
    if (left.length === one.cells?.length) return [];
    if (left.length < 1) return endSpell(battle, one.from, one.spell, one);
    leaveOut(one, cells);
    return [];
  });
}

/**
 * What such a spell is worth to one left to itself, and where it is best put: over the friend for whom it does the
 * most, by the harm that would go on otherwise, or over the foe that water harms the most.
 */
export function bestWater(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  does: WaterWork,
  area: EffectArea
): { worth: number; at?: number } {
  let best: { worth: number; at?: number } = { worth: 0 };
  const own = battle.fighters.filter((one) => one.side === caster.side && !one.dead && !one.gone);
  const soaked = foesOf(battle, caster).filter((one) => does === 'rains' && harmOfGallon(one).length > 0);
  for (const { at } of [...own, ...soaked]) {
    if (!mayWaterAt(battle, caster, spell, at)) continue;
    const cells = new Set(cellsOfArea(battle.ground, area, caster, at));
    const helped = own.filter((one) => footprintOf(battle.ground.grid, one).every((cell) => cells.has(cell)));
    const wet = soaked.reduce(
      (sum, one) => sum + Math.floor(gallonsOn(battle, one, area, cells)) * averageHarm(harmOfGallon(one)),
      0
    );
    const worth = helped.reduce((sum, one) => sum + (does === 'rains' ? burnt(one) : choked(battle, one)), wet);
    if (worth > best.worth) best = { worth, at };
  }
  return best;
}

/** What the flames on somebody would go on dealing it. */
function burnt({ effects }: Fighter): number {
  return effects.reduce((sum, { festers }) => sum + (festers?.tended?.how === 'douse' ? dealt(festers.damage) : 0), 0);
}

/** What the fogs somebody is in would go on dealing it. */
function choked(battle: Battle, one: Fighter): number {
  const space = footprintOf(battle.ground.grid, one);
  return battle.standing
    .filter((each) => isFog(each) && each.cells?.some((cell) => space.includes(cell)))
    .reduce((sum, { spell }) => sum + dealt(battle.spellOf(spell)?.fail?.damage), 0);
}

function dealt(damage: readonly DamageRoll[] = []): number {
  return averageHarm(damage) * TURNS_ON;
}

function averageHarm(damage: readonly DamageRoll[]): number {
  return damage.reduce((sum, { dice }) => sum + averageOf(dice), 0);
}

function isFog({ spell, cells }: StandingSpell): boolean {
  return cells !== undefined && OF_FOG.has(spell);
}
