import {
  type Battle,
  type Beat,
  type Fighter,
  markAnew,
  type Passage,
  spellLeft,
  type StandingSpell,
  wallStandsOn,
} from '@axe/domain/rules5e/battle';
import { cellsOfArea, feetBetween, GROUND, groundIs, isOnStone } from '@axe/domain/rules5e/battle-ground';
import { canSeeAt } from '@axe/domain/rules5e/conditions';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { fallIn, groundAfter, pitUnder, type Snare } from '@axe/domain/rules5e/snares';
import { isHeldUp } from '@axe/domain/rules5e/trodden-ground';
import { layersLeft } from '@axe/domain/rules5e/wall-layers';

/** The deepest a way is opened, in cells: twenty feet. */
const DEEPEST = 4;

/** How deep a way down through a floor may be, in feet, the deepest first. */
const DEPTHS = [20, 15, 10, 5];

/** The ways a spell that opens a way is cast: into a wall, and down through the floor, by how deep. */
const INTO_WALL = 'wall';
const INTO_FLOOR = 'floor-';

/** What keeps a way from being opened down through a cell of a floor: what stands on it, and what is no floor. */
const NO_FLOOR = GROUND.solid | GROUND.opaque | GROUND.barred | GROUND.door | GROUND.gap | GROUND.lidded;

/** What a way opened through the ground takes away from it while it stands. */
const OPENED = GROUND.solid | GROUND.opaque | GROUND.door;

/**
 * What a spell that opens a way does, aimed at a cell: opens a way from the surface nearest its caster in to that
 * cell, or down through the floor there, or breaks the layer it breaks of a wall of layers standing there.
 */
export type PassageAim = { passage: Passage } | { peels: StandingSpell };

/**
 * The ways a spell that opens a way through wood, plaster or stone is cast where the floor is of that: into a wall, or
 * down through the floor as deep as its caster has it. Nothing for any other spell, or on the bare earth.
 */
export function floorWaysOf({ ground }: Battle, spell: Spell): { spell: Spell; way: string }[] {
  if (spell.kind !== 'passage' || !isOnStone(ground)) return [];
  const down = DEPTHS.map((deep) => ({ spell: { ...spell, opensDown: deep }, way: `${INTO_FLOOR}${deep}` }));
  return [{ spell, way: INTO_WALL }, ...down];
}

/**
 * What a spell that opens a way would do aimed at a cell, where it may be aimed there: a way into the wood, plaster
 * or stone the cell is of, a wall of the ground, a door shut or a wall of stone, going back from it straight toward
 * the caster to the surface, no more than twenty feet deep and as many walls as it meets, with the surface within
 * the spell's range of the caster and the cell before it seen by the caster; or the outermost layer of a wall of
 * layers standing on the cell within range and seen, where that is a layer the spell breaks. One cast on the floor goes
 * down through a cell of it within range that its caster sees. Where not every way will do, the first of those that
 * `fits`.
 */
export function passageAimedAt(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  at: number,
  fits: (way: Passage) => boolean = () => true
): PassageAim | undefined {
  const { grid } = battle.ground;
  if (at < 0 || at >= battle.ground.cells.length) return undefined;
  const spot = { at, span: 1 };
  const layered = battle.standing.find(
    (one) => one.wall && spellLeft(battle.spellOf, one)?.wall?.layers && on(one, at)
  );
  if (spell.opensDown !== undefined) {
    const isIn = isFloor(battle, at) && feetBetween(grid, caster, spot) <= (spell.range ?? 0);
    if (!isIn || !canSeeAt(battle, caster, spot)) return undefined;
    const wide = spell.area ? cellsOfArea(battle.ground, spell.area, spot, at) : [at];
    const cells = wide.filter((cell) => cell === at || isFloor(battle, cell));
    return { passage: { mouth: at, cells, was: cells.map(() => 0), walls: [], down: spell.opensDown } };
  }
  if (layered) {
    const [layer] = layersLeft(battle, layered);
    const reaches = feetBetween(grid, caster, spot) <= (spell.range ?? 0) && canSeeAt(battle, caster, spot);
    return reaches && layer?.breaks.spells?.includes(spell.id) ? { peels: layered } : undefined;
  }
  if (!throughAt(battle, at)) return undefined;
  for (const step of stepsToward(battle, caster, at)) {
    const passage = passageBack(battle, at, step);
    if (!passage || !fits(passage)) continue;
    const surface = { at: passage.cells[0], span: 1 };
    if (feetBetween(grid, caster, surface) > (spell.range ?? 0)) continue;
    if (canSeeAt(battle, caster, { at: passage.mouth, span: 1 })) return { passage };
  }
  return undefined;
}

/** Whether a cell is a floor a way may be opened down through: open, with none gone through it already. */
function isFloor(battle: Battle, at: number): boolean {
  const isOpened = battle.standing.some(({ passage }) => passage?.cells.includes(at));
  return !isOpened && !battle.standing.some((one) => on(one, at)) && !groundIs(battle.ground, at, NO_FLOOR);
}

/** The hole in the floor a way a spell opened down through it is, for as long as that stands; nothing for any other. */
export function openingOf({ passage }: StandingSpell): Snare | undefined {
  if (!passage?.down) return undefined;
  const { mouth, cells, down } = passage;
  return { id: `opening-${mouth}`, kind: 'opening', cells: [...cells], tier: 0, deep: down, known: true, sprung: 1 };
}

/** Leaves a way a spell opened standing, open through the ground and the walls it goes through. */
export function openPassage(battle: Battle, left: StandingSpell & { passage: Passage }): void {
  battle.standing.push(left);
  const walls = battle.standing.filter((one) => one.wall && left.passage.walls.includes(one.wall.key));
  markAnew(battle, [left, ...walls]);
}

/**
 * Leaves a way a spell opened down through the floor standing (see `openingOf`). Whoever stands where it opens, and is no
 * wider than it is, falls in: neither book gives a save against that.
 */
export function openDown(battle: Battle, left: StandingSpell, draw: Draw): Beat[] {
  const hole = openingOf(left);
  if (!hole) return [];
  battle.standing.push(left);
  battle.snares = [...(battle.snares ?? []), hole];
  battle.ground = groundAfter(battle.ground, [hole]);
  const over = battle.fighters.filter((one) => !one.gone && pitUnder(battle, one) === hole && !isHeldUp(one));
  return over.flatMap((one) => fallIn(battle, hole, one, draw));
}

/**
 * What a way going through a cell takes away there: the marks of the ground it opens, where the cell is a wall of
 * the ground or a door shut, or the wall of stone it goes through; nothing where the cell is open, or what stands
 * there is seen through, as bars and what is low are, or is a wall of something else, or a way already goes
 * through it.
 */
function throughAt(battle: Battle, cell: number): { was: number; wall?: number } | undefined {
  const { cells } = battle.ground;
  if (cell < 0 || cell >= cells.length) return undefined;
  if (battle.standing.some(({ passage }) => passage?.cells.includes(cell))) return undefined;
  const wall = battle.standing.find((one) => one.wall && on(one, cell));
  if (wall?.wall) return spellLeft(battle.spellOf, wall)?.wall?.stone ? { was: 0, wall: wall.wall.key } : undefined;
  const bits = cells[cell];
  const isSurface = (bits & GROUND.opaque) !== 0 && (bits & (GROUND.solid | GROUND.door)) !== 0;
  return isSurface ? { was: bits & OPENED } : undefined;
}

function on(standing: StandingSpell, cell: number): boolean {
  return standing.wall !== undefined && wallStandsOn(standing.wall).includes(cell);
}

/**
 * The steps from a cell toward a caster, a cell at a time across the board or down it, the one it is the further
 * off along first; along a line it is on, that one alone.
 */
function stepsToward(battle: Battle, caster: Fighter, at: number): { across: number; down: number }[] {
  const { cols } = battle.ground.grid;
  const half = (caster.span - 1) / 2;
  const across = (caster.at % cols) + half - (at % cols);
  const down = Math.floor(caster.at / cols) + half - Math.floor(at / cols);
  const steps = [
    { across: Math.sign(across), down: 0, far: Math.abs(across) },
    { across: 0, down: Math.sign(down), far: Math.abs(down) },
  ];
  return steps
    .filter(({ far }) => far > 0)
    .sort((a, b) => b.far - a.far)
    .map(({ across: x, down: y }) => ({ across: x, down: y }));
}

/**
 * The way that goes in to a cell from the surface a step back from it, through every cell of wood, plaster or
 * stone between, with the open cell before the surface its mouth; nothing where that is more than twenty feet, or
 * the board ends first, or the cell before the surface is no place to stand.
 */
function passageBack(
  battle: Battle,
  at: number,
  { across, down }: { across: number; down: number }
): Passage | undefined {
  const { grid, cells } = battle.ground;
  const ways: { cell: number; was: number; wall?: number }[] = [];
  let col = at % grid.cols;
  let row = Math.floor(at / grid.cols);
  for (;;) {
    const cell = row * grid.cols + col;
    const through = throughAt(battle, cell);
    if (!through) {
      if ((cells[cell] & GROUND.solid) !== 0) return undefined;
      return {
        mouth: cell,
        cells: ways.map((one) => one.cell).reverse(),
        was: ways.map((one) => one.was).reverse(),
        walls: [...new Set(ways.flatMap((one) => (one.wall === undefined ? [] : [one.wall])))],
      };
    }
    ways.push({ cell, ...through });
    if (ways.length > DEEPEST) return undefined;
    col += across;
    row += down;
    if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return undefined;
  }
}
