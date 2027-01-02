import { keptOfBlocks } from '@axe/domain/adventure/kept-blocks';
import { listOf, parsed, recordOf, whole } from '@axe/domain/adventure/run-text';
import { type BattleGround, hasLine } from '@axe/domain/rules5e/battle-ground';
import type { DungeonLayout, FurnishingId } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { lockedCells } from '@axe/domain/tabletop/dungeon/locked-by-lever';
import { cellColRow } from '@axe/domain/tabletop/fog/cell-grid';
import type { Terrain } from '@axe/domain/tabletop/terrain';

/** The furniture of a floor that may be opened, broken open or gone through for what is in it. */
export const OPENED_KINDS = [
  'treasureChest',
  'sarcophagus',
  'coffin',
  'mineCart',
  'bookshelf',
  'wardrobe',
  'barrel',
  'crate',
  'storageJars',
] as const satisfies readonly FurnishingId[];
export type OpenedKind = (typeof OPENED_KINDS)[number];

/** The furniture of a floor that does something for whoever goes to it, once: a spring to drink of, a shrine to pray at. */
export const WONDER_KINDS = ['holyFountain', 'shrine'] as const satisfies readonly FurnishingId[];
export type WonderKind = (typeof WONDER_KINDS)[number];

/** The furniture of a floor somebody may put a hand to: what is in the first is opened, and a lever opens a door elsewhere. */
export const TOUCHED_KINDS = [...OPENED_KINDS, ...WONDER_KINDS, 'lever'] as const satisfies readonly FurnishingId[];
export type TouchedKind = (typeof TOUCHED_KINDS)[number];

/** What there is on a floor for the party to do something with. */
export const RUN_THING_KINDS = ['stairs', ...TOUCHED_KINDS] as const;
export type RunThingKind = (typeof RUN_THING_KINDS)[number];

/**
 * One of the things of a floor the party may do something with. The block it stands as is told by where it
 * stands, as blocks keep no identifier through a save.
 */
export interface RunThing {
  readonly id: string;
  readonly kind: RunThingKind;
  /** The cell at its top left corner. */
  readonly x: number;
  readonly y: number;
  /** How many cells it takes across and down. */
  readonly w: number;
  readonly h: number;
  /** Whether what there was to do with it has been done. */
  readonly done: boolean;
  /** For a lever, the cells of the doors it unlocks and opens. */
  readonly opens?: readonly number[];
  /** For a spring, whether its water is tainted, which nobody knows of. */
  readonly foul?: true;
}

/** How near the stairs, in cells, somebody has to be to go down them with the rest. */
const BY_THE_STAIRS = 3;

/** Whether something of a floor may be opened. */
export function isOpenable(thing: RunThing): thing is RunThing & { readonly kind: OpenedKind } {
  return (OPENED_KINDS as readonly string[]).includes(thing.kind);
}

/** Whether something of a floor is a spring or a shrine. */
export function isWonder(thing: RunThing): thing is RunThing & { readonly kind: WonderKind } {
  return (WONDER_KINDS as readonly string[]).includes(thing.kind);
}

/** Whether something of a floor is there for somebody to put a hand to. */
export function isTouched(thing: RunThing): thing is RunThing & { readonly kind: TouchedKind } {
  return (TOUCHED_KINDS as readonly string[]).includes(thing.kind);
}

/** The things of a floor just laid out. A piece with another stacked on it is left out, as it holds that up. */
export function thingsOfLayout({
  entrance,
  exit,
  furnishings = [],
  doorLeaves,
  width,
}: Pick<DungeonLayout, 'entrance' | 'exit' | 'furnishings' | 'doorLeaves' | 'width'>): RunThing[] {
  const hasStairs = exit.x !== entrance.x || exit.y !== entrance.y;
  const stairs: RunThing = { id: 'stairs', kind: 'stairs', x: exit.x, y: exit.y, w: 1, h: 1, done: false };
  const touched = furnishings.flatMap(({ piece, stack, x, y, w, h }, at): RunThing[] => {
    const kind = TOUCHED_KINDS.find((one) => one === piece);
    const opens = kind === 'lever' ? { opens: lockedCells({ doorLeaves, width }) } : {};
    return kind && !stack?.length ? [{ id: `f${at}`, kind, x, y, w, h, done: false, ...opens }] : [];
  });
  return [...(hasStairs ? [stairs] : []), ...touched];
}

/** Where the middle of each of some blocks is, by how many pixels a cell is, and by the half of a cell that is nearest. */
const byMiddles = keptOfBlocks((cellPx: number, blocks) => {
  const found = new Map<string, { block: Terrain; x: number; y: number }[]>();
  for (const block of blocks) {
    const x = block.location.x + (block.width * cellPx) / 2;
    const y = block.location.y + (block.depth * cellPx) / 2;
    const key = nearestHalf(x / cellPx, y / cellPx);
    const there = found.get(key);
    if (there) there.push({ block, x, y });
    else found.set(key, [{ block, x, y }]);
  }
  return found;
});

/** The half of a cell nearest a point told in cells, as the middle of anything as wide as so many whole cells is on one. */
function nearestHalf(x: number, y: number): string {
  return `${Math.round(x * 2)}:${Math.round(y * 2)}`;
}

/**
 * What tells the block each thing stands as among those of a floor, the one nearest the floor about its middle, or null
 * where it is gone. Where the blocks stand is read once for all the things asked about.
 */
export function blocksByThing(
  blocks: readonly Terrain[],
  cellPx: number
): (thing: Pick<RunThing, 'x' | 'y' | 'w' | 'h'>) => Terrain | null {
  const stood = byMiddles(cellPx, blocks);
  return ({ x, y, w, h }) => {
    const [midX, midY] = [(x + w / 2) * cellPx, (y + h / 2) * cellPx];
    const near = stood.get(nearestHalf(x + w / 2, y + h / 2)) ?? [];
    const there = near.filter((one) => Math.abs(one.x - midX) < cellPx / 4 && Math.abs(one.y - midY) < cellPx / 4);
    return there.map(({ block }) => block).sort((a, b) => a.altitude - b.altitude)[0] ?? null;
  };
}

/** The block one thing stands as (see {@link blocksByThing}). */
export function blockOf(
  blocks: readonly Terrain[],
  thing: Pick<RunThing, 'x' | 'y' | 'w' | 'h'>,
  cellPx: number
): Terrain | null {
  return blocksByThing(blocks, cellPx)(thing);
}

/** Reads the things of a floor, one that names no kind this version knows left out. */
export function readRunThings(raw: unknown): RunThing[] {
  return listOf(parsed(raw)).flatMap((one) => {
    const read = recordOf(one);
    const kind = RUN_THING_KINDS.find((known) => known === read['kind']);
    if (!kind || typeof read['id'] !== 'string') return [];
    const cell = (key: string): number => whole(read[key], 0, 9999, 0);
    const span = (key: string): number => whole(read[key], 1, 99, 1);
    const opens = listOf(read['opens']).filter((at): at is number => Number.isInteger(at) && (at as number) >= 0);
    return [
      {
        id: read['id'],
        kind,
        x: cell('x'),
        y: cell('y'),
        w: span('w'),
        h: span('h'),
        done: read['done'] === true,
        ...(opens.length > 0 ? { opens } : {}),
        ...(read['foul'] === true ? { foul: true } : {}),
      },
    ];
  });
}

/** Whether somebody stands within so many cells of a thing, or of any cells of the floor, with no wall between them. */
export function isBy(
  ground: BattleGround,
  thing: Pick<RunThing, 'x' | 'y' | 'w' | 'h'>,
  who: { readonly at: number; readonly span: number },
  within: number
): boolean {
  const { col, row } = cellColRow(ground.grid, who.at);
  const gap = (from: number, span: number, at: number, length: number): number =>
    Math.max(0, at - (from + span - 1), from - (at + length - 1));
  if (Math.max(gap(col, who.span, thing.x, thing.w), gap(row, who.span, thing.y, thing.h)) > within) return false;
  return cellsOf(ground, thing).some((at) => hasLine(ground, who, { at, span: 1 }));
}

/** The cells a thing stands on. */
function cellsOf({ grid: { cols } }: BattleGround, { x, y, w, h }: Pick<RunThing, 'x' | 'y' | 'w' | 'h'>): number[] {
  return Array.from({ length: w * h }, (_, at) => (y + Math.floor(at / w)) * cols + x + (at % w));
}

/** How far from a cell what makes water pure there reaches, in cells. */
const PURE_WITHIN = 1;

/** The things of a floor once the water by a cell has been made pure, or null where none of it was tainted. */
export function purifiedAt(
  things: readonly RunThing[],
  { col, row }: { readonly col: number; readonly row: number }
): RunThing[] | null {
  const isBad = ({ x, y, w, h, foul }: RunThing): boolean =>
    foul === true && Math.max(x - col, col - (x + w - 1), y - row, row - (y + h - 1)) <= PURE_WITHIN;
  if (!things.some(isBad)) return null;
  return things.map((thing) => {
    if (!isBad(thing)) return thing;
    const { foul: _, ...pure } = thing;
    return pure;
  });
}

/** The stairs down of a floor, or null where it has none. */
export function stairsOf(raw: unknown): RunThing | null {
  return readRunThings(raw).find(({ kind }) => kind === 'stairs') ?? null;
}

/** Whether all of a party that is on its feet stands by the stairs down, for it to go down them. */
export function isPartyAtStairs(
  ground: BattleGround,
  things: unknown,
  party: readonly { readonly at: number; readonly span: number }[]
): boolean {
  const stairs = stairsOf(things);
  return stairs !== null && party.length > 0 && party.every((one) => isBy(ground, stairs, one, BY_THE_STAIRS));
}
