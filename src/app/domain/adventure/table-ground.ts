import { bundledMapModelName } from '@axe/core/storage/bundled-models';
import { keptOfBlocks } from '@axe/domain/adventure/kept-blocks';
import {
  type BattleGround,
  FEET_A_CELL,
  feetBetween,
  type Footing,
  GROUND,
  type StandingTree,
} from '@axe/domain/rules5e/battle-ground';
import type { Lock } from '@axe/domain/rules5e/thieving';
import type { RaisedWall } from '@axe/domain/rules5e/wall-heights';
import { cellCount, type CellGrid, forEachCellInBox } from '@axe/domain/tabletop/fog/cell-grid';
import { terrainBlocksMovement } from '@axe/domain/tabletop/move/blocked-cells';
import { moveCostCells } from '@axe/domain/tabletop/move/move-cost-cells';
import type { TableMoveCost } from '@axe/domain/tabletop/table-move-cost';
import type { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { surfaceOf } from '@axe/domain/tabletop/tabletop-object';
import type { Terrain } from '@axe/domain/tabletop/terrain';
import { terrainBoxOf } from '@axe/domain/tabletop/terrain-box';
import { terrainTopPx } from '@axe/domain/tabletop/terrain-height';

/** How tall something has to stand, in cells, to be shot round rather than over. */
const TALL_CELLS = 1;

/**
 * The ground a fight takes place on, read off a table: its walls, its shut doors, what stands in the
 * way, the ground that is slow to cross and the ground nobody walks into.
 *
 * A door that is shut may be opened by whoever has hands for it, and one that is locked is a wall.
 * What keeps nobody's eyes out, a grating or a row of pillars, is seen and shot through; what is no
 * taller than a table is in nobody's way but to walk through. Ground that burns whoever is still in
 * it as their turn comes round, a pool of lava or a vent, is walked round as a drop is, and flown or
 * leapt over, seen and shot across.
 */
export function groundOfTable(
  grid: CellGrid,
  terrains: readonly Terrain[],
  slow: readonly TableMoveCost[] = [],
  traps: readonly TableTrigger[] = []
): BattleGround {
  const cells = new Uint16Array(cellCount(grid));
  const stood = blocksOfTable(grid, terrains);
  for (const { marks } of stood) for (const [cell, bits] of marks) cells[cell] |= bits;
  const blocks = stood.length > 0 ? { blocks: stood } : {};
  const costs = moveCostCells(grid, slow);
  if (costs) for (let cell = 0; cell < cells.length; cell++) if (costs[cell] > 0) cells[cell] |= GROUND.rough;
  const burning = moveCostCells(
    grid,
    traps.filter(burns).map(({ rect }) => ({ rect, charge: 1, halves: false }))
  );
  if (!burning) return { grid, cells, ...blocks };
  const fires = new Set([...cells.keys()].filter((cell) => burning[cell] > 0));
  for (const cell of fires) cells[cell] |= GROUND.gap;
  return { grid, cells, ...blocks, fires };
}

/**
 * What is in the way on a table by how high it stands, the tallest first: what the blocks as high as each other make of
 * the ground they stand on that no taller one makes of it already. Each stands on the ground, and is as many whole cells
 * high as it reaches into.
 */
const blocksOfTable = keptOfBlocks((grid, terrains): RaisedWall[] => {
  const byHeight = new Map<number, Map<number, number>>();
  for (const terrain of terrains) {
    const kind = barsOf(terrain);
    if (kind === 0) continue;
    const high = Math.max(1, Math.ceil(terrainTopPx(terrain, grid.sizePx) / grid.sizePx)) * FEET_A_CELL;
    let marks = byHeight.get(high);
    if (!marks) byHeight.set(high, (marks = new Map()));
    for (const cell of cellsUnder(grid, terrain)) marks.set(cell, (marks.get(cell) ?? 0) | kind);
  }
  const taller = new Map<number, number>();
  return [...byHeight]
    .sort(([one], [other]) => other - one)
    .flatMap(([high, all]) => {
      const own = [...all].flatMap(([cell, bits]): [number, number][] => {
        const left = bits & ~(taller.get(cell) ?? 0);
        taller.set(cell, (taller.get(cell) ?? 0) | bits);
        return left === 0 ? [] : [[cell, left]];
      });
      return own.length > 0 ? [{ high, marks: new Map(own) }] : [];
    });
});

/** The doors of a table that are shut, those only closed to with those locked. */
function shutDoorsOf(terrains: readonly Terrain[]): Terrain[] {
  return terrains.filter((terrain) => terrain.isDoor && !terrain.isDoorOpen && surfaceOf(terrain) === 'floor');
}

/** The cells a block stands on. */
export function cellsUnder(grid: CellGrid, terrain: Terrain): number[] {
  const box = terrainBoxOf(terrain, grid.sizePx);
  const cells: number[] = [];
  forEachCellInBox(grid, box.minX, box.minY, box.maxX, box.maxY, (cell) => cells.push(cell));
  return cells;
}

/** The cells the shut doors of a table stand on. */
export function doorCellsOfTable(grid: CellGrid, terrains: readonly Terrain[]): Set<number> {
  return new Set(shutDoorsOf(terrains).flatMap((terrain) => cellsUnder(grid, terrain)));
}

/** The doors of a table shut by a lock, the leaves of one that hang side by side as one door. */
export function locksOfTable(grid: CellGrid, terrains: readonly Terrain[]): Lock[] {
  const leaves = shutDoorsOf(terrains)
    .filter((terrain) => terrain.isDoorLocked)
    .map((terrain) => cellsUnder(grid, terrain))
    .filter((cells) => cells.length > 0);
  const isBeside = (a: number, b: number): boolean =>
    feetBetween(grid, { at: a, span: 1 }, { at: b, span: 1 }) <= FEET_A_CELL;
  return leaves.reduce<Lock[]>((locks, cells) => {
    const along = locks.filter((lock) => lock.cells.some((one) => cells.some((other) => isBeside(one, other))));
    const whole = [...new Set([...along.flatMap((lock) => lock.cells), ...cells])].sort((a, b) => a - b);
    return [...locks.filter((lock) => !along.includes(lock)), { cells: whole }];
  }, []);
}

/** How tall or how wide a tree stands, in cells, that is as large as a large creature. */
const LARGE_CELLS = 2;

/**
 * The living trees standing on a table that are large ones: blocks drawn as one of the bundled trees, each told by its
 * block, or a grove of them, of which none is told apart.
 */
export const treesOfTable = keptOfBlocks((grid, terrains): readonly StandingTree[] =>
  terrains.filter(isLargeTree).flatMap((terrain): StandingTree[] => {
    const space = spaceOfTerrain(grid, terrain);
    if (!space) return [];
    if (GROVE.test(modelNameOf(terrain))) return [space];
    return [{ ...space, id: terrain.identifier, cells: cellsUnder(grid, terrain), bars: barsOf(terrain) }];
  })
);

/** The living plants standing on a table, large and small: blocks drawn as one of the bundled trees, bushes or crops. */
export const plantsOfTable = keptOfBlocks((grid, terrains): readonly Footing[] =>
  terrains.filter(isLivingPlant).flatMap((terrain) => spaceOfTerrain(grid, terrain) ?? [])
);

/** The living plant whose square of cells begins at a cell, where one stands there (see {@link plantsOfTable}). */
export function livingPlantAt(grid: CellGrid, terrains: readonly Terrain[], at: number): Terrain | undefined {
  return terrains.find((one) => isLivingPlant(one) && spaceOfTerrain(grid, one)?.at === at);
}

/** The square of cells something on a table stands on, or nothing where that is off it. */
export function spaceOfTerrain(grid: CellGrid, terrain: Terrain): Pick<Footing, 'at' | 'span'> | undefined {
  const box = terrainBoxOf(terrain, grid.sizePx);
  const cells: number[] = [];
  forEachCellInBox(grid, box.minX, box.minY, box.maxX, box.maxY, (cell) => cells.push(cell));
  if (cells.length < 1) return undefined;
  const cols = cells.map((cell) => cell % grid.cols);
  const rows = cells.map((cell) => Math.floor(cell / grid.cols));
  const [col, row] = [Math.min(...cols), Math.min(...rows)];
  return { at: row * grid.cols + col, span: Math.max(Math.max(...cols) - col, Math.max(...rows) - row) + 1 };
}

const LIVING_TREE = /^(tree|grove)_(?!dead)/;
const GROVE = /^grove_/;

/**
 * The name of the bundled model a block is drawn as, which a block tells by the hash of that model alone; what it has
 * for a model as it is, for one drawn as anything else.
 */
export function modelNameOf({ modelIdentifier }: Pick<Terrain, 'modelIdentifier'>): string {
  return bundledMapModelName(modelIdentifier) ?? modelIdentifier;
}

function isLargeTree(terrain: Terrain): boolean {
  const { width, depth, height } = terrain;
  return LIVING_TREE.test(modelNameOf(terrain)) && Math.max(width, depth, height) >= LARGE_CELLS;
}

function isLivingPlant(terrain: Terrain): boolean {
  const name = modelNameOf(terrain);
  return LIVING_TREE.test(name) || /^(bush|cactus|crop)_/.test(name);
}

function burns(trap: TableTrigger): boolean {
  const amount = trap.amount.trim();
  return trap.firesOn === 'turnStart' && trap.isArmed && amount.length > 0 && !amount.startsWith('-');
}

/** How light a cell is: too dark for eyes not made for it, dim, or bright. */
export type CellLight = 'dark' | 'dim' | 'bright';

/** The same ground with those of its cells marked out, of the ones asked about, that are dark or in dim light. */
export function darkenGround(
  ground: BattleGround,
  lightOn: (cell: number) => CellLight,
  asked: Iterable<number> = ground.cells.keys()
): BattleGround {
  const cells = ground.cells.slice();
  for (const cell of asked) {
    if ((cells[cell] & GROUND.solid) !== 0) continue;
    const light = lightOn(cell);
    if (light !== 'bright') cells[cell] |= GROUND[light];
  }
  return { ...ground, cells };
}

/** What a block makes of the ground it stands on, as that is told of (see `GROUND`); nothing for one in nobody's way. */
export function barsOf(terrain: Terrain): number {
  if (surfaceOf(terrain) !== 'floor') return 0;
  const opaque = terrain.hasWall && terrain.blocksSightNow ? GROUND.opaque : 0;
  if (terrain.isDoor) {
    if (terrain.isDoorOpen) return 0;
    return terrain.isDoorLocked ? GROUND.solid | opaque : GROUND.door | opaque;
  }
  if (!terrainBlocksMovement(terrain)) return 0;
  if (opaque) return GROUND.solid | opaque;
  return terrain.height >= TALL_CELLS ? GROUND.solid | GROUND.barred : GROUND.solid;
}
