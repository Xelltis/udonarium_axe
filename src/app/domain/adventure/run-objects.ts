import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { keptOfBlocks } from '@axe/domain/adventure/kept-blocks';
import { readRunWorn } from '@axe/domain/adventure/run-records';
import { listOf, parsed, recordOf, whole } from '@axe/domain/adventure/run-text';
import { blocksByThing, isOpenable, readRunThings, type RunThing } from '@axe/domain/adventure/run-things';
import { barsOf, cellsUnder, modelNameOf, spaceOfTerrain } from '@axe/domain/adventure/table-ground';
import { fixtureIdOf } from '@axe/domain/rules5e/fixture-ids';
import { looseMade, type ObjectAbout } from '@axe/domain/rules5e/loose-objects';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { isOffTheFloor } from '@axe/domain/tabletop/table-surface';
import type { Terrain } from '@axe/domain/tabletop/terrain';

/** A thing of a floor that goes about as a creature for as long as magic has it live, and is off the table for as long. */
export interface RousedThing {
  /** The block it stood as, written out. */
  readonly xml: string;
  /** The floor it stood on. */
  readonly floor: number;
  /** What there was to do with it, where it was one of those of the floor there is something in. */
  readonly thing?: RunThing;
}

/** What magic has put life into on the floors of an adventure. */
export interface Roused {
  /** What goes about now, by the marks of the pieces it goes about as. */
  readonly out: Readonly<Record<string, RousedThing>>;
  /** The harm that things which stand there again came to, by the blocks they stand as. */
  readonly harm: Readonly<Record<string, number>>;
}

/** What is broken open, which nobody has anything of any more. */
const WRECKED = /^aged_(barrel|crate|storageJars|powderKeg)_open$/;

/** What kind of thing a block stands as, where it is one of those magic may put life into. */
function kindOfBlock(block: Terrain): string | undefined {
  const name = modelNameOf(block);
  if (WRECKED.test(name)) return undefined;
  const kind = name.replace(/^(prop|aged)_/, '').replace(/_open$/, '');
  return looseMade(kind) ? kind : undefined;
}

/** The blocks of a floor that stand loose about it, with what each is before anything has worn it. */
const looseBlocksOf = keptOfBlocks((grid, terrains) =>
  terrains.flatMap((block) => {
    const kind = isOffTheFloor(block) ? undefined : kindOfBlock(block);
    const space = kind && spaceOfTerrain(grid, block);
    if (!kind || !space) return [];
    const about: ObjectAbout = {
      id: block.identifier,
      kind,
      cells: cellsUnder(grid, block),
      ...space,
      bars: barsOf(block),
    };
    return [{ block, about }];
  })
);

/** What stands loose about a floor for magic to put life into, with what it has been worn by. */
export function objectsOfTable(
  run: Pick<DungeonRun, 'things' | 'worn' | 'roused'>,
  grid: CellGrid,
  terrains: readonly Terrain[]
): ObjectAbout[] {
  const { harm } = readRoused(run.roused);
  const worn = readRunWorn(run.worn);
  const held = thingsByBlock(run.things, grid, terrains);
  return looseBlocksOf(grid, terrains).map(({ block, about }) => {
    const thing = held.get(block);
    const struckAs = thing && fixtureIdOf('thing', `${thing.kind}:${thing.id}`);
    const lost = (struckAs ? worn[struckAs] : harm[block.identifier]) ?? 0;
    return { ...about, ...(struckAs ? { struckAs } : {}), ...(lost > 0 ? { harm: lost } : {}) };
  });
}

/** The things of a floor somebody may open that nobody has yet, by the blocks they stand as. */
export function thingsByBlock(
  raw: unknown,
  { sizePx }: CellGrid,
  terrains: readonly Terrain[]
): ReadonlyMap<Terrain, RunThing> {
  const things = readRunThings(raw).filter((one) => isOpenable(one) && !one.done);
  const standsAs = blocksByThing(terrains, sizePx);
  return new Map(
    things.flatMap((one) => {
      const block = standsAs(one);
      return block ? [[block, one] as const] : [];
    })
  );
}

/** Reads what magic has put life into; one that says too little is left out. */
export function readRoused(raw: unknown): Roused {
  const read = recordOf(parsed(raw));
  const out = Object.entries(recordOf(read['out'])).flatMap(([mark, one]): [string, RousedThing][] => {
    const { xml, floor, thing } = recordOf(one);
    if (typeof xml !== 'string' || xml === '') return [];
    const [held] = readRunThings(JSON.stringify(listOf([thing])));
    return [[mark, { xml, floor: whole(floor, 0, 9999, 0), ...(held ? { thing: held } : {}) }]];
  });
  const harm = Object.entries(recordOf(read['harm'])).filter(
    (one): one is [string, number] => typeof one[1] === 'number' && one[1] > 0
  );
  return { out: Object.fromEntries(out), harm: Object.fromEntries(harm) };
}

/** Writes down what magic has put life into, nothing where that is nothing. */
export function keepRoused(run: Pick<DungeonRun, 'roused'>, { out, harm }: Roused): void {
  const isNone = Object.keys(out).length < 1 && Object.keys(harm).length < 1;
  const text = isNone ? '' : JSON.stringify({ out, harm });
  if (run.roused !== text) run.roused = text;
}
