import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, isUp } from '@axe/domain/rules5e/battle';
import { cellsOfArea, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { areaOfSpell, scaled } from '@axe/domain/rules5e/blows';
import { askSaves } from '@axe/domain/rules5e/harm';
import type { SaveAsked } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** The cells a standing spell lies on right now. */
export function cellsOfStanding(battle: Battle, standing: StandingSpell): ReadonlySet<number> {
  if (standing.cells) return new Set(standing.cells);
  const spell = battle.spellOf(standing.spell);
  const source = fighterOf(battle, standing.from);
  const area = spell ? areaOfSpell(spell) : undefined;
  if (!area || !source) return new Set();
  return new Set(cellsOfArea(battle.ground, area, source, source.at));
}

/** Whether a standing spell touches a fighter at all: those about a caster leave its friends alone. */
function touches(battle: Battle, standing: StandingSpell, fighter: Fighter): boolean {
  if (standing.at !== undefined) return false;
  const source = fighterOf(battle, standing.from);
  return standing.cells !== undefined || source?.side !== fighter.side;
}

/** Whether a standing spell makes a cell slow going for a fighter. */
export function slowsHere(battle: Battle, fighter: Fighter, cell: number): boolean {
  return battle.standing.some(
    (standing) =>
      battle.spellOf(standing.spell)?.slows === true &&
      touches(battle, standing, fighter) &&
      cellsOfStanding(battle, standing).has(cell)
  );
}

/** What the spells a fighter walks into do to it, each of them once a turn. */
export function enterStanding(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  return battle.standing.flatMap((standing) => catchBy(battle, standing, fighter, draw));
}

/** What a standing spell does to a fighter in it, once a turn. */
export function catchBy(battle: Battle, standing: StandingSpell, fighter: Fighter, draw: Draw): Beat[] {
  if (!isUp(fighter) || standing.caught?.includes(fighter.id) || !touches(battle, standing, fighter)) return [];
  const cells = cellsOfStanding(battle, standing);
  if (!footprintOf(battle.ground.grid, fighter).some((cell) => cells.has(cell))) return [];
  const spell = battle.spellOf(standing.spell);
  const source = fighterOf(battle, standing.from);
  if (!spell?.save || !source) return [];
  (standing.caught ??= []).push(fighter.id);
  const asked: SaveAsked = {
    ...spell,
    save: spell.save,
    dc: standing.dc,
    fail: scaled(source, { spell, known: { spell: spell.id }, level: standing.level, dc: 0, bonus: 0, plus: 0 }).fail,
  };
  return askSaves(
    battle,
    source,
    [fighter],
    asked,
    { name: spell.id, spell: true, dc: standing.dc, turns: standing.turns, held: standing.held },
    draw
  );
}
