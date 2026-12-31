/*
 * What a thing of a table says of the storey it is of, as `Terrain.storey` holds it: nothing on the ground, else the
 * number of the storey, and for a piece of the floor of one how large the map is that the floor is of.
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

/** How large the map is, in cells, that a piece of the floor of a storey is of. */
export interface StoreyFloorSize {
  readonly cols: number;
  readonly rows: number;
}

const STOREY_FLOOR = /^\d+ floor (\d+)x(\d+)$/;

/**
 * What map a block is a piece of the floor of a storey of, or null for any other block. All the pieces of a floor wear one
 * picture, which lies over the whole of the map: each shows what of it lies where the piece does.
 */
export function storeyFloorOf({ storey }: StoreyTagged): StoreyFloorSize | null {
  const told = STOREY_FLOOR.exec(storey);
  return told ? { cols: Number(told[1]), rows: Number(told[2]) } : null;
}

/** What a thing of a storey says it is of; nothing for one of the ground. */
export function storeyTold(storey: number, floor?: StoreyFloorSize): string {
  if (storey < 2) return '';
  return floor ? `${storey} floor ${floor.cols}x${floor.rows}` : `${storey}`;
}
