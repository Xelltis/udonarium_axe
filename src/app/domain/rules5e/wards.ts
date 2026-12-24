import type { Battle, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf } from '@axe/domain/rules5e/battle';
import {
  cellsOfArea,
  FEET_A_CELL,
  type Footing,
  footprintOf,
  heightsReached,
  type Stretch,
} from '@axe/domain/rules5e/battle-ground';
import { stopsMagic } from '@axe/domain/rules5e/cube-faces';
import type { EffectArea, Spell } from '@axe/domain/rules5e/rules-data';

/**
 * What a spell or another piece of magic is to what keeps magic out: which it is, its level, and where it was cast
 * from.
 */
export interface MagicCast {
  readonly spell: Spell;
  readonly level: number;
  /** The cell its caster stood on as it was cast; nothing where that is not known. */
  readonly castAt?: number;
}

/**
 * Whether what a spell leaves about its caster keeps something from coming in: magic, all of it or that of some spells,
 * or creatures (see `Spell.stills`, `Spell.shutsOut`, `Spell.hedges`).
 */
export function isWard({ stills, shutsOut, hedges, barrier }: Spell): boolean {
  return stills === true || shutsOut !== undefined || hedges !== undefined || barrier !== undefined;
}

/** Whether a spell left keeps magic out of its area. */
function keepsMagicOut(battle: Battle, { spell }: StandingSpell): boolean {
  const { stills, shutsOut, barrier } = battle.spellOf(spell) ?? {};
  return stills === true || shutsOut !== undefined || barrier !== undefined;
}

/**
 * The cells what keeps something off covers now: where it goes about with its caster, those the caster stands on among
 * them, and those of the walls it comes to, which it opens where they are of magic it keeps out.
 */
export function coveredCells(battle: Battle, standing: StandingSpell): readonly number[] {
  if (standing.cells) return standing.cells;
  const area = battle.spellOf(standing.spell)?.area;
  const source = fighterOf(battle, standing.from);
  if (!area || !source || source.gone) return [];
  const about = cellsOfArea(battle.ground, area, source, source.at, { walls: true });
  return [...footprintOf(battle.ground.grid, source), ...about];
}

/** Whether something so high up is as high as some heights. */
export function isAmong({ low, high }: Stretch, up = 0): boolean {
  return up >= low && up <= high;
}

/**
 * The heights the foot of something of a span may be at for it to be in what a spell left: where the wall it raised
 * stands, or else as far as its area reaches, which is as large as it was cast.
 */
export function heightsIn(
  battle: Battle,
  standing: StandingSpell,
  span: number,
  area: EffectArea | undefined = battle.spellOf(standing.spell)?.area
): Stretch {
  const { wall, centre } = standing;
  if (wall) {
    const { up = 0, high, flat } = wall;
    return { low: up - (span - 1) * FEET_A_CELL, high: up + (flat ? 0 : high) - FEET_A_CELL };
  }
  const source = fighterOf(battle, standing.from);
  if (!area || !source) return { low: -Infinity, high: Infinity };
  return heightsReached(area, source, centre ?? source.at, span);
}

/**
 * Whether what keeps magic out keeps out some magic: one that stills all magic, any but what is no magic, what it does
 * nothing to and another of its kind; and one that shuts out the spells of some levels, those of so high a level or
 * lower cast from outside its area, a level more for each level of slot it was cast from above its own.
 */
function keepsOut(
  battle: Battle,
  ward: StandingSpell,
  cells: ReadonlySet<number>,
  { spell, level, castAt }: MagicCast
): boolean {
  const { stills, shutsOut, dome, barrier, level: least = 0 } = battle.spellOf(ward.spell) ?? {};
  if (barrier) return !spell.barrier && stopsMagic(barrier, spell);
  if (stills) return !spell.mundane && !spell.stills && !spell.unstilled;
  if (!shutsOut || spell.notSpell) return false;
  if (castAt !== undefined && cells.has(castAt) && !dome) return false;
  const more = dome ? 0 : Math.max(0, ward.level - least);
  return (shutsOut.byItsOwn ? spell.level : level) <= shutsOut.upTo + more;
}

/**
 * The cells some magic does not come into, as what keeps magic out lies now; nothing where nothing does. What is cast
 * in a dome goes no farther than that, and what keeps magic out never keeps out what it is itself.
 */
function shutTo(battle: Battle, cast: MagicCast, itself?: StandingSpell): ReadonlySet<number> | undefined {
  let shut: Set<number> | undefined;
  for (const ward of battle.standing) {
    if (ward === itself || !keepsMagicOut(battle, ward)) continue;
    const cells = new Set(coveredCells(battle, ward));
    if (!keepsOut(battle, ward, cells, cast)) continue;
    shut ??= new Set();
    const isWithin = cast.castAt !== undefined && cells.has(cast.castAt) && !battle.spellOf(ward.spell)?.stills;
    const beyond = isWithin ? [...battle.ground.cells.keys()].filter((cell) => !cells.has(cell)) : cells;
    for (const cell of beyond) shut.add(cell);
  }
  return shut;
}

/** What a spell left is to what keeps magic out. */
function castOf(battle: Battle, { spell, level, castAt }: StandingSpell): MagicCast | undefined {
  const found = battle.spellOf(spell);
  return found && { spell: found, level, castAt };
}

/**
 * Those of the cells of a spell left that it does anything on: all of them, but for those something keeps its magic out
 * of (see `keepsOut`).
 */
export function openCells(
  battle: Battle,
  standing: StandingSpell,
  cells: readonly number[] = standing.cells ?? []
): readonly number[] {
  const cast = castOf(battle, standing);
  const shut = cast && shutTo(battle, cast, standing);
  return shut ? cells.filter((cell) => !shut.has(cell)) : cells;
}

/** Whether somebody stands, with any of its space, where some magic does nothing. */
export function isShutOut(battle: Battle, target: Footing, cast: MagicCast): boolean {
  const shut = shutTo(battle, cast);
  return shut !== undefined && footprintOf(battle.ground.grid, target).some((cell) => shut.has(cell));
}

/** The spell left that stills all magic where a space is, with any of it; nothing where none does. */
export function stillerAt(battle: Battle, spot: Footing): StandingSpell | undefined {
  return battle.standing.find((standing) => {
    if (battle.spellOf(standing.spell)?.stills !== true) return false;
    const cells = new Set(coveredCells(battle, standing));
    return footprintOf(battle.ground.grid, spot).some((cell) => cells.has(cell));
  });
}

/** The cell a caster casts from now, for what keeps out the spells cast from outside of it. */
export function castFrom(battle: Battle, by: string | undefined): number | undefined {
  return by === undefined ? undefined : fighterOf(battle, by)?.at;
}
