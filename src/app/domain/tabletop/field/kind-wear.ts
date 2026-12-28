import { clamp } from '@axe/core/util/clamp';
import { fbm, levelOfShare, makeValueNoise } from '@axe/domain/tabletop/field/field-noise';
import { cellsOver } from '@axe/domain/tabletop/field/field-sample-points';
import type { GridType } from '@axe/domain/tabletop/grid-type';
import { BARE_GROUND, type GroundShares, meanShares, mixShares } from '@axe/domain/tabletop/ground/ground-shares';
import type { MapSize } from '@axe/domain/tabletop/map-blocks';

/** Patches of some kinds of ground that wear something else than the rest of them. */
export interface KindMottle<K extends string | number> {
  readonly on: readonly K[];
  readonly wears: GroundShares;
  /** How much of the ground they come to, from none of it to 1. */
  readonly share: number;
  /** About how far across one is, in cells. */
  readonly across: number;
}

/** What each kind of ground of a board wears, one kind to a cell. A kind left out shows its picture alone. */
export interface KindWear<K extends string | number> {
  readonly grounds: Readonly<Partial<Record<K, GroundShares>>>;
  readonly mottles: readonly KindMottle<K>[];
}

/** What a cell wears where it is told of further: by its kind, its index and the point of the board asked for. */
export type WearFinish<K> = (worn: GroundShares, kind: K, index: number, x: number, y: number) => GroundShares;

/** How far the edge of a patch takes to fade out, over a share of its noise. */
const PATCH_EDGE = 0.09;

/**
 * What the ground wears at every point of a board laid out a kind of ground to the cell, in cells from its top
 * left: what the cells it lies under wear in even parts, so that each kind runs into the next over the half
 * cell to either side of where they meet, and out to nothing at a cell that is not painted. `kindOf` gives the
 * kind of a cell, or null for one to be left as its picture; `finish` turns what a cell wears once more. A
 * cell under a thin wall wears nothing at its middle, and at each edge what lies on that side of the wall. Past
 * the board's edge the ground runs on as the cell at it.
 */
export function kindPaint<K extends string | number>(
  { grounds, mottles }: KindWear<K>,
  kindOf: (index: number) => K | null,
  finish: WearFinish<K>,
  { width, height }: MapSize,
  gridType: GridType,
  seed: number,
  isUnderWall: (index: number) => boolean = () => false
): (x: number, y: number) => GroundShares | null {
  const patches = mottles.map((mottle, at) => ({
    ...mottle,
    noise: makeValueNoise(seed + 8209 + at * 97),
    from: levelOfShare(mottle.share),
  }));
  return (x, y) => {
    const worn: GroundShares[] = [];
    const thickHere: number[] = [];
    for (const cell of cellsOver(gridType, x, y)) {
      const index = clamp(cell.y, 0, height - 1) * width + clamp(cell.x, 0, width - 1);
      if (isUnderWall(index)) continue;
      const kind = kindOf(index);
      let own = kind === null ? undefined : grounds[kind];
      if (kind === null || !own) {
        worn.push(BARE_GROUND);
        continue;
      }
      for (let at = 0; at < patches.length; at++) {
        const { on, wears, noise, across, from } = patches[at];
        if (!on.includes(kind)) continue;
        thickHere[at] ??= clamp((fbm(noise, x / across, y / across, 2) - from) / PATCH_EDGE, 0, 1);
        own = mixShares(own, wears, thickHere[at]);
      }
      worn.push(finish(own, kind, index, x, y));
    }
    return worn.length === 0 ? null : meanShares(worn);
  };
}
