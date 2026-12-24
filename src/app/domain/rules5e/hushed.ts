import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { hasCondition, spellLeft } from '@axe/domain/rules5e/battle';
import {
  type BattleGround,
  type Footing,
  footprintOf,
  GROUND,
  groundIs,
  NEIGHBOURS,
} from '@axe/domain/rules5e/battle-ground';
import { sanctumBetween } from '@axe/domain/rules5e/sanctums';
import { alsoAs } from '@axe/domain/rules5e/shared-senses';
import { openCells } from '@axe/domain/rules5e/wards';
import { cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/** The cells no sound is made in nor goes through, as the spells left lie now (see `Spell.hushes`). */
function hushedCells(battle: Battle): ReadonlySet<number> {
  return new Set(
    battle.standing.flatMap((one) => (spellLeft(battle.spellOf, one)?.hushes ? openCells(battle, one) : []))
  );
}

/** Whether all of a space is where no sound is made, as whoever is there can say no words. */
export function isHushedAt(battle: Battle, spot: Footing): boolean {
  const hush = hushedCells(battle);
  const cells = footprintOf(battle.ground.grid, spot);
  return hush.size > 0 && cells.length > 0 && cells.every((cell) => hush.has(cell));
}

/**
 * Whether a creature hears another, by the sound that one makes where it is: not while it is deaf, nor where the other
 * is wholly where no sound is made, nor where every way the sound has round what stands between them goes through such
 * a place. What stands between them otherwise stops no sound. One that perceives through the senses of another hears by
 * those as well, and by those of a double of its own (see `alsoAs`).
 */
export function hears(battle: Battle, fighter: Fighter, other: Footing): boolean {
  return [fighter, ...alsoAs(battle, fighter)].some((one) => hearsItself(battle, one, other));
}

/** Whether a creature hears another by its own ears (see {@link hears}). */
function hearsItself(battle: Battle, fighter: Fighter, other: Footing): boolean {
  if (hasCondition(fighter, 'deafened') || sanctumBetween(battle, 'sound', fighter, other)) return false;
  const hush = hushedCells(battle);
  if (hush.size === 0) return true;
  const { ground } = battle;
  const outside = (one: Footing): number[] => footprintOf(ground.grid, one).filter((cell) => !hush.has(cell));
  const from = outside(other);
  const to = new Set(outside(fighter));
  if (from.length === 0 || to.size === 0) return false;
  return carries(ground, from, to, hush) || !carries(ground, from, to, new Set());
}

/** Whether sound goes from some cells to others, by the open cells there are but for some. */
function carries(
  ground: BattleGround,
  from: readonly number[],
  to: ReadonlySet<number>,
  shut: ReadonlySet<number>
): boolean {
  const { grid } = ground;
  const been = new Set(from);
  for (const cell of been) {
    if (to.has(cell)) return true;
    const col = cell % grid.cols;
    const row = Math.floor(cell / grid.cols);
    for (const [dx, dy] of NEIGHBOURS) {
      const next = cellIndexOf(grid, col + dx, row + dy);
      if (next >= 0 && !shut.has(next) && !groundIs(ground, next, GROUND.solid)) been.add(next);
    }
  }
  return false;
}
