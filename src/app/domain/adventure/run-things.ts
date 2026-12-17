import { listOf, parsed, recordOf, whole } from '@axe/domain/adventure/run-text';
import { type BattleGround, hasLine } from '@axe/domain/rules5e/battle-ground';
import type { DungeonLayout } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { cellColRow } from '@axe/domain/tabletop/fog/cell-grid';
import type { Terrain } from '@axe/domain/tabletop/terrain';

/** What there is on a floor for the party to do something with. */
export const RUN_THING_KINDS = ['stairs'] as const;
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
}

/** How near the stairs, in cells, somebody has to be to go down them with the rest. */
const BY_THE_STAIRS = 3;

/** The things of a floor just laid out. */
export function thingsOfLayout({ entrance, exit }: Pick<DungeonLayout, 'entrance' | 'exit'>): RunThing[] {
  const hasStairs = exit.x !== entrance.x || exit.y !== entrance.y;
  return hasStairs ? [{ id: 'stairs', kind: 'stairs', x: exit.x, y: exit.y, w: 1, h: 1, done: false }] : [];
}

/** The block a thing stands as, the one nearest the floor about its middle, or null where it is gone. */
export function blockOf(
  blocks: readonly Terrain[],
  { x, y, w, h }: Pick<RunThing, 'x' | 'y' | 'w' | 'h'>,
  cellPx: number
): Terrain | null {
  const isInMiddle = ({ location, width, depth }: Terrain): boolean =>
    Math.abs(location.x + (width * cellPx) / 2 - (x + w / 2) * cellPx) < cellPx / 4 &&
    Math.abs(location.y + (depth * cellPx) / 2 - (y + h / 2) * cellPx) < cellPx / 4;
  return blocks.filter(isInMiddle).sort((a, b) => a.altitude - b.altitude)[0] ?? null;
}

/** Reads the things of a floor, one that names no kind this version knows left out. */
export function readRunThings(raw: unknown): RunThing[] {
  return listOf(parsed(raw)).flatMap((one) => {
    const read = recordOf(one);
    const kind = RUN_THING_KINDS.find((known) => known === read['kind']);
    if (!kind || typeof read['id'] !== 'string') return [];
    const cell = (key: string): number => whole(read[key], 0, 9999, 0);
    const span = (key: string): number => whole(read[key], 1, 99, 1);
    return [
      { id: read['id'], kind, x: cell('x'), y: cell('y'), w: span('w'), h: span('h'), done: read['done'] === true },
    ];
  });
}

/** Whether somebody stands within so many cells of a thing, with no wall between them. */
export function isBy(
  ground: BattleGround,
  thing: RunThing,
  who: { readonly at: number; readonly span: number },
  within: number
): boolean {
  const { col, row } = cellColRow(ground.grid, who.at);
  const gap = (from: number, span: number, at: number, length: number): number =>
    Math.max(0, at - (from + span - 1), from - (at + length - 1));
  if (Math.max(gap(col, who.span, thing.x, thing.w), gap(row, who.span, thing.y, thing.h)) > within) return false;
  return hasLine(ground, who, { at: thing.y * ground.grid.cols + thing.x, span: 1 });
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
