import { decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, EffectOn, Fighter, StandingSpell, StandingWall } from '@axe/domain/rules5e/battle';
import { flies } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, type Footing, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { bringBack, dropEffects, GONE, hasCondition, letGo, speedOf } from '@axe/domain/rules5e/conditions';
import { groundShutTo } from '@axe/domain/rules5e/forbidden-ground';
import { partFrom } from '@axe/domain/rules5e/harm';
import { heightBy } from '@axe/domain/rules5e/wall-heights';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';

/** A gate to another plane that stands on the board, with the cells right before the side it is gone through from. */
interface Gate {
  standing: StandingSpell;
  wall: StandingWall & { side: number[] };
}

function gatesOf(battle: Battle): Gate[] {
  return battle.standing.flatMap((standing) => {
    const { wall, spell } = standing;
    const side = battle.spellOf(spell)?.wall?.gate ? wall?.side : undefined;
    return wall && side ? [{ standing, wall: { ...wall, side } }] : [];
  });
}

/** Whether a spell that stands is the gate the one an effect keeps out of the world went through. */
export function isGateOf({ from, spell }: StandingSpell, on: EffectOn): boolean {
  return from === on.from && spell === on.beyond;
}

/** How many cells across a gate is: as many as it stands on, or as the round of one that lies flat is wide. */
function widthOf(grid: CellGrid, { cells, flat }: StandingWall): number {
  if (!flat) return cells.length;
  const cols = cells.map((cell) => cell % grid.cols);
  return Math.max(...cols) - Math.min(...cols) + 1;
}

/**
 * Whether a step takes a creature through a gate: into it from right before the side it faces, where the gate is wide
 * enough for it, or for one a size smaller, as it squeezes through that. One up over a gate that lies flat goes over it.
 */
function isThrough({ ground: { grid } }: Battle, { wall }: Gate, from: Footing, to: Footing): boolean {
  const liesOn = (cells: readonly number[], one: Footing): boolean =>
    footprintOf(grid, one).some((cell) => cells.includes(cell));
  const isOver = wall.flat ? (to.up ?? 0) > 0 : heightBy(to, wall.high) === 'over';
  if (isOver || widthOf(grid, wall) < from.span - 1) return false;
  return liesOn(wall.cells, to) && liesOn(wall.side, from);
}

/**
 * Has a creature whose step from a cell took it through a gate be on the other plane at once (see `WallAsked.gate`):
 * out of the fight, till it comes back the same way (see {@link comeThroughGate}) or for good, once the gate is shut.
 */
export function goThroughGate(battle: Battle, fighter: Fighter, from: number): Beat[] {
  const was = { at: from, span: fighter.span };
  const gate = gatesOf(battle).find((one) => isThrough(battle, one, was, fighter));
  if (!gate) return [];
  const { standing } = gate;
  fighter.gone = true;
  fighter.effects.push({ name: GONE, from: standing.from, beyond: standing.spell });
  const beat: Beat = { is: 'beyond', who: fighter.id, spell: standing.spell };
  return [beat, ...letGo(battle, fighter), ...partFrom(battle, fighter)];
}

/**
 * Whether a step would take a creature that goes by its own will through a gate, or nothing where none stands: one
 * left to itself goes round it, and round one it could fly over just the same, as it may come lower on its way.
 */
export function gatesAt(battle: Battle, fighter: Fighter): ((from: number, to: number) => boolean) | undefined {
  const gates = gatesOf(battle);
  if (gates.length === 0) return undefined;
  const { span } = fighter;
  const up = flies(fighter) ? undefined : fighter.up;
  return (from, to) => gates.some((gate) => isThrough(battle, gate, { at: from, span }, { at: to, span, up }));
}

/** What one beyond a gate may do about it: come back through it. */
export const COME_BACK = 'Come Back Through the Gate';

/**
 * Has one that went through a gate come back through it as its turn begins, or stay where it is, as it chooses, where
 * the gate stands yet and it can walk: to the free space nearest the gate, before the side it faces, for five feet of
 * what it may go this turn. By itself it stays while it is frightened of anything, and comes back otherwise.
 */
export function comeThroughGate(battle: Battle, fighter: Fighter): Beat[] {
  const on = fighter.effects.find(({ beyond }) => beyond);
  const gate = on && gatesOf(battle).find(({ standing }) => isGateOf(standing, on));
  if (!on || !gate) return [];
  fighter.gone = undefined;
  const mayGo = speedOf(battle, fighter) >= FEET_A_CELL;
  fighter.gone = true;
  if (!mayGo) return [];
  const about = { is: 'beyond' as const, who: fighter.id, name: gate.standing.spell };
  const comes = (): boolean => !hasCondition(fighter, 'frightened');
  if (!decides(battle, fighter, about, { id: 'back', name: COME_BACK }, comes)) return [];
  const { grid } = battle.ground;
  const was = { at: fighter.at, span: 1 };
  const off = (cell: number): number => feetBetween(grid, was, { at: cell, span: 1 });
  const open = gate.wall.side.filter((cell) => !groundShutTo(battle, null, { ...fighter, at: cell }));
  if (open.length < 1) return [];
  const [at] = open.sort((a, b) => off(a) - off(b));
  fighter.at = at;
  fighter.spent.feet += FEET_A_CELL;
  return [...dropEffects(fighter, (one) => one === on), ...bringBack(battle, fighter)];
}
