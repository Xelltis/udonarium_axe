import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { foesOf, friendsOf, isUp, orderIn, spellLeft } from '@axe/domain/rules5e/battle';
import {
  type BattleGround,
  cellsOfArea,
  feetBetween,
  footprintOf,
  GROUND,
  groundIs,
} from '@axe/domain/rules5e/battle-ground';
import { areaOfSpell } from '@axe/domain/rules5e/blows';
import { shove } from '@axe/domain/rules5e/harm';
import { isInWater, isUnderwater, swimsWell } from '@axe/domain/rules5e/immersion';
import type { WaterRuled } from '@axe/domain/rules5e/ruled-water';
import type { EffectArea, Spell } from '@axe/domain/rules5e/rules-data';
import { averageOf, type Draw } from '@axe/domain/rules5e/rules-dice';
import { filledShare, trenchesLeft } from '@axe/domain/rules5e/trenches';

/**
 * How far about its middle a whirlpool goes round, how wide and deep the water has to be for one, and what it draws in.
 */
const WHIRL_AROUND = 25;
const WHIRL_CELLS = 10;
const WHIRL_DEEP = 25;
const DRAWN_FROM = 25;
const DRAWN = 10;

/**
 * What going under is worth to have a foe do, as a share of its weight, and how much more a friend counts than a foe.
 */
const DRENCHED = 0.15;
const FRIENDS_WEIGH = 1.3;

/** The cells of a board about one that touch it by a side. */
export function besideOf({ grid }: BattleGround, cell: number): number[] {
  const { cols, rows } = grid;
  const [col, row] = [cell % cols, Math.floor(cell / cols)];
  const near: [number, number][] = [
    [col - 1, row],
    [col + 1, row],
    [col, row - 1],
    [col, row + 1],
  ];
  return near.filter(([x, y]) => x >= 0 && y >= 0 && x < cols && y < rows).map(([x, y]) => y * cols + x);
}

/** How many feet deep the water of a board is in a cell of its own, with nothing holding it up or apart. */
function restingDepth({ waters }: BattleGround, cell: number): number {
  return waters?.get(cell) ?? 0;
}

/** The cells in an area that the water in it is on as it runs over: that water, and all the open ground it gets to. */
function floodedFrom(ground: BattleGround, cells: ReadonlySet<number>, spills: boolean): number[] {
  const wet = [...cells].filter((cell) => restingDepth(ground, cell) > 0);
  if (!spills) return wet;
  const found = new Set(wet);
  for (const cell of found) {
    for (const next of besideOf(ground, cell)) {
      if (cells.has(next) && !groundIs(ground, next, GROUND.solid | GROUND.door)) found.add(next);
    }
  }
  return [...found];
}

/** How high a wave a spell left stands now, in feet (see `WaveAsked`). */
export function highOfWave({ wave, area }: Spell, { ebbed = 0 }: Pick<StandingSpell, 'ebbed'>): number {
  return Math.max(0, (area?.high ?? 0) - ebbed * (wave?.ebbs ?? 0));
}

/**
 * A board with the water on it as the spells left have it: higher by as much as it rises, or gone from where it parts,
 * and as high as a wave stands where one is. An area that is all water has a wave go over it, and no rise. Into a
 * trench no spell holds open any more it has run back as far as it has by now (see `trenchesLeft`). Where a spell froze
 * it, ice lies on it (see `freezeWater`).
 */
export function tidedBy(
  ground: BattleGround,
  standing: readonly Pick<StandingSpell, 'spell' | 'way' | 'stage' | 'cells' | 'ebbed' | 'ice' | 'water' | 'refill'>[],
  spellOf: Battle['spellOf']
): BattleGround {
  const tides = new Map<number, number>();
  const waves = new Map<number, number>();
  const frozen = new Set(standing.flatMap(({ ice, cells = [] }) => (ice ? cells : [])));
  for (const { refill, cells = [] } of standing)
    for (const cell of refill ? cells : [])
      if (restingDepth(ground, cell) > 0)
        tides.set(cell, Math.floor(restingDepth(ground, cell) * filledShare({ refill })));
  for (const one of standing) {
    if (one.refill) continue;
    const spell = one.cells && spellLeft(spellOf, one);
    if (spell?.wave) for (const cell of one.cells ?? []) waves.set(cell, highOfWave(spell, one));
    const tide = spell?.tide;
    if (!tide || !one.cells) continue;
    const cells = new Set(one.cells);
    const deep = (cell: number): number => tides.get(cell) ?? restingDepth(ground, cell);
    if (tide.does === 'parts') for (const cell of cells) if (deep(cell) > 0) tides.set(cell, 0);
    if (tide.does !== 'rises' || [...cells].every((cell) => restingDepth(ground, cell) > 0)) continue;
    for (const cell of floodedFrom(ground, cells, tide.spills === true)) tides.set(cell, deep(cell) + (tide.rise ?? 0));
  }
  if (tides.size + waves.size + frozen.size === 0 && !ground.tides && !ground.waves && !ground.frozen) return ground;
  const { tides: _tides, waves: _waves, frozen: _frozen, ...rest } = ground;
  return {
    ...rest,
    ...(tides.size > 0 ? { tides } : {}),
    ...(waves.size > 0 ? { waves } : {}),
    ...(frozen.size > 0 ? { frozen } : {}),
  };
}

/**
 * Whether there is water in an area put at a cell for a spell that rules it to do anything with, as its way asks: wide
 * and deep enough for it to whirl, and running for it to run another way.
 */
export function mayRuleAt(battle: Battle, caster: Fighter, spell: Spell, area: EffectArea, at: number): boolean {
  const { ground } = battle;
  if (!spell.tide || !ground.waters?.size) return !spell.tide;
  if (spell.tide.does === 'whirls') return isDeepAbout(ground, at);
  const isMoving = (cell: number): boolean => spell.tide?.does !== 'runs' || ground.running?.has(cell) === true;
  return cellsOfArea(ground, area, caster, at).some((cell) => restingDepth(ground, cell) > 0 && isMoving(cell));
}

/** Whether the water a spell already rules may do by it what one of its ways has it do, where that lies. */
export function mayRuleOn(battle: Battle, caster: Fighter, spell: Spell, { centre }: StandingSpell): boolean {
  const area = areaOfSpell(spell);
  return area !== undefined && centre !== undefined && mayRuleAt(battle, caster, spell, area, centre);
}

/** Whether the water about a cell is wide and deep enough on every side of it for a whirlpool. */
function isDeepAbout(ground: BattleGround, at: number): boolean {
  const { cols, rows } = ground.grid;
  const [left, top] = [(at % cols) - WHIRL_CELLS / 2, Math.floor(at / cols) - WHIRL_CELLS / 2];
  if (left < 0 || top < 0 || left + WHIRL_CELLS > cols || top + WHIRL_CELLS > rows) return false;
  for (let row = top; row < top + WHIRL_CELLS; row++)
    for (let col = left; col < left + WHIRL_CELLS; col++)
      if (restingDepth(ground, row * cols + col) < WHIRL_DEEP) return false;
  return true;
}

/**
 * Where a spell that rules water does it in one of its ways: all of its area, or as far about as a whirlpool goes
 * round.
 */
export function reachOfTide(spell: Spell, area: EffectArea): EffectArea {
  return spell.tide?.does === 'whirls' ? { shape: 'sphere', size: WHIRL_AROUND, range: area.range } : area;
}

/**
 * The cells a spell that rules water lies on in one of its ways (see `reachOfTide`), and in a whirlpool only the water.
 */
function cellsRuled(battle: Battle, caster: Fighter, spell: Spell, area: EffectArea, at: number): number[] {
  const cells = cellsOfArea(battle.ground, reachOfTide(spell, area), caster, at);
  return spell.tide?.does === 'whirls' ? cells.filter((cell) => restingDepth(battle.ground, cell) > 0) : cells;
}

/**
 * Has the water in the area of a spell do what its caster has it do from now on, in place of what it did, held apart no
 * more running back over the next round: and where it whirls, whatever is in it near the whirlpool is drawn toward the
 * middle of that.
 */
export function ruleWater(
  battle: Battle,
  caster: Fighter,
  { spell, way, water }: { readonly spell: Spell; readonly way?: string; readonly water?: WaterRuled },
  left: StandingSpell,
  area: EffectArea,
  draw: Draw
): Beat[] {
  if (left.centre === undefined) return [];
  if (spell.tide?.does !== 'parts')
    battle.standing.push(...trenchesLeft(battle.spellOf, [left], orderIn(battle).length));
  left.way = way;
  const { rise, toward = spell.tide?.does === 'runs' ? 'east' : undefined } = spell.tide ?? {};
  if (water || toward) left.water = { ...left.water, ...water, ...(toward ? { toward } : {}) };
  left.cells = cellsRuled(battle, caster, spell, area, left.centre);
  battle.ground = tidedBy(battle.ground, battle.standing, battle.spellOf);
  const beats: Beat[] = [
    {
      is: 'tide',
      who: caster.id,
      name: spell.id,
      ...(way ? { way } : {}),
      ...(rise ? { rise } : {}),
      ...(toward ? { toward } : {}),
    },
  ];
  if (spell.tide?.does !== 'whirls') return beats;
  const middle = { ...caster, at: left.centre, span: 1, up: undefined };
  const near = battle.fighters.filter(
    (one) =>
      !one.gone && isInWater(battle, one) && feetBetween(battle.ground.grid, one, middle) <= WHIRL_AROUND + DRAWN_FROM
  );
  return [...beats, ...near.flatMap((one) => shove(battle, middle, one, -DRAWN, { name: spell.id }, draw))];
}

/**
 * What having water do one thing in some cells is worth to a caster: a whirlpool, what it harms those in it by, and
 * water that rises, that those are under it then who do not swim. It counts against it as well as for it.
 */
export function worthOfTide(
  battle: Battle,
  caster: Fighter,
  { spell, way, water }: { readonly spell: Spell; readonly way?: string; readonly water?: WaterRuled },
  area: EffectArea,
  at: number
): number {
  if (!mayRuleAt(battle, caster, spell, area, at)) return 0;
  const { ground } = battle;
  const cells = new Set(cellsRuled(battle, caster, spell, area, at));
  const isIn = (one: Fighter): boolean => footprintOf(ground.grid, one).some((cell) => cells.has(cell));
  const does = spell.tide?.does;
  const harm = (spell.fail?.damage ?? []).reduce((sum, { dice }) => sum + averageOf(dice), 0);
  const after =
    does === 'rises' ? tidedBy(ground, [{ spell: spell.id, way, water, cells: [...cells] }], battle.spellOf) : ground;
  const drenched = (one: Fighter): boolean =>
    !swimsWell(one) && isUnderwater({ ...battle, ground: after }, one) && !isUnderwater(battle, one);
  const each = (one: Fighter): number => {
    if (!isUp(one) || !isIn(one)) return 0;
    if (does === 'whirls') return isInWater(battle, one) ? Math.min(one.hp, harm * 1.5) : 0;
    return does === 'rises' && drenched(one) ? DRENCHED * Math.min(40, 4 + one.maxHp * 0.35) : 0;
  };
  const sum = (some: readonly Fighter[]): number => some.reduce((all, one) => all + each(one), 0);
  return sum(foesOf(battle, caster)) - sum([caster, ...friendsOf(battle, caster)]) * FRIENDS_WEIGH;
}
