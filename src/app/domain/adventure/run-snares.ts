import { listOf, parsed, recordOf, whole } from '@axe/domain/adventure/run-text';
import type { RunThing } from '@axe/domain/adventure/run-things';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import {
  type BattleGround,
  footprintOf,
  GROUND,
  hasLine,
  hasRoom,
  reachOf,
  wayTo,
} from '@axe/domain/rules5e/battle-ground';
import type { EncounterGrade } from '@axe/domain/rules5e/encounter-grades';
import { hasRoomForStone, runOf, type StoneRolling, WAYS } from '@axe/domain/rules5e/rolling-stones';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { SNARE_CLUES, SNARE_COVERS, SNARE_DANGERS, type SnareDanger } from '@axe/domain/rules5e/snare-rules';
import {
  isOffFloor,
  isUnderfoot,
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

/** From which level a great stone is let go at a party: by the newer rules, only from where the book has it set. */
const STONE_FROM: Readonly<Record<RulesEdition, number>> = { '5.1': DEADLY_FROM, '5.2.1': 11 };
/** From which level on a rift that flings one out of the world is no more than a trap of the book does. */
const RIFT_FROM = 11;
/** How many cells before its plate a stone comes down, and how many it has to roll on at the least. */
const BEFORE_PLATE = [2, 3, 4];
const LEAST_RUN = 5;

/** How much harm the traps of an adventure of each grade are meant to do, by the older rules. */
const DANGER_OF: Readonly<Record<EncounterGrade, SnareDanger>> = {
  low: 'setback',
  moderate: 'dangerous',
  high: 'deadly',
};
/** How deep the pits of each danger are by the older rules, in feet: those with a cloth over them, and the rest. */
const CLOTH_DEPTH = 10;
const LID_DEPTHS: Readonly<Record<SnareDanger, readonly number[]>> = {
  setback: [10],
  dangerous: [10, 20],
  deadly: [20, 30],
};
/** From which tier on a mouth of stone, where a party is to be tried hard, has a spell on it that draws them to it. */
const PULLING_TIER = 2;
/** How many of the spiked pits of the older rules have poison on the spikes: one in so many. */
const POISONED_ONE_IN = 3;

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
  /** How hard the adventure is meant to be. */
  readonly grade: EncounterGrade;
  readonly edition: RulesEdition;
  /** Whether some of them are of those that terrify or fray the mind, by the newer rules (see `dread.ts`). */
  readonly dreads?: boolean;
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
  const { layout, ground, count, level, grade, edition, dreads = false, start, draw } = wanted;
  if (count < 1 || start.length < 1) return [];
  const { grid } = ground;
  const { mayHold, isWayLeft, ways } = lieOf({ layout, ground, start });
  const trodden = ways.filter(mayHold);
  const kinds = [
    ...new Set([
      ...GENTLE[edition],
      ...(level >= DEADLY_FROM ? DEADLY : []),
      ...(level >= STONE_FROM[edition] ? (['stone'] as const) : []),
      ...(edition === '5.1' && level >= DEADLY_FROM ? (['maw'] as const) : []),
      ...(dreads && edition === '5.2.1' ? (['terrors'] as const) : []),
      ...(dreads && edition === '5.2.1' && level >= RIFT_FROM ? (['rift'] as const) : []),
    ]),
  ];
  const shut = new Set<number>();
  const set: Snare[] = [];

  const fits = (cells: readonly number[]): boolean =>
    cells.length > 0 &&
    set.every((other) => cellsApart(grid, cells[0], other.cells) >= APART) &&
    isWayLeft(new Set([...shut, ...cells]));

  for (let nth = 0; nth < count; nth++) {
    const kind = kinds[Math.floor(draw() * kinds.length)];
    const sites =
      kind === 'statue'
        ? platesOf(layout, ground, trodden, mayHold)
        : kind === 'stone'
          ? stonesOver(ground, trodden)
          : kind === 'maw'
            ? mouthsIn(ground, [...ground.cells.keys()].filter(mayHold))
            : trodden;
    for (let tried = 0; tried < TRIES && sites.length > 0; tried++) {
      const site = sites[Math.floor(draw() * sites.length)];
      const cell = typeof site === 'number' ? site : site.plate;
      const cells = cellsOfKind(kind, cell, grid, mayHold);
      if (!fits(cells)) continue;
      set.push({
        id: `t${nth}`,
        kind,
        cells,
        tier: tierOf(level),
        look: lookRolled(draw),
        pored: lookRolled(draw),
        ...(typeof site === 'number' ? {} : { from: site.from }),
        ...(edition === '5.1' ? asOfOld(kind, DANGER_OF[grade], tierOf(level), draw) : {}),
      });
      for (const one of cells) shut.add(one);
      break;
    }
  }
  return set;
}

/** How a floor lies for whoever comes in on it: where something may be set, and the ways they are likely to walk. */
interface Lie {
  /** Whether a cell can be got to and holds nothing, well clear of the way in and the stairs down. */
  readonly mayHold: (cell: number) => boolean;
  /** Whether all that can be got to still can with some cells left alone. */
  readonly isWayLeft: (shut: ReadonlySet<number>) => boolean;
  /** The cells of the ways to its rooms and its stairs. */
  readonly ways: readonly number[];
}

function lieOf({ layout, ground, start }: Pick<SnaresWanted, 'layout' | 'ground' | 'start'>): Lie {
  const { grid } = ground;
  const walker = { at: start[0], span: 1, opens: true };
  const open = reachOf(ground, walker, Infinity);
  const isOpen = (cell: number): boolean => cell >= 0 && open.feet[cell] < Infinity;
  const reachable = Array.from(open.feet.keys()).filter(isOpen);
  const stairs = layout.exit.y * layout.width + layout.exit.x;
  return {
    mayHold: (cell) =>
      isOpen(cell) &&
      hasRoom(ground, { at: cell, span: 1 }) &&
      cellsApart(grid, cell, start) >= CLEAR_OF_START &&
      cellsApart(grid, cell, [stairs]) >= CLEAR_OF_STAIRS,
    isWayLeft: (shut) => {
      const { feet } = reachOf(ground, walker, Infinity, { shut });
      return reachable.every((cell) => shut.has(cell) || feet[cell] < Infinity);
    },
    ways: cellsTrodden(layout, open, stairs),
  };
}

/** How often a floor as foul as a sewer has filth lying about it, and how far from any trap that lies, in cells. */
const FILTH_CHANCE = 1 / 2;
const FILTH_APART = 2;

/**
 * Where filth with the plague of the sewers in it lies on a floor, ten feet across, for all to see: off the ways to its
 * rooms and its stairs, where nobody has to wade through it. The same draws lay it in the same place.
 */
export function placeFilth(
  { layout, ground, start, draw }: Pick<SnaresWanted, 'layout' | 'ground' | 'start' | 'draw'>,
  set: readonly Snare[]
): Snare[] {
  if (start.length < 1 || draw() >= FILTH_CHANCE) return [];
  const { grid } = ground;
  const { mayHold, isWayLeft, ways } = lieOf({ layout, ground, start });
  const walked = new Set(ways);
  const isFree = (cell: number): boolean =>
    mayHold(cell) && !walked.has(cell) && set.every(({ cells }) => cellsApart(grid, cell, cells) >= FILTH_APART);
  const sites = [...ground.cells.keys()].filter(isFree);
  const taken = new Set(set.flatMap(({ cells }) => cells));
  for (let tried = 0; tried < TRIES && sites.length > 0; tried++) {
    const cells = cellsOfKind('filth', sites[Math.floor(draw() * sites.length)], grid, isFree);
    if (cells.length < 2 || !isWayLeft(new Set([...taken, ...cells]))) continue;
    return [{ id: 'filth', kind: 'filth', cells, tier: 0, known: true }];
  }
  return [];
}

/** What there is to a trap of the older rules besides: how much harm it is meant to do, and what a pit of it is like. */
function asOfOld(kind: SnareKind, danger: SnareDanger, tier: number, draw: Draw): Partial<Snare> {
  if (kind === 'maw') return { danger, ...(danger === 'deadly' && tier >= PULLING_TIER ? { draws: true } : {}) };
  if (kind !== 'pit' && kind !== 'spikes') return { danger };
  const cover = SNARE_COVERS[Math.floor(draw() * SNARE_COVERS.length)];
  const depths = LID_DEPTHS[danger];
  const deep = cover === 'cloth' ? CLOTH_DEPTH : depths[Math.floor(draw() * depths.length)];
  const isPoisoned = kind === 'spikes' && Math.floor(draw() * POISONED_ONE_IN) === 0;
  return { danger, cover, deep, ...(isPoisoned ? { poisoned: true } : {}) };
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
  if (isOffFloor(who)) return null;
  const set = (battle.snares ?? []).filter((snare) => isUnderfoot(battle, snare));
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
  if (isOffFloor(who)) return null;
  const isKnown = (snare: Snare): boolean => snare.known === true && isUnderfoot(battle, snare);
  const onto = firstStepOnto(battle.ground.grid, who, way, (battle.snares ?? []).filter(isKnown));
  return onto === null ? null : onto.step - 1;
}

/** How many steps of a way take somebody into filth, where they stop, or null where there is none in the way. */
export function stepsIntoFilth(battle: Battle, who: Fighter, way: readonly number[]): number | null {
  if (isOffFloor(who)) return null;
  const filth = (battle.snares ?? []).filter(({ kind }) => kind === 'filth');
  return firstStepOnto(battle.ground.grid, who, way, filth)?.step ?? null;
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

/**
 * Reads the traps of a floor, one that names no kind this version knows left out. One of an older seat, with only the
 * dice everybody looks over the ground by, is pored over by the same.
 */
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
    const found = listOf(read['found']);
    const deep = whole(read['deep'], 0, MOST_DEEP, 0);
    const rolling = stoneRead(read['rolling']);
    const trod = listOf(read['trod']).filter((mark): mark is string => typeof mark === 'string');
    return [
      {
        id: read['id'],
        kind,
        cells: cells('cells'),
        tier: whole(read['tier'], 0, 3, 0),
        ...(over.length > 0 ? { over } : {}),
        ...(from < 0 ? {} : { from }),
        ...facesRead('look', read['look']),
        ...facesRead('pored', read['pored'] ?? read['look']),
        ...namedAs('danger', SNARE_DANGERS, read['danger']),
        ...namedAs('cover', SNARE_COVERS, read['cover']),
        ...(read['poisoned'] === true ? { poisoned: true } : {}),
        ...(read['draws'] === true ? { draws: true } : {}),
        ...(deep > 0 ? { deep } : {}),
        ...(read['shut'] === true ? { shut: true } : {}),
        ...(rolling ? { rolling } : {}),
        ...(trod.length > 0 ? { trod } : {}),
        ...(read['known'] === true ? { known: true } : {}),
        ...(Array.isArray(read['found']) ? { found: SNARE_CLUES.filter((clue) => found.includes(clue)) } : {}),
        ...(read['off'] === true ? { off: true } : {}),
        ...(read['roped'] === true ? { roped: true } : {}),
        ...(typeof read['last'] === 'string' ? { last: read['last'] } : {}),
        ...(sprung > 0 ? { sprung } : {}),
      },
    ];
  });
}

/** The two dice rolled for a trap under a name, or nothing where it was read with none. */
function facesRead(key: 'look' | 'pored', raw: unknown): Pick<Snare, 'look' | 'pored'> {
  const [first, again] = listOf(raw).map((face) => whole(face, 1, 20, 1));
  return again === undefined ? {} : { [key]: [first, again] as const };
}

/** What a trap was read with under a name, of the words there are for that, or nothing. */
function namedAs<K extends string, T extends string>(key: K, words: readonly T[], raw: unknown): Partial<Record<K, T>> {
  const word = words.find((one) => one === raw);
  return word === undefined ? {} : ({ [key]: word } as Record<K, T>);
}

/** The stone a trap was read to have let go of, or null where it has not. */
function stoneRead(raw: unknown): StoneRolling | null {
  const read = recordOf(raw);
  const at = whole(read['at'], -1, Number.MAX_SAFE_INTEGER, -1);
  const [across, down] = listOf(read['step']).map((step) => whole(step, -1, 1, 0));
  const step = WAYS.find((way) => way[0] === across && way[1] === down);
  if (at < 0 || !step) return null;
  const lost = whole(read['lost'], 0, MOST_LOST, 0);
  return {
    at,
    step,
    feet: whole(read['feet'], 0, MOST_DEEP, 0),
    initiative: whole(read['initiative'], -MOST_DEEP, MOST_DEEP, 0),
    ...(lost > 0 ? { lost } : {}),
  };
}

/** The most feet, and the most hit points, anything about a trap is read to have. */
const MOST_DEEP = 999;
const MOST_LOST = 999;

/** Where the plate and the trapdoor of a great stone may lie on trodden ground: in line, with a long roll before it. */
function stonesOver(ground: BattleGround, trodden: readonly number[]): { plate: number; from: number }[] {
  const { grid } = ground;
  return trodden.flatMap((plate) => {
    const { col, row } = cellColRow(grid, plate);
    return WAYS.flatMap(([across, down]) =>
      BEFORE_PLATE.flatMap((before) =>
        [0, 1].flatMap((aside) => {
          const [x, y] = [
            col - across * before - Math.abs(down) * aside,
            row - down * before - Math.abs(across) * aside,
          ];
          const from = cellIndexOf(grid, x, y);
          if (from < 0 || !hasRoomForStone(ground, from)) return [];
          return runOf(ground, from, [across, down]) >= LEAST_RUN ? [{ plate, from }] : [];
        })
      )
    );
  });
}

/** Where a face with a mouth of nothing may look out of a wall: the cell before it, and that of the wall it is in. */
function mouthsIn(ground: BattleGround, floor: readonly number[]): { plate: number; from: number }[] {
  const WALL = GROUND.solid | GROUND.opaque;
  return floor.flatMap((plate) => {
    const { col, row } = cellColRow(ground.grid, plate);
    const walls = WAYS.map(([across, down]) => cellIndexOf(ground.grid, col + across, row + down));
    return walls.filter((wall) => wall >= 0 && (ground.cells[wall] & WALL) === WALL).map((from) => ({ plate, from }));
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
): { plate: number; from: number }[] {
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
    return (likely.length > 0 ? likely : plates).map((plate) => ({ plate, from: statue }));
  });
}

/** The cells a trap of a kind takes at a place: a plate one, anything else ten feet across where there is room. */
function cellsOfKind(kind: SnareKind, cell: number, grid: CellGrid, isFree: (cell: number) => boolean): number[] {
  if (kind === 'darts' || kind === 'statue' || kind === 'stone' || kind === 'maw') return [cell];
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
