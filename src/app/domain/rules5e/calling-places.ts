import { animatedCells, animates, mayAnimateAll, mayAnimateAt } from '@axe/domain/rules5e/animating';
import { type Battle, type Fighter, isUp } from '@axe/domain/rules5e/battle';
import { crowBetween, FEET_A_CELL, feetBetween, type Footing, footprintOf } from '@axe/domain/rules5e/battle-ground';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { risingFrom } from '@axe/domain/rules5e/called-out-of';
import { isPlaced, mayAppearAt } from '@axe/domain/rules5e/calling-ground';
import { sizeMet } from '@axe/domain/rules5e/own-shapes';
import type { Creature, Spell } from '@axe/domain/rules5e/rules-data';
import { CELLS_OF_SIZE } from '@axe/domain/rules5e/rules-data';
import { type Called, calledBy, fitsAt, harmOf, takenAbout } from '@axe/domain/rules5e/summons';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';

/** How far from a foe one that strikes from afar keeps, in feet, where nothing keeps it nearer. */
const KEPT_OFF = 30;
/** What coming to stand where a foe reaches one that strikes from afar is worth less than anywhere out of its reach. */
const TOO_NEAR = 1000;
/** How much farther than its spell reaches one appears that comes out of an area of its element, at the most, in feet. */
const BESIDE_ELEMENT = 20;
/** What a foot nearer whoever called it weighs, for the nearest of cells that do as well as one another. */
const HOMEWARD = 0.01;
/** What a cell nearer that one as the crow flies weighs in feet, for the straightest off of cells as many feet from it. */
const STRAIGHT = 0.01;

/**
 * How many a caster puts where it likes by a cast that calls creatures up: none, where it chooses no place for them. Of
 * those that rise out of something it chooses out of what, as many as there is of that at the most.
 */
export function mostPlaced(battle: Battle, caster: Fighter, cast: SpellCast): number {
  const from = risingFrom(battle, caster, cast.spell);
  if (from) return Math.min(from.length, calledBy(battle, caster, cast).length);
  return isPlaced(battle, caster, cast.spell) ? calledBy(battle, caster, cast).length : 0;
}

/** Whether one of those a cast calls up may appear at a cell, by itself. */
export function mayCallTo(battle: Battle, caster: Fighter, cast: SpellCast): (cell: number) => boolean {
  if (animates(cast.spell)) return mayAnimateAt(battle, caster, cast);
  const from = risingFrom(battle, caster, cast.spell);
  if (from) return (cell) => from.some((one) => footprintOf(battle.ground.grid, one).includes(cell));
  const [called] = calledBy(battle, caster, cast);
  return called ? cellsFor(battle, caster, cast.spell, called.creature) : () => false;
}

/**
 * Whether those a cast calls up may be put at some cells: at one at the least, no more of them than come, each where one
 * may appear, and none over another. The rest of them come about those.
 */
export function mayCallToAll(battle: Battle, caster: Fighter, cast: SpellCast, points: readonly number[]): boolean {
  if (animates(cast.spell)) return mayAnimateAll(battle, caster, cast, points);
  const all = calledBy(battle, caster, cast);
  if (points.length < 1 || points.length > all.length) return false;
  const from = risingFrom(battle, caster, cast.spell);
  if (from) {
    const under = points.map((at) => from.find((one) => footprintOf(battle.ground.grid, one).includes(at)));
    return !under.includes(undefined) && new Set(under).size === points.length;
  }
  const isOne = cellsFor(battle, caster, cast.spell, all[0].creature);
  const cells = points.flatMap((at) => cellsUnder(battle, all[0].creature, at));
  return points.every(isOne) && new Set(cells).size === cells.length;
}

/** The cells one of those a cast calls up takes up put at a cell, or those of what it rises out of there. */
export function calledCells(battle: Battle, caster: Fighter, cast: SpellCast, at: number): number[] {
  if (animates(cast.spell)) return animatedCells(battle, caster, cast, at);
  const { grid } = battle.ground;
  const from = risingFrom(battle, caster, cast.spell);
  if (from) return from.flatMap((one) => (footprintOf(grid, one).includes(at) ? footprintOf(grid, one) : []));
  const [called] = calledBy(battle, caster, cast);
  return called ? cellsUnder(battle, called.creature, at) : [];
}

/**
 * Where one who acts by itself has those come that it calls up by a spell, as many as there is room for: each that
 * strikes from beside as near a foe as may be, each that strikes from afar within its shot of one and out of its reach,
 * and those that do neither about whoever calls them.
 */
export function callingPlaces(battle: Battle, caster: Fighter, spell: Spell, called: readonly Called[]): number[] {
  const [first] = called;
  if (!first) return [];
  const { creature } = first;
  const isOne = cellsFor(battle, caster, spell, creature);
  const taken = new Set<number>();
  const found: number[] = [];
  for (const at of bestFirst(battle, caster, spell, creature)) {
    if (found.length >= called.length) break;
    const under = cellsUnder(battle, creature, at);
    if (under.some((cell) => taken.has(cell)) || !isOne(at)) continue;
    found.push(at);
    for (const cell of under) taken.add(cell);
  }
  return found;
}

/** Where one who acts by itself has the first of those a cast calls up come, or nothing where there is no room for it. */
export function firstCallingPlace(battle: Battle, caster: Fighter, cast: SpellCast): number | undefined {
  const from = risingFrom(battle, caster, cast.spell);
  if (from) return from[0]?.at;
  return callingPlaces(battle, caster, cast.spell, calledBy(battle, caster, cast).slice(0, 1))[0];
}

/** What says how well each cell suits one called up: who calls it, whom it is against, and how it strikes. */
interface Suited {
  readonly from: Footing;
  readonly foes: readonly Footing[];
  readonly range: number;
  readonly span: number;
  /** How it strikes, for one that comes to fight; nothing for one that comes about whoever calls it. */
  readonly strikes?: { readonly reach: number; readonly shot?: number };
}

/**
 * The cells of a board in the order they suit one called up, by what says so. One who acts by itself weighs every way of
 * every spell from everywhere it could go to, and most of those ask the same.
 */
const SUITED = new WeakMap<CellGrid, Map<string, readonly number[]>>();
/** How many such orders are kept of a board, before they are forgotten and worked out again. */
const MOST_SUITED = 500;

/** The cells as far as a spell reaches, those that suit one called up best the first (see {@link callingPlaces}). */
function bestFirst(battle: Battle, caster: Fighter, spell: Spell, creature: Creature): readonly number[] {
  const { grid } = battle.ground;
  const { idle, tame, familiar, element } = spell.summon ?? {};
  const foes = battle.fighters.filter((one) => one.side !== caster.side && isUp(one));
  const comesToFight = !(idle || tame || familiar) && foes.length > 0;
  const suited: Suited = {
    from: placeOf(caster),
    foes: comesToFight ? foes.map(placeOf) : [],
    range: (spell.range ?? 0) + (element ? BESIDE_ELEMENT : 0),
    span: CELLS_OF_SIZE[sizeMet(creature)],
    ...(comesToFight ? { strikes: strikesFrom(creature) } : {}),
  };
  const kept = SUITED.get(grid) ?? new Map<string, readonly number[]>();
  SUITED.set(grid, kept);
  const key = JSON.stringify(suited);
  const known = kept.get(key);
  if (known) return known;
  if (kept.size >= MOST_SUITED) kept.clear();
  const cells = cellsSuited(grid, suited);
  kept.set(key, cells);
  return cells;
}

function placeOf({ id, at, span, up, within }: Fighter): Footing {
  return { id, at, span, up, within };
}

function cellsSuited(grid: CellGrid, suited: Suited): number[] {
  return cellsWithin(grid, suited.from, suited.range)
    .map((at) => ({ at, cost: costAt(grid, suited, at) }))
    .sort((a, b) => a.cost - b.cost || a.at - b.at)
    .map(({ at }) => at);
}

/** The cells no farther than some feet from somebody, in their order on the ground. */
function cellsWithin(grid: CellGrid, from: Footing, feet: number): number[] {
  const far = Math.floor(feet / FEET_A_CELL);
  const [col, row] = [from.at % grid.cols, Math.floor(from.at / grid.cols)];
  const along = (at: number, size: number): number[] => {
    const first = Math.max(0, at - far);
    return Array.from({ length: Math.min(size, at + from.span + far) - first }, (_, step) => first + step);
  };
  const cols = along(col, grid.cols);
  return along(row, grid.rows)
    .flatMap((down) => cols.map((across) => down * grid.cols + across))
    .filter((at) => feetBetween(grid, from, { at, span: 1 }) <= feet);
}

/** How ill a cell suits one called up, the least of which suits it best (see {@link callingPlaces}). */
function costAt(grid: CellGrid, { from, foes, span, strikes }: Suited, at: number): number {
  const spot = { at, span };
  const homeward = feetBetween(grid, from, spot) + crowBetween(grid, from, spot) * STRAIGHT;
  if (!strikes) return homeward;
  const feet = Math.min(...foes.map((foe) => feetBetween(grid, spot, foe)));
  const over = strikes.shot === undefined ? Math.max(0, feet - strikes.reach) : offBy(feet, strikes.shot);
  return over + homeward * HOMEWARD;
}

/** How far off its place one that strikes from afar is so many feet from the nearest foe. */
function offBy(feet: number, shot: number): number {
  const kept = Math.min(KEPT_OFF, shot);
  return feet >= kept ? feet - kept : TOO_NEAR - feet;
}

/** How far a creature strikes from beside, and how far off where it does more harm from there. */
function strikesFrom({ actions = [] }: Creature): { reach: number; shot?: number } {
  const blows = actions.flatMap((one) => (one.kind === 'attack' ? [one] : []));
  const beside = blows.filter(({ to }) => to !== 'ranged');
  const afar = blows.filter(({ to }) => to !== 'melee');
  const hardest = (some: typeof blows): number => Math.max(0, ...some.map(harmOf));
  const reach = Math.max(5, ...beside.map((one) => one.reach ?? 5));
  const shots = afar.map((one) => one.range?.[0] ?? 0);
  return hardest(afar) > hardest(beside) ? { reach, shot: Math.max(5, ...shots) } : { reach };
}

function cellsFor(battle: Battle, caster: Fighter, spell: Spell, creature: Creature): (at: number) => boolean {
  const taken = takenAbout(battle, caster);
  const isOne = mayAppearAt(battle, caster, spell);
  const span = CELLS_OF_SIZE[sizeMet(creature)];
  return (at) => fitsAt(battle, caster, creature, { at, span }, taken) && isOne({ at, span });
}

function cellsUnder({ ground }: Battle, creature: Creature, at: number): number[] {
  return footprintOf(ground.grid, { at, span: CELLS_OF_SIZE[sizeMet(creature)] });
}
