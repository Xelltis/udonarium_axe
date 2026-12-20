import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { dropStanding, fighterOf, isUp } from '@axe/domain/rules5e/battle';
import {
  cellsOfArea,
  FEET_A_CELL,
  feetBetween,
  type Footing,
  footprintOf,
  GROUND,
  groundIs,
  NEIGHBOURS,
} from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { areaOfSpell, scaled } from '@axe/domain/rules5e/blows';
import { dropEffects, stopHolding } from '@axe/domain/rules5e/conditions';
import { askSaves } from '@axe/domain/rules5e/harm';
import type { EffectArea, SaveAsked, StaysAsked, ZoneTime } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { burn, isFiery } from '@axe/domain/rules5e/snares';
import { cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/** When a lasting area asks its save of a creature: as the creature enters it, starts or ends its turn in it, or as the area comes over it. */
export type ZoneAsk = ZoneTime | 'meet';

/** The cells a standing spell lies on right now: none for what lies nowhere, as a weapon or a storm overhead. */
export function cellsOfStanding(battle: Battle, standing: StandingSpell): ReadonlySet<number> {
  if (standing.cells) return new Set(standing.cells);
  const spell = battle.spellOf(standing.spell);
  const source = fighterOf(battle, standing.from);
  const area = spell?.stays?.as === 'zone' ? areaOfSpell(spell, standing.level) : undefined;
  if (!area || !source) return new Set();
  return new Set(cellsOfArea(battle.ground, area, source, source.at));
}

/** Whether a standing spell touches a fighter at all: those about a caster leave its friends alone. */
function touches(battle: Battle, standing: StandingSpell, fighter: Fighter): boolean {
  if (standing.at !== undefined) return false;
  const source = fighterOf(battle, standing.from);
  const foesOnly = standing.cells === undefined || battle.spellOf(standing.spell)?.stays?.enemies === true;
  return !foesOnly || source?.side !== fighter.side;
}

/** Whether a space lies in a standing spell: any of it, or, for one asking of those wholly in it, all of it. */
function liesIn(battle: Battle, standing: StandingSpell, footing: Footing): boolean {
  const cells = cellsOfStanding(battle, standing);
  const feet = footprintOf(battle.ground.grid, footing);
  return battle.spellOf(standing.spell)?.stays?.whole === true
    ? feet.every((cell) => cells.has(cell))
    : feet.some((cell) => cells.has(cell));
}

/** Whether a lasting area asks its save at a time. */
function asksAt(stays: StaysAsked, when: ZoneAsk): boolean {
  return when === 'meet' ? stays.meets === true : (stays.on ?? []).includes(when);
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

/**
 * What the spells a fighter steps into do to it: those whose area it was not in where it stood a step before,
 * and those that ask of one moving about in them. An area that goes about with the fighter, as one emanating
 * from it does, comes over others with the step, and asks of them where it meets them.
 */
export function enterStanding(battle: Battle, fighter: Fighter, from: number, draw: Draw): Beat[] {
  return [
    ...leftBehind(battle, [fighter]),
    ...[...battle.standing].flatMap((standing) => {
      const inAlready = liesIn(battle, standing, { at: from, span: fighter.span });
      const asks = !inAlready || battle.spellOf(standing.spell)?.stays?.moving === true;
      return [
        ...(asks ? catchBy(battle, standing, fighter, draw, 'enter') : []),
        ...comesOver(battle, standing, fighter, from, draw),
      ];
    }),
  ];
}

/**
 * Ends what a spell keeps on fighters only while they are in its area, on those that are in no area its caster
 * left of it: for they have gone out of it, or it has moved off them, or it is gone.
 */
export function leftBehind(battle: Battle, fighters: readonly Fighter[] = battle.fighters): Beat[] {
  return fighters.flatMap((fighter) => {
    const isIn = (name: string, from: string): boolean =>
      battle.standing.some((one) => one.spell === name && one.from === from && liesIn(battle, one, fighter));
    return dropEffects(fighter, (one) => one.until === 'leaves' && !isIn(one.name, one.from));
  });
}

/** What an area going about with a fighter does to those it comes over as the fighter steps from a cell. */
function comesOver(battle: Battle, standing: StandingSpell, fighter: Fighter, from: number, draw: Draw): Beat[] {
  if (standing.from !== fighter.id || standing.cells) return [];
  const end = fighter.at;
  fighter.at = from;
  const before = battle.fighters.filter((one) => liesIn(battle, standing, one));
  fighter.at = end;
  return battle.fighters
    .filter((one) => !before.includes(one))
    .flatMap((one) => catchBy(battle, standing, one, draw, 'meet'));
}

/**
 * What the spells left lying do to those that something moved otherwise than by walking, pushed or
 * pulled or stepping by magic from one place to another, as each comes into an area along the way it
 * was moved, just as for one walking in (see `enterStanding`).
 */
export function enterWhereMoved(battle: Battle, beats: readonly Beat[], draw: Draw): Beat[] {
  const more: Beat[] = [];
  for (const beat of beats) {
    if (beat.is !== 'walk' || (beat.how !== 'pushed' && beat.how !== 'step')) continue;
    const fighter = fighterOf(battle, beat.who);
    if (!fighter) continue;
    const end = fighter.at;
    for (let step = 1; step < beat.way.length; step++) {
      fighter.at = beat.way[step];
      more.push(...enterStanding(battle, fighter, beat.way[step - 1], draw));
    }
    fighter.at = end;
  }
  return more;
}

/** What the lasting areas a fighter is in do to it as its turn starts or ends. */
export function standIn(battle: Battle, fighter: Fighter, when: 'start' | 'end', draw: Draw): Beat[] {
  return [...battle.standing].flatMap((standing) => catchBy(battle, standing, fighter, draw, when));
}

/**
 * What a standing spell does to a fighter in it at a time it asks its save (see `StaysAsked`).
 *
 * One that asks `once` asks a creature but once a turn, whatever brings it on, and any other asks as a
 * creature enters it but the first time on a turn, unless it asks at each entry. One holding a spell in
 * an area that has it keep hold rolls for that first.
 */
export function catchBy(battle: Battle, standing: StandingSpell, fighter: Fighter, draw: Draw, when: ZoneAsk): Beat[] {
  const spell = battle.spellOf(standing.spell);
  const source = fighterOf(battle, standing.from);
  const stays = spell?.stays;
  if (!spell?.save || !source || !stays || !asksAt(stays, when)) return [];
  if (!isUp(fighter) || !touches(battle, standing, fighter)) return [];
  const counted = stays.once === true || (when === 'enter' && stays.eachEntry !== true);
  if (counted && standing.caught?.includes(fighter.id)) return [];
  if (!liesIn(battle, standing, fighter)) return [];
  if (counted) (standing.caught ??= []).push(fighter.id);
  return [...keepHold(battle, standing, stays, fighter, draw), ...askOf(battle, standing, fighter, draw)];
}

/**
 * Has a fighter roll the save of what a spell left against it, as its caster cast it. What is gone after
 * dealing so much goes once the damage it has dealt comes to that.
 */
function askOf(battle: Battle, standing: StandingSpell, fighter: Fighter, draw: Draw): Beat[] {
  const spell = battle.spellOf(standing.spell);
  const source = fighterOf(battle, standing.from);
  if (!spell?.save || !source) return [];
  const asked: SaveAsked = {
    ...spell,
    save: spell.save,
    dc: standing.dc,
    fail: scaled(source, { spell, known: { spell: spell.id }, level: standing.level, dc: 0, bonus: 0, plus: 0 }).fail,
  };
  const from = { name: spell.id, spell: true, dc: standing.dc, turns: standing.turns, held: standing.held };
  const beats = askSaves(battle, source, [fighter], asked, from, draw);
  const most = spell.stays?.deals;
  if (most === undefined) return beats;
  const harm = beats.reduce((sum, beat) => sum + (beat.is === 'hurt' && beat.name === spell.id ? beat.amount : 0), 0);
  standing.dealt = (standing.dealt ?? 0) + harm;
  if (standing.dealt < most) return beats;
  dropStanding(battle, (one) => one !== standing);
  return [...beats, { is: 'fade', who: standing.from, spell: standing.spell }, ...leftBehind(battle)];
}

/** Has one holding a spell in an area that asks it to keep hold roll a constitution save against the area, or let the spell go. */
function keepHold(battle: Battle, standing: StandingSpell, stays: StaysAsked, fighter: Fighter, draw: Draw): Beat[] {
  if (stays.holdSave !== true || fighter.holding === undefined) return [];
  const save = rollSave(battle, fighter, 'con', standing.dc, { name: fighter.holding }, draw);
  return save.made ? [save.beat] : [save.beat, ...stopHolding(battle, fighter)];
}

/**
 * Rolls the areas a caster's spells leave that drift away from it as its turn starts, so many feet:
 * straight away from it, or, for one it steers, and for one whose middle it stands on, the way away
 * from it that covers the most of its foes past its friends. An area stops at a wall or the edge of the
 * ground. Those it comes over are asked its save where it meets them.
 */
export function driftStanding(battle: Battle, caster: Fighter, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const standing of [...battle.standing]) {
    const spell = battle.spellOf(standing.spell);
    const feet = spell?.stays?.drifts;
    const area = spell ? areaOfSpell(spell, standing.level) : undefined;
    if (standing.from !== caster.id || !feet || !area || standing.centre === undefined || !standing.cells) continue;
    const centre = driftedTo(battle, caster, standing.centre, area, feet, spell?.stays?.steered === true);
    if (centre === standing.centre) continue;
    const moved = feetBetween(battle.ground.grid, { at: standing.centre, span: 1 }, { at: centre, span: 1 });
    beats.push({ is: 'drift', who: caster.id, spell: standing.spell, feet: moved });
    beats.push(...moveStanding(battle, standing, area, caster, centre, draw));
  }
  return beats;
}

/** Puts the middle of what a spell left at a cell, and asks its save of those it comes over where it meets them. */
function moveStanding(
  battle: Battle,
  standing: StandingSpell,
  area: EffectArea,
  from: Footing,
  centre: number,
  draw: Draw
): Beat[] {
  const before = battle.fighters.filter((one) => liesIn(battle, standing, one));
  standing.centre = centre;
  standing.cells = cellsOfArea(battle.ground, area, from, centre);
  return [
    ...leftBehind(battle),
    ...battle.fighters
      .filter((one) => !before.includes(one))
      .flatMap((one) => catchBy(battle, standing, one, draw, 'meet')),
  ];
}

/** Where a caster may move what its spell left (see `StaysMoved`), and the way it goes to each place. */
export interface ShiftReach {
  readonly cells: readonly number[];
  wayTo(cell: number): number[];
}

const NOWHERE: ShiftReach = { cells: [], wayTo: () => [] };

/** Where a caster may move what its spell left, as the spell says it is moved. */
export function shiftReachOf(battle: Battle, standing: StandingSpell): ShiftReach {
  const moves = battle.spellOf(standing.spell)?.stays?.moves;
  const { centre } = standing;
  if (!moves || centre === undefined) return NOWHERE;
  return moves.rolls ? rollingReach(battle, centre, moves.feet) : liftedReach(battle, centre, moves.feet);
}

/** Every cell up to so many feet from a middle that is not in a wall, gone to straight. */
function liftedReach(battle: Battle, centre: number, feet: number): ShiftReach {
  const { ground } = battle;
  const from = { at: centre, span: 1 };
  const cells = [...ground.cells.keys()].filter(
    (cell) =>
      cell !== centre &&
      !groundIs(ground, cell, GROUND.solid) &&
      feetBetween(ground.grid, from, { at: cell, span: 1 }) <= feet
  );
  const within = new Set(cells);
  return { cells, wayTo: (cell) => (within.has(cell) ? [centre, cell] : []) };
}

/** How many cells of a drop in a row a thing rolled along the ground jumps across: ten feet of it. */
const LEAP_CELLS = 2;

/**
 * Every cell a thing rolled along the ground gets to within so many feet, and the creatures it may roll into.
 * A step is five feet whichever way it goes; it keeps out of walls, shut doors and those about who are no part
 * of the fight, cuts no corner of a wall, and jumps a drop two cells across but stops over none. It rolls into
 * the first creature in its way, from a cell it could stop at, and goes no further.
 */
function rollingReach(battle: Battle, centre: number, feet: number): ShiftReach {
  const { ground } = battle;
  const { grid } = ground;
  const layers = LEAP_CELLS + 1;
  const spent = new Float64Array(ground.cells.length * layers).fill(Infinity);
  const back = new Int32Array(ground.cells.length * layers).fill(-1);
  const rams = new Map<number, number>();
  const creatures = new Set(battle.fighters.flatMap((one) => (one.dead || one.gone ? [] : footprintOf(grid, one))));
  const about = new Set((battle.about ?? []).flatMap((one) => footprintOf(grid, one)));
  const open = (cell: number): boolean =>
    cell >= 0 && !groundIs(ground, cell, GROUND.solid | GROUND.door) && !about.has(cell);
  const queue = [centre * layers];
  spent[centre * layers] = 0;
  for (let head = 0; head < queue.length; head++) {
    const state = queue[head];
    const at = Math.floor(state / layers);
    const col = at % grid.cols;
    const row = Math.floor(at / grid.cols);
    for (const [dx, dy] of NEIGHBOURS) {
      const next = cellIndexOf(grid, col + dx, row + dy);
      const cost = spent[state] + FEET_A_CELL;
      if (!open(next) || cost > feet) continue;
      if (dx !== 0 && dy !== 0 && (!open(cellIndexOf(grid, col + dx, row)) || !open(cellIndexOf(grid, col, row + dy))))
        continue;
      if (creatures.has(next)) {
        if (state % layers === 0 && !rams.has(next)) rams.set(next, state);
        continue;
      }
      const leap = groundIs(ground, next, GROUND.gap) ? (state % layers) + 1 : 0;
      const into = next * layers + leap;
      if (leap > LEAP_CELLS || spent[into] <= cost) continue;
      spent[into] = cost;
      back[into] = state;
      queue.push(into);
    }
  }
  const lastOf = (cell: number): number =>
    rams.get(cell) ?? (cell !== centre && spent[cell * layers] < Infinity ? cell * layers : -1);
  const cells = [...ground.cells.keys()].filter((cell) => lastOf(cell) >= 0);
  return {
    cells,
    wayTo: (cell) => {
      const way: number[] = [];
      for (let state = lastOf(cell); state >= 0; state = back[state]) way.unshift(Math.floor(state / layers));
      return rams.has(cell) ? [...way, cell] : way;
    },
  };
}

/** Where what a spell left comes to as its caster moves it to a cell, the way it goes, and whom it rolls into. */
export function whereShifted(
  battle: Battle,
  standing: StandingSpell,
  to: number,
  reach = shiftReachOf(battle, standing)
): { way: number[]; end: number; rammed?: Fighter } | null {
  const way = reach.wayTo(to);
  if (way.length < 2) return null;
  const rolls = battle.spellOf(standing.spell)?.stays?.moves?.rolls === true;
  const rammed = rolls
    ? battle.fighters.find((one) => !one.dead && !one.gone && footprintOf(battle.ground.grid, one).includes(to))
    : undefined;
  const path = rammed ? way.slice(0, -1) : way;
  return { way: path, end: path[path.length - 1], ...(rammed ? { rammed } : {}) };
}

/**
 * Moves what a spell left to a cell as its caster has it (see `StaysMoved`): what it comes over is asked
 * where it meets those, what burns sets alight what it rolls over, and one it rolls into makes its save.
 */
export function shiftStanding(
  battle: Battle,
  caster: Fighter,
  standing: StandingSpell,
  to: number,
  draw: Draw
): Beat[] {
  const spell = battle.spellOf(standing.spell);
  const area = spell ? areaOfSpell(spell, standing.level) : undefined;
  const shifted = whereShifted(battle, standing, to);
  if (!spell || !area || !shifted || standing.centre === undefined) return [];
  const { way, end, rammed } = shifted;
  const feet = spell.stays?.moves?.rolls
    ? (way.length - 1) * FEET_A_CELL
    : feetBetween(battle.ground.grid, { at: standing.centre, span: 1 }, { at: end, span: 1 });
  return [
    { is: 'shift', who: caster.id, spell: standing.spell, feet },
    ...(isFiery(spell.fail) ? burn(battle, way.slice(1), caster, draw) : []),
    ...moveStanding(battle, standing, area, caster, end, draw),
    ...(rammed ? askOf(battle, standing, rammed, draw) : []),
  ];
}

/** Where the middle of a drifting area comes to, rolling so many feet a cell at a time. */
function driftedTo(
  battle: Battle,
  caster: Fighter,
  centre: number,
  area: EffectArea,
  feet: number,
  steered: boolean
): number {
  const { grid } = battle.ground;
  const away = awayFrom(battle, caster, centre);
  const ways = steered || !away ? [...(away ? [away] : []), ...NEIGHBOURS] : [away];
  const far = (at: number) => feetBetween(grid, caster, { at, span: 1 });
  const going = ways
    .map((way) => roll(battle, centre, way, feet / FEET_A_CELL))
    .filter((at, index, all) => all.indexOf(at) === index && far(at) > far(centre));
  if (going.length < 2) return going[0] ?? centre;
  const worth = (at: number) =>
    coveredBy(battle, area, caster, at).reduce((sum, one) => sum + (one.side === caster.side ? -1 : 1), 0);
  let best = going[0];
  let most = worth(best);
  for (const at of going.slice(1)) {
    const gain = worth(at);
    if (gain > most) [best, most] = [at, gain];
  }
  return best;
}

/** The way straight away from a caster, a cell at a time, or nothing where it stands on the middle. */
function awayFrom(battle: Battle, caster: Fighter, centre: number): readonly [number, number] | null {
  const { cols } = battle.ground.grid;
  const dx = (centre % cols) + 0.5 - ((caster.at % cols) + caster.span / 2);
  const dy = Math.floor(centre / cols) + 0.5 - (Math.floor(caster.at / cols) + caster.span / 2);
  const far = Math.max(Math.abs(dx), Math.abs(dy));
  if (far < 0.5) return null;
  return [Math.round(dx / far), Math.round(dy / far)];
}

/** Where a middle comes to, rolled some cells one way, stopping short of a wall or the edge. */
function roll(battle: Battle, centre: number, [dx, dy]: readonly [number, number], cells: number): number {
  const { grid } = battle.ground;
  let at = centre;
  for (let step = 0; step < cells; step++) {
    const col = (at % grid.cols) + dx;
    const row = Math.floor(at / grid.cols) + dy;
    if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) break;
    const next = row * grid.cols + col;
    if (groundIs(battle.ground, next, GROUND.solid)) break;
    at = next;
  }
  return at;
}

/** The fighters still up that an area with its middle at a cell would lie on. */
function coveredBy(battle: Battle, area: EffectArea, caster: Fighter, centre: number): Fighter[] {
  const cells = new Set(cellsOfArea(battle.ground, area, caster, centre));
  return battle.fighters.filter(
    (one) => isUp(one) && footprintOf(battle.ground.grid, one).some((cell) => cells.has(cell))
  );
}
