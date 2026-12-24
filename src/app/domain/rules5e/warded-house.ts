import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { spaceOf } from '@axe/domain/rules5e/battle-ground';
import { doorAt, mayWorkAt, workAt } from '@axe/domain/rules5e/door-spells';
import type { Spell } from '@axe/domain/rules5e/rules-data';

/** How many cells across what a caster wards is: fifty feet square. */
const ACROSS = 10;

/** The cells of the square a caster wards about where they stand. */
function wardedCells({ ground: { grid } }: Battle, { at }: Fighter): number[] {
  const [col, row] = [at % grid.cols, Math.floor(at / grid.cols)];
  const from = (one: number, most: number): number => Math.max(0, Math.min(one - ACROSS / 2, most - ACROSS));
  return spaceOf(grid, { at: from(row, grid.rows) * grid.cols + from(col, grid.cols), span: ACROSS });
}

/**
 * Has a caster ward a house: fog that hides everything from all but their own side fills a square about them, and every
 * door there is locked as a spell locks one (see `workAt`). What else the spell has there is told of with it.
 */
export function wardHouse(battle: Battle, caster: Fighter, spell: Spell, left: StandingSpell): Beat[] {
  const cells = wardedCells(battle, caster);
  battle.standing = battle.standing.filter((one) => one.spell !== spell.id || one.from !== caster.id);
  battle.standing.push({ ...left, centre: caster.at, cells });
  const seen = new Set<number>();
  const beats: Beat[] = [];
  let doors = 0;
  for (const at of cells) {
    const door = seen.has(at) ? [] : doorAt(battle, at);
    for (const cell of door) seen.add(cell);
    const range = { ...spell, range: Infinity };
    if (door.length < 1 || !mayWorkAt(battle, caster, range, 'bolts', at)) continue;
    const lock: StandingSpell = { ...left, spell: 'arcane-lock' };
    if (workAt(battle, caster, range, 'bolts', at, lock).length > 0) doors += 1;
  }
  return [...beats, { is: 'works', who: caster.id, name: spell.id, wrought: { is: 'warded', doors } }];
}
