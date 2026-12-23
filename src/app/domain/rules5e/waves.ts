import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, isUp, spellLeft } from '@axe/domain/rules5e/battle';
import {
  FEET_A_CELL,
  type Footing,
  footprintOf,
  GROUND,
  groundIs,
  isInWave,
  type Place,
  type Spot,
  wayToward,
} from '@axe/domain/rules5e/battle-ground';
import { shiftAlong } from '@axe/domain/rules5e/carried-along';
import { speedOf } from '@axe/domain/rules5e/conditions';
import { grant } from '@axe/domain/rules5e/harm';
import type { EffectArea, Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { endSpell } from '@axe/domain/rules5e/save-holds';
import { cellsOfStanding } from '@axe/domain/rules5e/standing-spells';
import { besideOf, highOfWave } from '@axe/domain/rules5e/tides';

/** What a turn of a wave's does to the board: whom it has in it or comes over, in the order it does. */
interface Swept {
  readonly whom: readonly Fighter[];
  readonly beats: Beat[];
}

/** Whether somebody is in a wave a spell left: any of its space, no higher up than the wave stands. */
function isInWaveLeft(battle: Battle, standing: StandingSpell, spell: Spell, one: Footing): boolean {
  if ((one.up ?? 0) >= highOfWave(spell, standing)) return false;
  const cells = cellsOfStanding(battle, standing);
  return footprintOf(battle.ground.grid, one).some((cell) => cells.has(cell));
}

/** The way a wave goes, straight across itself and away from its caster, who may have come round to the other side of it. */
function wayOf(battle: Battle, caster: Fighter, toward: Spot, middle: Spot): Spot {
  const { cols } = battle.ground.grid;
  const off = {
    x: middle.x - ((caster.at % cols) + caster.span / 2),
    y: middle.y - (Math.floor(caster.at / cols) + caster.span / 2),
  };
  return off.x * toward.x + off.y * toward.y < 0 ? { x: -toward.x, y: -toward.y } : toward;
}

/** The middle of a wave that has not moved yet, and the way across it, as its caster put it. */
export function waveFrom(battle: Battle, caster: Footing, at: number): Pick<StandingSpell, 'middle' | 'toward'> {
  const { grid } = battle.ground;
  const middle = { x: (at % grid.cols) + 0.5, y: Math.floor(at / grid.cols) + 0.5 };
  return { middle, toward: wayToward(grid, caster, at) };
}

/**
 * The cells a wave is on with its middle at a point, as it runs on from those it was on over the open ground next to them:
 * none where nothing of it is on the board any more, and nothing told where what stands about it lets it go no farther.
 */
function runOn(
  battle: Battle,
  area: EffectArea,
  was: readonly number[],
  middle: Spot,
  way: Spot
): number[] | undefined {
  const { ground } = battle;
  const { cols, rows } = ground.grid;
  const isIn = (cell: number): boolean =>
    isInWave(area, { x: (cell % cols) + 0.5 - middle.x, y: Math.floor(cell / cols) + 0.5 - middle.y }, way);
  const near = new Set(was);
  for (const cell of near) {
    for (const next of besideOf(ground, cell))
      if (!near.has(next) && isIn(next) && !groundIs(ground, next, GROUND.solid | GROUND.door)) near.add(next);
  }
  const cells = [...near].filter(isIn);
  if (cells.length > 0) return cells;
  return Array.from({ length: cols * rows }, (_, cell) => cell).some(isIn) ? undefined : [];
}

/**
 * Has a wave its caster left go on away from it as a turn of its own comes (see `WaveAsked`), five feet at a time, with
 * everybody in it but its caster, each as far as there is room for it; whoever's space it comes over is in it from then
 * on. One with nothing of it left on the board is over.
 */
export function sweepOn(battle: Battle, caster: Fighter, standing: StandingSpell, spell: Spell): Swept {
  const { wave, area } = spell;
  const { cells, middle, toward } = standing;
  if (!wave || !area || !cells || !middle || !toward) return { whom: [], beats: [] };
  const way = wayOf(battle, caster, toward, middle);
  const isIn = (one: Fighter): boolean => !one.dead && !one.gone && isInWaveLeft(battle, standing, spell, one);
  const swept = new Set(battle.fighters.filter(isIn));
  const ways = new Map<Fighter, number[]>();
  const { cols } = battle.ground.grid;
  const ahead = ({ at }: Fighter): number => (at % cols) * way.x + Math.floor(at / cols) * way.y;
  let steps = 0;
  for (; steps < wave.moves / FEET_A_CELL; steps++) {
    const [was, is] = [steps, steps + 1].map((nth) => ({
      x: Math.round(middle.x - 0.5 + way.x * nth),
      y: Math.round(middle.y - 0.5 + way.y * nth),
    }));
    const next = { x: middle.x + way.x * (steps + 1), y: middle.y + way.y * (steps + 1) };
    const on = runOn(battle, area, standing.cells ?? [], next, way);
    if (!on) break;
    const carried = [...swept].filter((one) => one !== caster && isIn(one)).sort((a, b) => ahead(b) - ahead(a));
    for (const one of carried) {
      const from = one.at;
      if (shiftAlong(battle, one, is.x - was.x, is.y - was.y) && one.at !== from)
        ways.set(one, [...(ways.get(one) ?? [from]), one.at]);
    }
    standing.cells = on;
    standing.middle = next;
    for (const one of battle.fighters) if (isIn(one)) swept.add(one);
  }
  const feet = steps * FEET_A_CELL;
  const beats: Beat[] = [
    ...(feet > 0 ? [{ is: 'drift' as const, who: caster.id, spell: spell.id, feet }] : []),
    ...[...ways].map(([one, on]): Beat => ({ is: 'walk', who: one.id, way: on, feet: 0, how: 'along' })),
  ];
  return { whom: [...swept], beats };
}

/** Has the waves a caster left stand lower as a turn of its ends on which they went on, and be over at no height at all. */
export function ebb(battle: Battle, caster: Fighter): Beat[] {
  return [...battle.standing].flatMap((standing): Beat[] => {
    const spell = standing.from === caster.id ? spellLeft(battle.spellOf, standing) : undefined;
    if (!spell?.wave || (standing.stage ?? 1) < 2) return [];
    standing.ebbed = (standing.ebbed ?? 0) + 1;
    if (highOfWave(spell, standing) > 0 && standing.cells?.length) return [];
    const over: Beat = { is: 'fade', who: caster.id, spell: standing.spell };
    return [over, ...endSpell(battle, caster.id, standing.spell, standing)];
  });
}

/**
 * Has a creature whose turn it is find out whether it gets to move in the wave it is in, by a check of strength
 * (athletics) against the difficulty of the spell: one that fails it does not move till its turn is over. Asked as its
 * turn begins, and as it comes into one from where it was.
 */
export function struggle(battle: Battle, fighter: Fighter, draw: Draw, from?: Place): Beat[] {
  if (!isUp(fighter) || battle.standing.length < 1 || speedOf(battle, fighter) === 0) return [];
  const caught = battle.standing.find((standing) => {
    const spell = spellLeft(battle.spellOf, standing);
    if (!spell?.wave || !isInWaveLeft(battle, standing, spell, fighter)) return false;
    return !from || !isInWaveLeft(battle, standing, spell, { ...fighter, at: from.at, up: from.up });
  });
  if (!caught || !fighterOf(battle, caught.from)) return [];
  const { spell: name, dc, level } = caught;
  const roll = rollCheck(battle, fighter, { ability: 'str', skill: 'athletics', to: 'swim', dc, name }, draw);
  const made = roll.total >= dc;
  const beats: Beat[] = [{ is: 'save', who: fighter.id, name, ability: 'str', dc, roll, made, check: true }];
  const still = { speedTimes: 0, until: 'turnEnd' } as const;
  return made ? beats : [...beats, ...grant(battle, fighter, still, { name, by: caught.from, level }, draw)];
}
