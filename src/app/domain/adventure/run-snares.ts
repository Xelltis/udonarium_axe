import { listOf, parsed, recordOf, whole } from '@axe/domain/adventure/run-text';
import type { RunThing } from '@axe/domain/adventure/run-things';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { type BattleGround, footprintOf, hasLine, hasRoom, reachOf, wayTo } from '@axe/domain/rules5e/battle-ground';
import { flies } from '@axe/domain/rules5e/conditions';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import {
  isSet,
  kegAt,
  lookRolled,
  noticesSnare,
  type Snare,
  SNARE_KINDS,
  type SnareKind,
  tierOf,
} from '@axe/domain/rules5e/snares';
import { type DungeonLayout, roomCenter } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { cellColRow, type CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/** The level from which a party is met with what may kill one of them at a stroke. */
const DEADLY_FROM = 3;

/** How near the way in and the stairs down none is set, and how near each other no two are, in cells. */
const CLEAR_OF_START = 5;
const CLEAR_OF_STAIRS = 3;
const APART = 6;

/** How far before a statue the plate lies that has it breathe fire, in cells. */
const BEFORE_STATUE = [2, 3];

/** How many places are tried for each trap before it is let be. */
const TRIES = 24;

/** The kinds of a floor, those for a party that has seen little first, and those that are added for the rest. */
const GENTLE: Readonly<Record<RulesEdition, readonly SnareKind[]>> = {
  '5.1': ['pit', 'net'],
  '5.2.1': ['pit', 'net', 'darts'],
};
const DEADLY: readonly SnareKind[] = ['roof', 'spikes', 'darts', 'statue'];

/** The traps set on something to be opened, and not on the floor, that are too much for a party that has seen little. */
const DEADLY_IN_LOCKS: Readonly<Record<RulesEdition, readonly SnareKind[]>> = { '5.1': ['needle'], '5.2.1': [] };

/** The level of a party, for what it meets to be a match for it. */
export function levelOf(levels: readonly number[]): number {
  return Math.round(levels.reduce((sum, level) => sum + level, 0) / Math.max(1, levels.length));
}

/** Whether a trap set on a lock may kill one of a party of a level at a stroke, and is not set for it. */
export function isTooHard(edition: RulesEdition, kind: SnareKind, level: number): boolean {
  return level < DEADLY_FROM && DEADLY_IN_LOCKS[edition].includes(kind);
}

/** What the traps of a floor are set from. */
export interface SnaresWanted {
  readonly layout: Pick<DungeonLayout, 'width' | 'rooms' | 'entrance' | 'exit' | 'furnishings'>;
  readonly ground: BattleGround;
  readonly count: number;
  /** The level of the party, for what is set to be a match for it. */
  readonly level: number;
  readonly edition: RulesEdition;
  /** The cells the party comes in on. */
  readonly start: readonly number[];
  readonly draw: Draw;
}

/**
 * Sets the traps of a floor, on the ways from where the party comes in to its rooms and its stairs, where they
 * are likely to walk. There is always a way round all of them, for one that is known of to be left alone. The
 * same draws set the same traps.
 */
export function placeSnares(wanted: SnaresWanted): Snare[] {
  const { layout, ground, count, level, edition, start, draw } = wanted;
  if (count < 1 || start.length < 1) return [];
  const { grid } = ground;
  const walker = { at: start[0], span: 1, opens: true };
  const open = reachOf(ground, walker, Infinity);
  const isOpen = (cell: number): boolean => cell >= 0 && open.feet[cell] < Infinity;
  const reachable = Array.from(open.feet.keys()).filter(isOpen);
  const stairs = layout.exit.y * layout.width + layout.exit.x;
  const mayHold = (cell: number): boolean =>
    isOpen(cell) &&
    hasRoom(ground, { at: cell, span: 1 }) &&
    cellsApart(grid, cell, start) >= CLEAR_OF_START &&
    cellsApart(grid, cell, [stairs]) >= CLEAR_OF_STAIRS;
  const trodden = cellsTrodden(layout, open, stairs).filter(mayHold);
  const kinds = [...new Set([...GENTLE[edition], ...(level >= DEADLY_FROM ? DEADLY : [])])];
  const shut = new Set<number>();
  const set: Snare[] = [];

  const leavesAWay = (cells: readonly number[]): boolean => {
    const all = new Set([...shut, ...cells]);
    const { feet } = reachOf(ground, walker, Infinity, { shut: all });
    return reachable.every((cell) => all.has(cell) || feet[cell] < Infinity);
  };
  const fits = (cells: readonly number[]): boolean =>
    cells.length > 0 && set.every((other) => cellsApart(grid, cells[0], other.cells) >= APART) && leavesAWay(cells);

  for (let nth = 0; nth < count; nth++) {
    const kind = kinds[Math.floor(draw() * kinds.length)];
    const sites = kind === 'statue' ? platesOf(layout, ground, trodden, mayHold) : trodden;
    for (let tried = 0; tried < TRIES && sites.length > 0; tried++) {
      const site = sites[Math.floor(draw() * sites.length)];
      const cell = typeof site === 'number' ? site : site.plate;
      const cells = cellsOfKind(kind, cell, grid, mayHold);
      if (!fits(cells)) continue;
      const from = typeof site === 'number' ? {} : { from: site.statue };
      set.push({ id: `t${nth}`, kind, cells, tier: tierOf(level), look: lookRolled(draw), ...from });
      for (const one of cells) shut.add(one);
      break;
    }
  }
  return set;
}

/** The kegs of powder that stand about a floor, as strong as a party of a level is a match for; one with something on it holds that up. */
export function kegsOfLayout(
  { width, furnishings = [] }: Pick<DungeonLayout, 'width' | 'furnishings'>,
  level: number
): Snare[] {
  return furnishings.flatMap(({ piece, stack, x, y }, nth) =>
    piece === 'powderKeg' && !stack?.length ? [kegAt(`k${nth}`, y * width + x, tierOf(level))] : []
  );
}

/**
 * How many steps of a way somebody takes before a trap ends their walk: onto the first nobody has noticed, or
 * up to one they know of or have noticed on the way there. Null where there is none in the way.
 */
export function stepsToSnare(
  battle: Battle,
  who: Fighter,
  way: readonly number[],
  party: readonly Fighter[]
): number | null {
  if (flies(who)) return null;
  const set = (battle.snares ?? []).filter((snare) => isSet(battle.edition, snare));
  const onto = firstStepOnto(battle.ground.grid, who, way, set);
  if (onto === null) return null;
  const { step, stepped } = onto;
  const isNoticed = (snare: Snare): boolean =>
    snare.known === true ||
    way.slice(0, step).some((at) => noticesSnare(battle, snare, who, at)) ||
    party.some((other) => other.id !== who.id && noticesSnare(battle, snare, other));
  return stepped.some(isNoticed) ? step - 1 : step;
}

/**
 * How many steps of a way somebody is told they take before a trap stops them, by what the party knows: up to
 * the first trap they know of. Null where there is none of those in the way. One nobody knows of yet is passed
 * over, for what is told of a walk before it is walked not to give it away.
 */
export function stepsToKnownSnare(battle: Battle, who: Fighter, way: readonly number[]): number | null {
  if (flies(who)) return null;
  const known = (battle.snares ?? []).filter((snare) => snare.known === true && isSet(battle.edition, snare));
  const onto = firstStepOnto(battle.ground.grid, who, way, known);
  return onto === null ? null : onto.step - 1;
}

/** The first step of a way that comes onto any of some traps, and those it comes onto; null where none does. */
function firstStepOnto(
  grid: CellGrid,
  who: Fighter,
  way: readonly number[],
  snares: readonly Snare[]
): { readonly step: number; readonly stepped: readonly Snare[] } | null {
  for (let step = 1; step < way.length; step++) {
    const under = new Set(footprintOf(grid, { at: way[step], span: who.span }));
    const was = new Set(footprintOf(grid, { at: way[step - 1], span: who.span }));
    const isUnder = (cell: number): boolean => under.has(cell) && !was.has(cell);
    const stepped = snares.filter(({ cells }) => cells.some(isUnder));
    if (stepped.length > 0) return { step, stepped };
  }
  return null;
}

/** The box of cells a trap takes up on the floor, at its top left corner and how many it is across and down. */
export function boundsOfSnare(grid: CellGrid, { cells }: Pick<Snare, 'cells'>): Pick<RunThing, 'x' | 'y' | 'w' | 'h'> {
  const places = cells.map((cell) => cellColRow(grid, cell));
  const [cols, rows] = [places.map(({ col }) => col), places.map(({ row }) => row)];
  const [x, y] = [Math.min(...cols), Math.min(...rows)];
  return { x, y, w: Math.max(...cols) - x + 1, h: Math.max(...rows) - y + 1 };
}

/** Reads the traps of a floor, one that names no kind this version knows left out. */
export function readRunSnares(raw: unknown): Snare[] {
  return listOf(parsed(raw)).flatMap((one) => {
    const read = recordOf(one);
    const kind = SNARE_KINDS.find((known) => known === read['kind']);
    if (!kind || typeof read['id'] !== 'string') return [];
    const cells = (key: string): number[] =>
      listOf(read[key]).filter((cell): cell is number => Number.isInteger(cell) && (cell as number) >= 0);
    const over = cells('over');
    const from = whole(read['from'], -1, Number.MAX_SAFE_INTEGER, -1);
    const sprung = whole(read['sprung'], 0, 999, 0);
    const [look, again] = listOf(read['look']).map((face) => whole(face, 1, 20, 1));
    return [
      {
        id: read['id'],
        kind,
        cells: cells('cells'),
        tier: whole(read['tier'], 0, 3, 0),
        ...(over.length > 0 ? { over } : {}),
        ...(from < 0 ? {} : { from }),
        ...(again === undefined ? {} : { look: [look, again] as const }),
        ...(read['known'] === true ? { known: true } : {}),
        ...(read['off'] === true ? { off: true } : {}),
        ...(typeof read['last'] === 'string' ? { last: read['last'] } : {}),
        ...(sprung > 0 ? { sprung } : {}),
      },
    ];
  });
}

/** The cells of the ways to every room and to the stairs, each once, those nearest the way in first. */
function cellsTrodden(layout: SnaresWanted['layout'], open: ReturnType<typeof reachOf>, stairs: number): number[] {
  const middles = layout.rooms.map(roomCenter).map(({ x, y }) => Math.floor(y) * layout.width + Math.floor(x));
  return [...new Set([...middles, stairs].flatMap((cell) => (open.feet[cell] < Infinity ? wayTo(open, cell) : [])))];
}

/** Where a plate may lie before each statue of a floor, in a straight look from it. */
function platesOf(
  layout: SnaresWanted['layout'],
  ground: BattleGround,
  trodden: readonly number[],
  mayHold: (cell: number) => boolean
): { plate: number; statue: number }[] {
  const statues = (layout.furnishings ?? []).filter(({ piece }) => piece === 'gargoyle');
  const walked = new Set(trodden);
  return statues.flatMap(({ x, y }) => {
    const statue = y * layout.width + x;
    const plates = [...ground.cells.keys()].filter(
      (plate) =>
        BEFORE_STATUE.includes(cellsApart(ground.grid, plate, [statue])) &&
        mayHold(plate) &&
        hasLine(ground, { at: statue, span: 1 }, { at: plate, span: 1 })
    );
    const likely = plates.filter((plate) => walked.has(plate));
    return (likely.length > 0 ? likely : plates).map((plate) => ({ plate, statue }));
  });
}

/** The cells a trap of a kind takes at a place: a plate one, anything else ten feet across where there is room. */
function cellsOfKind(kind: SnareKind, cell: number, grid: CellGrid, isFree: (cell: number) => boolean): number[] {
  if (kind === 'darts' || kind === 'statue') return [cell];
  const { col, row } = cellColRow(grid, cell);
  const square = [0, 1].flatMap((down) => [0, 1].map((across) => cellIndexOf(grid, col + across, row + down)));
  const free = square.filter((one) => one >= 0 && isFree(one));
  if (kind === 'roof' || kind === 'net') return free;
  return free.length === square.length ? free : [cell];
}

/** How many cells apart a cell and the nearest of some others are. */
function cellsApart(grid: CellGrid, cell: number, others: readonly number[]): number {
  const here = cellColRow(grid, cell);
  return Math.min(
    ...others.map((other) => {
      const { col, row } = cellColRow(grid, other);
      return Math.max(Math.abs(col - here.col), Math.abs(row - here.row));
    })
  );
}
