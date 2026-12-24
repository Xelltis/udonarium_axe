import type { Battle, Beat, StandingSpell } from '@axe/domain/rules5e/battle';
import { type Footing, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { isFlameless } from '@axe/domain/rules5e/foul-weather';
import { hasHands } from '@axe/domain/rules5e/grappling';
import { isUnderwater } from '@axe/domain/rules5e/immersion';
import { putOutHeld, putOutLying } from '@axe/domain/rules5e/lamp-stock';
import { isOpenFlame, type Lamp, lampOf, lampsBurning, letLampGo } from '@axe/domain/rules5e/lamps';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { cellsSpread } from '@axe/domain/rules5e/standing-spells';
import { blownOver } from '@axe/domain/rules5e/winds';

/** The chance that a gust puts out a flame that has something about it, as that of a lantern has. */
const CHANCE_IN_GUST = 0.5;

/** All the cells there are. */
const EVERYWHERE = { has: (): boolean => true };

/** What puts out the flames on some cells: those out in the open, and those of lanterns as well by chance, for a gust. */
export interface Quenching {
  readonly cells: { has(cell: number): boolean };
  /** What the gust goes by, which a lantern is put out by or not once and for all. */
  readonly gust?: string;
}

/**
 * Has the flames be as whatever is about has them: the light of one who has died, or has no hands any more, on the floor
 * where it is; and those out that what lies where they burn puts out: every one under water, those out in the open where
 * it sleets, and in a gust, but one of a lantern half of the time only; and in rain or wind (see `isFlameless`).
 */
export function settleLamps(battle: Battle, draw: Draw): Beat[] {
  const fallen = battle.fighters.flatMap((one) =>
    one.lamp && !one.gone && (one.dead || !hasHands(battle, one)) ? letLampGo(battle, one, 'falls') : []
  );
  const isSunk = (spot: Footing): boolean => isUnderwater(battle, spot);
  const drowned = battle.fighters.flatMap((one) =>
    lampOf(one) && isSunk(one) ? putOutHeld(battle, one, 'doused') : []
  );
  for (const lying of battle.lights?.lying ?? [])
    if (isSunk({ at: lying.at, span: 1 })) drowned.push(...putOutLying(battle, lying, lying.by, 'doused'));
  return [
    ...fallen,
    ...drowned,
    ...(isFlameless(battle) ? douseLamps(battle, { cells: EVERYWHERE }, draw) : []),
    ...battle.standing.flatMap((standing) => douseLamps(battle, quenchingOf(battle, standing), draw)),
  ];
}

/** What a spell left puts out of the flames there are, or nothing. */
function quenchingOf(battle: Battle, standing: StandingSpell): Quenching | undefined {
  const { spell, from } = standing;
  const douses = battle.spellOf(spell)?.douses;
  if (douses === 'gust') return { cells: blownOver(battle, standing), gust: `${spell}/${from}` };
  return douses ? { cells: new Set(cellsSpread(battle, standing)) } : undefined;
}

/** Has the lights on some cells go out by what puts them out there. */
export function douseLamps(battle: Battle, by: Quenching | undefined, draw: Draw): Beat[] {
  if (!by) return [];
  return dousedWhere(battle, by, (lamp) => goesOut(lamp, by, draw));
}

/** Has every light there is on some cells go out, those of lanterns among them. */
export function smother(battle: Battle, cells: Quenching['cells']): Beat[] {
  return dousedWhere(battle, { cells }, () => true);
}

/** Whether any light burns on some cells. */
export function burnsOn(battle: Battle, cells: Quenching['cells']): boolean {
  return lampsBurning(battle).some(({ spot }) => footprintOf(battle.ground.grid, spot).some((cell) => cells.has(cell)));
}

function dousedWhere(battle: Battle, by: Quenching, isOut: (lamp: Lamp) => boolean): Beat[] {
  const beats: Beat[] = [];
  for (const one of battle.fighters) {
    const lamp = lampOf(one);
    if (!lamp || !footprintOf(battle.ground.grid, one).some((cell) => by.cells.has(cell))) continue;
    if (isOut(lamp)) beats.push(...putOutHeld(battle, one, 'doused'));
    else one.lamp = braving(lamp, by);
  }
  for (const lying of battle.lights?.lying ?? []) {
    if (!by.cells.has(lying.at)) continue;
    if (isOut(lying)) beats.push(...putOutLying(battle, lying, lying.by, 'doused'));
    else if (battle.lights) {
      const lit = battle.lights.lying.map((one) => (one === lying ? braving(lying, by) : one));
      battle.lights = { ...battle.lights, lying: lit };
    }
  }
  return beats;
}

function goesOut({ id, braved }: Lamp, { gust }: Quenching, draw: Draw): boolean {
  if (isOpenFlame(id)) return true;
  return gust !== undefined && braved !== gust && draw() < CHANCE_IN_GUST;
}

/** A light that has come through a gust, or through what puts out no flame but one out in the open. */
function braving<T extends Lamp>(lamp: T, { gust }: Quenching): T {
  return gust === undefined || lamp.braved === gust ? lamp : { ...lamp, braved: gust };
}
