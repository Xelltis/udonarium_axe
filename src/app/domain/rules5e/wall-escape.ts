import { type AskOption, decide } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import {
  canReact,
  fighterOf,
  flies,
  groundFilledBy,
  isUp,
  spellLeft,
  takeReaction,
  wallMarks,
  wallStandsOn,
} from '@axe/domain/rules5e/battle';
import {
  type BattleGround,
  footprintOf,
  GROUND,
  groundIs,
  type OpenPit,
  pitOf,
  wayTo,
} from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { speedOf } from '@axe/domain/rules5e/conditions';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { reachFor, walk } from '@axe/domain/rules5e/walking';
import { cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/**
 * Lets out those whom the walls that shut in (see `WallAsked.shutsIn`), of the spells just left, have shut in:
 * whoever a wall cut off from the widest open ground on the board, which it could walk to before the wall rose and
 * cannot now, may make a dexterity save, and on a success uses its reaction to move as far as its speed, by the way
 * it would have gone with the wall not yet there, to where it is shut in no longer: to the nearest such place, or to
 * whichever it is told where somebody is asked for it. A flier, which goes over such a wall, is not shut in by it, and
 * those on the side of the caster stay where the caster put them unless they are asked. One laid flat over the whole
 * of a pit shuts in whoever is down in that, fliers too.
 */
export function letOutOfWalls(battle: Battle, left: readonly StandingSpell[], draw: Draw): Beat[] {
  return left.flatMap((standing) => {
    const asked = standing.wall && spellLeft(battle.spellOf, standing)?.wall;
    const caster = fighterOf(battle, standing.from);
    if (!standing.wall || !asked?.shutsIn || !caster) return [];
    const stands = new Set(wallStandsOn(standing.wall));
    const cells = battle.ground.cells.slice();
    const marks = wallMarks(asked, standing.wall);
    for (const cell of stands)
      cells[cell] = cells[cell] & GROUND.lidded ? (cells[cell] & ~GROUND.lidded) | GROUND.gap : cells[cell] & ~marks;
    const raised = battle.ground.raised?.filter((one) => ![...one.marks.keys()].some((cell) => stands.has(cell)));
    return letOut(battle, caster, standing, { ...battle.ground, cells, raised }, stands, draw);
  });
}

function letOut(
  battle: Battle,
  caster: Fighter,
  standing: StandingSpell,
  before: BattleGround,
  stands: ReadonlySet<number>,
  draw: Draw
): Beat[] {
  const now = regionsOf(battle.ground);
  const was = regionsOf(before);
  const widest = widestOf(now);
  const wide = was[now.indexOf(widest)];
  const beats: Beat[] = [];
  for (const one of battle.fighters) {
    if (!isUp(one) || (one.side === caster.side && !isAskedOf(battle, one))) continue;
    const pit = pitShutOver(battle.ground, before, one);
    if (!pit && (flies(one) || now[one.at] === widest)) continue;
    if (was[one.at] !== wide) continue;
    const against = { name: standing.spell, by: caster.id, spell: true };
    const save = rollSave(battle, one, 'dex', standing.dc, against, draw);
    beats.push(save.beat);
    if (save.made && canReact(one)) {
      beats.push(...getOut(battle, one, { caster, standing, before, stands, pit, now, widest }, draw));
    }
  }
  return beats;
}

/** The pit somebody is down in that a wall has just been laid over the whole of, or none. */
function pitShutOver(now: BattleGround, before: BattleGround, one: Fighter): OpenPit | undefined {
  const pit = pitOf(before, one);
  const isShut = (ground: BattleGround): boolean =>
    pit?.cells.every((cell) => groundIs(ground, cell, GROUND.lidded)) === true;
  return isShut(now) && !isShut(before) ? pit : undefined;
}

/** Whether somebody is asked what one does, rather than it settling that for itself. */
function isAskedOf({ asking }: Battle, one: Fighter): boolean {
  return asking !== undefined && !asking.byItself(one);
}

/**
 * Moves one shut in out to the widest ground, as far as its speed with the wall not yet there, as its reaction, which
 * takes nothing of the moving of its own turn: to the nearest place of it, or to one it is told, or nowhere where it
 * would rather stay. One stopped on its way where the wall stands upright is put back where it last was clear of it.
 */
function getOut(battle: Battle, one: Fighter, shut: ShutIn, draw: Draw): Beat[] {
  const { caster, standing, before, stands, pit, now, widest } = shut;
  const { grid } = before;
  const speed = speedOf(battle, one);
  const after = battle.ground;
  battle.ground = before;
  const reach = reachFor(battle, one, speed, 0);
  const outs: number[] = [];
  for (let cell = 0; cell < reach.feet.length; cell++) {
    if (!reach.stops(cell)) continue;
    const isOut = (at: number): boolean => now[at] === widest && !pit?.cells.includes(at);
    if (footprintOf(grid, { at: cell, span: one.span }).every(isOut)) outs.push(cell);
  }
  battle.ground = after;
  outs.sort((a, b) => reach.feet[a] - reach.feet[b] || a - b);
  const out = outs.length > 0 ? whither(battle, one, { caster, standing, outs }) : null;
  if (out === null) return [];
  battle.ground = before;
  takeReaction(one);
  const { feet, run } = one.spent;
  const way = wayTo(reach, out);
  const beats = walk(battle, one, way, speed, draw);
  one.spent.feet = feet;
  one.spent.run = run;
  const clear = (at: number): boolean =>
    standing.wall?.flat === true || !footprintOf(grid, { at, span: one.span }).some((cell) => stands.has(cell));
  if (!clear(one.at))
    one.at =
      way
        .slice(0, way.indexOf(one.at) + 1)
        .reverse()
        .find(clear) ?? way[0];
  battle.ground = groundFilledBy(battle.ground, [standing], battle.spellOf);
  return beats;
}

/** Which of the places out of a wall one goes to, the nearest first, or null where it would rather stay. */
function whither(
  battle: Battle,
  one: Fighter,
  { caster, standing, outs }: Pick<ShutIn, 'caster' | 'standing'> & { outs: readonly number[] }
): number | null {
  const options = outs.map((cell): AskOption => ({ id: `${cell}`, name: '', cell, reaction: true }));
  const cells = standing.wall?.cells ?? [];
  const about = { is: 'escapes' as const, who: caster.id, name: standing.spell, cells };
  const pick = decide(battle, one, about, options, () => options[0].id);
  return options.find(({ id }) => id === pick)?.cell ?? null;
}

/**
 * A wall that has just shut somebody in: the ground before it rose, where it stands, the pit it lies over with that one
 * down in it, if any, and the open ground now.
 */
interface ShutIn {
  caster: Fighter;
  standing: StandingSpell;
  before: BattleGround;
  stands: ReadonlySet<number>;
  pit: OpenPit | undefined;
  /** The parts of the open ground with the wall there (see `regionsOf`), and the widest of them. */
  now: Int32Array;
  widest: number;
}

/**
 * The open ground of a board told apart into what may be walked across, each cell numbered by its part; walls at -1.
 */
function regionsOf({ grid, cells }: BattleGround): Int32Array {
  const parts = new Int32Array(cells.length).fill(-1);
  const open = (col: number, row: number): boolean => {
    const at = cellIndexOf(grid, col, row);
    return at >= 0 && (cells[at] & GROUND.solid) === 0;
  };
  let part = 0;
  for (let seed = 0; seed < cells.length; seed++) {
    if (parts[seed] >= 0 || (cells[seed] & GROUND.solid) !== 0) continue;
    parts[seed] = part;
    for (const queue = [seed]; queue.length > 0;) {
      const at = queue.pop() as number;
      const col = at % grid.cols;
      const row = Math.floor(at / grid.cols);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const next = cellIndexOf(grid, col + dx, row + dy);
          if (next < 0 || parts[next] >= 0 || !open(col + dx, row + dy)) continue;
          if (dx !== 0 && dy !== 0 && (!open(col + dx, row) || !open(col, row + dy))) continue;
          parts[next] = part;
          queue.push(next);
        }
      }
    }
    part++;
  }
  return parts;
}

/** The part of the board's open ground with the most cells, or -1 where there is none. */
function widestOf(parts: Int32Array): number {
  const sizes = new Map<number, number>();
  for (const part of parts) if (part >= 0) sizes.set(part, (sizes.get(part) ?? 0) + 1);
  let widest = -1;
  for (const [part, size] of sizes) if (widest < 0 || size > (sizes.get(widest) ?? 0)) widest = part;
  return widest;
}
