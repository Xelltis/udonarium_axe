import { isWithin } from '@axe/domain/tabletop/convex-outline';

/*
 * What a thing of a table says of the storey it is of, as `Terrain.storey` holds it: nothing on the ground, else the
 * number of the storey, and for a piece of the floor of one how large the map is that the floor is of, with what of its
 * cell it is cut to where a stair takes the rest. A step of a stair built on one tells which stair it is of.
 */

/**
 * The most storeys what is built on a table has, the ground among them. A thing that says it is of one higher is of the
 * topmost there may be: every storey up to the highest told of is gone through wherever storeys are.
 */
export const MOST_STOREYS = 20;

/** A thing that says which storey it is of. */
export interface StoreyTagged {
  readonly storey: string;
}

/** Which storey of a map a thing is of, counted from the ground up, the ground being the first. */
export function storeyOf({ storey }: StoreyTagged): number {
  const told = Number.parseInt(storey, 10);
  return told > 1 ? Math.min(MOST_STOREYS, told) : 1;
}

/** Those of the things that are of one storey; the very list given where all of it is. */
export function onStorey<T extends StoreyTagged>(things: readonly T[], storey: number): readonly T[] {
  return things.every((thing) => storeyOf(thing) === storey)
    ? things
    : things.filter((thing) => storeyOf(thing) === storey);
}

/** Those of the things that are of no storey over the ground: what stands on that, or hangs over it as a bridge does. */
export function onGround<T extends StoreyTagged>(things: readonly T[]): readonly T[] {
  return onStorey(things, 1);
}

/** A piece of the floor of a storey: how large the map is that the floor is of, in cells, and what of itself it is cut to. */
export interface StoreyFloorPiece {
  readonly cols: number;
  readonly rows: number;
  /**
   * The corners of it, clockwise on the screen from the corner it is laid from, in cells, where it is what a stair leaves
   * of a cell. None for one that is a whole cell or a rectangle of them.
   */
  readonly cut?: FloorCut;
}

/** The corners of a piece of a floor cut to what a stair leaves of its cell, which is a convex outline. */
export type FloorCut = readonly { readonly x: number; readonly y: number }[];

const STOREY_FLOOR = /^\d+ floor (\d+)x(\d+)(?: cut (\d+,\d+(?: \d+,\d+){2,15}))?$/;
/** How finely the corners of a cut are told, in parts of a cell. */
const CUT_PARTS = 1e4;
/** How far off a side of a cut whatever stands there may be and still stand on it, in cells: as far as its corners are told. */
const ON_CUT_WITHIN = 1 / CUT_PARTS;

/**
 * What a block is as a piece of the floor of a storey, or null for any other block. All the pieces of a floor wear one
 * picture, which lies over the whole of the map: each shows what of it lies where the piece does.
 */
export function storeyFloorOf({ storey }: StoreyTagged): StoreyFloorPiece | null {
  const told = STOREY_FLOOR.exec(storey);
  if (!told) return null;
  const [, cols, rows, cut] = told;
  return { cols: Number(cols), rows: Number(rows), ...(cut ? { cut: cutTold(cut) } : {}) };
}

function cutTold(cut: string): FloorCut {
  return cut.split(' ').map((corner) => {
    const [x, y] = corner.split(',').map((value) => Number(value) / CUT_PARTS);
    return { x, y };
  });
}

/** What was last read of the pieces that are cut, which are asked for by whatever walks over them, over and over. */
const cutsRead = new Map<string, FloorCut | null>();
const MOST_CUTS_READ = 2000;

/** What a block is cut to, as a piece of the floor of a storey beside a stair is; null for one that is all it is wide and deep. */
export function floorCutOf({ storey }: StoreyTagged): FloorCut | null {
  if (!storey?.includes(' cut ')) return null;
  const held = cutsRead.get(storey);
  if (held !== undefined) return held;
  const cut = storeyFloorOf({ storey })?.cut ?? null;
  if (cutsRead.size >= MOST_CUTS_READ) cutsRead.clear();
  cutsRead.set(storey, cut);
  return cut;
}

/** Whether what stands at a point, in cells from where the cut is told, stands on a piece cut so, sides included. */
export function isOnCut(cut: FloorCut, x: number, y: number): boolean {
  return isWithin(cut, { x, y }, -ON_CUT_WITHIN);
}

/** Some corners as those of a cut are told and read back, no finer than that. */
export function cutAsTold(cut: FloorCut): FloorCut {
  return cut.map(({ x, y }) => ({ x: partsOf(x) / CUT_PARTS, y: partsOf(y) / CUT_PARTS }));
}

function partsOf(value: number): number {
  return Math.round(value * CUT_PARTS);
}

/** What a thing of a storey says it is of; nothing for one of the ground. */
export function storeyTold(storey: number, floor?: StoreyFloorPiece): string {
  if (storey < 2) return '';
  if (!floor) return `${storey}`;
  const cut = floor.cut ? ` cut ${floor.cut.map(({ x, y }) => `${partsOf(x)},${partsOf(y)}`).join(' ')}` : '';
  return `${storey} floor ${floor.cols}x${floor.rows}${cut}`;
}

const STOREY_STEP = /^\d+ step (.+)$/;

/** What a step of a stair built on a storey over the ground says it is of, for the floor over it to be left open for that. */
export function storeyStepTold(storey: number, stair: string): string {
  return storey < 2 ? '' : `${storey} step ${stair}`;
}

/** Which stair a block is a step of, or null for one that is no step. */
export function storeyStairOf({ storey }: StoreyTagged): string | null {
  return STOREY_STEP.exec(storey)?.[1] ?? null;
}
