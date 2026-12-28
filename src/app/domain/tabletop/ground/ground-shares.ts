import type { FieldSeason } from '@axe/domain/tabletop/field/field-models';

/**
 * What painted ground wears: how much of each of `GROUND_PAINT_LAYERS`, which are grass, soil, rock and
 * sand, out of `GROUND_PAINT_FULL`. What is left short of that shows the picture of the ground under it.
 */
export type GroundShares = readonly [grass: number, dirt: number, rock: number, sand: number];

export const BARE_GROUND: GroundShares = [0, 0, 0, 0];

/** The one laid over with so much of the other, from none of it to 1, all of it. */
export function mixShares(under: GroundShares, over: GroundShares, share: number): GroundShares {
  const left = 1 - share;
  return [
    under[0] * left + over[0] * share,
    under[1] * left + over[1] * share,
    under[2] * left + over[2] * share,
    under[3] * left + over[3] * share,
  ];
}

/** Several laid together in even parts. */
export function meanShares(all: readonly GroundShares[]): GroundShares {
  let [grass, dirt, rock, sand] = BARE_GROUND;
  for (const shares of all) {
    grass += shares[0];
    dirt += shares[1];
    rock += shares[2];
    sand += shares[3];
  }
  const many = Math.max(1, all.length);
  return [grass / many, dirt / many, rock / many, sand / many];
}

/** How much of the ground is still seen in winter, for the snow laid over its picture to show through it. */
const WINTER_COVER = 0.2;
/** What autumn makes of the grass: so much of it left, the rest withered to straw and leaf mould. */
const AUTUMN_GRASS: GroundShares = [0.5, 0.2, 0, 0.3];

/** The same ground in a season: its grass withered in autumn, and nearly all of it under snow in winter. */
export function sharesInSeason(shares: GroundShares, season: FieldSeason): GroundShares {
  if (season === 'winter') return mixShares(BARE_GROUND, shares, WINTER_COVER);
  if (season !== 'autumn') return shares;
  const [grass, dirt, rock, sand] = shares;
  return [grass * AUTUMN_GRASS[0], dirt + grass * AUTUMN_GRASS[1], rock, sand + grass * AUTUMN_GRASS[3]];
}
