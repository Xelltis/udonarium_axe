import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween, type Footing, footprintOf, GROUND, groundIs, hasLine } from '@axe/domain/rules5e/battle-ground';
import { depthOfWater } from '@axe/domain/rules5e/immersion';
import { isFiery } from '@axe/domain/rules5e/snares';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';

/** What an area is of that an elemental comes out of. */
export const ELEMENTS = ['air', 'earth', 'fire', 'water'] as const;
export type Element = (typeof ELEMENTS)[number];

/** The elementals of the books that are of each of those. */
const OF_ELEMENT: Readonly<Record<Element, readonly string[]>> = {
  air: ['air-elemental', 'djinni', 'dust-mephit', 'ice-mephit', 'invisible-stalker'],
  earth: ['earth-elemental', 'dust-mephit', 'gargoyle', 'magma-mephit', 'xorn'],
  fire: ['fire-elemental', 'azer', 'efreeti', 'magma-mephit', 'magmin', 'salamander', 'steam-mephit'],
  water: ['water-elemental', 'ice-mephit', 'steam-mephit'],
};

/** How long each side is of the area one comes out of, in cells and in feet, and how far from that it appears. */
const CUBE_CELLS = 2;
const CUBE_FT = 10;
const APPEARS_WITHIN = 2;

/** Whether an elemental, by its id, is one that comes out of an area of an element. */
export function isOfElement(id: string, element: Element): boolean {
  return OF_ELEMENT[element].includes(id);
}

/** Whether there is an area of an element in range of a caster for an elemental to come out of. */
export function hasElement(battle: Battle, caster: Fighter, element: Element, range: number): boolean {
  return !cubesOf(battle, caster, element, range).next().done;
}

/**
 * Whether a place is within 10 feet of an area of an element that fills a 10-foot cube, in range of a caster and with
 * nothing in the way to it.
 */
export function besideElement(
  battle: Battle,
  caster: Fighter,
  element: Element,
  range: number
): (spot: Footing) => boolean {
  const { grid, cells } = battle.ground;
  const near = new Uint8Array(cells.length);
  for (const at of cubesOf(battle, caster, element, range, near))
    for (const cell of aboutCube(grid, at)) near[cell] = 1;
  return (spot) => footprintOf(grid, spot).some((cell) => near[cell] === 1);
}

/**
 * The areas of an element that fill a 10-foot cube in range of a caster, each by the cell of its top left corner, those
 * left out that lie so among the cells marked already that they mark no more.
 */
function* cubesOf(
  battle: Battle,
  caster: Fighter,
  element: Element,
  range: number,
  marked?: Uint8Array
): Generator<number, void> {
  const { ground } = battle;
  const { cols, rows } = ground.grid;
  const isOne = elementAt(battle, element);
  for (let row = 0; row <= rows - CUBE_CELLS; row++) {
    for (let col = 0; col <= cols - CUBE_CELLS; col++) {
      const at = row * cols + col;
      const cube = { at, span: CUBE_CELLS };
      if (feetBetween(ground.grid, caster, cube) > range || !footprintOf(ground.grid, cube).every(isOne)) continue;
      if (marked && aboutCube(ground.grid, at).every((cell) => marked[cell] === 1)) continue;
      if (hasLine(ground, caster, cube, { spell: true })) yield at;
    }
  }
}

/** The cells of such an area and of all the ground within 10 feet of it. */
function aboutCube({ cols, rows }: CellGrid, at: number): number[] {
  const [col, row] = [at % cols, Math.floor(at / cols)];
  const over = APPEARS_WITHIN + CUBE_CELLS - 1;
  const found: number[] = [];
  for (let y = Math.max(0, row - APPEARS_WITHIN); y <= Math.min(rows - 1, row + over); y++) {
    for (let x = Math.max(0, col - APPEARS_WITHIN); x <= Math.min(cols - 1, col + over); x++) found.push(y * cols + x);
  }
  return found;
}

/** Whether a cell is of an element: open air, ground that is neither water nor a drop, a fire, or water deep enough. */
function elementAt(battle: Battle, element: Element): (cell: number) => boolean {
  const { ground } = battle;
  const isShut = (cell: number): boolean => groundIs(ground, cell, GROUND.solid | GROUND.door);
  const deepOn = (cell: number): number => depthOfWater(ground, cell);
  switch (element) {
    case 'air':
      return (cell) => !isShut(cell);
    case 'earth':
      return (cell) => !isShut(cell) && !groundIs(ground, cell, GROUND.gap) && deepOn(cell) <= 0;
    case 'water':
      return (cell) => deepOn(cell) >= CUBE_FT && !ground.frozen?.has(cell);
    case 'fire': {
      const alight = new Set(battle.standing.flatMap((one) => burningOf(battle, one)));
      return (cell) => alight.has(cell) || ground.fires?.has(cell) === true;
    }
  }
}

/** The cells a spell left burns whoever is in on and on, and those of what is on fire in it. */
function burningOf({ spellOf }: Battle, { spell, cells = [], alight = [] }: Battle['standing'][number]): number[] {
  const { stays, fail, wall } = spellOf(spell) ?? {};
  const isFire = (stays !== undefined || wall !== undefined) && isFiery(fail);
  return [...(isFire ? cells : []), ...alight.flatMap((one) => one.cells)];
}
