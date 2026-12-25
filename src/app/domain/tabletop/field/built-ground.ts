import type { FieldSeason } from '@axe/domain/tabletop/field/field-models';
import { kindPaint, type KindWear } from '@axe/domain/tabletop/field/kind-wear';
import type { GridType } from '@axe/domain/tabletop/grid-type';
import { BARE_GROUND, type GroundShares, mixShares, sharesInSeason } from '@axe/domain/tabletop/ground/ground-shares';
import type { MapPoint, MapSize } from '@axe/domain/tabletop/map-blocks';

/** What the ground of a place people have built wears, told by the band each cell of it is. */
export interface BuiltWear extends KindWear<number> {
  /** How thick the snow of a winter lies on each band, from none to 1: none under a roof, and thin where it is trodden. */
  readonly snow: readonly number[];
}

/** What the bed of a stream wears. */
const STREAM_BED: GroundShares = [0, 6, 6, 1];
/** The kind its cells go by, which no band of ground does. */
const STREAM = -1;
/** How much of what the ground wears the thickest snow hides. */
const HIDDEN_BY_SNOW = 0.93;

/**
 * What the ground of a village, a fort or a town wears at every point of the board: what each of its bands
 * does, each run into the next, and nothing where a house stands on it, by `isBuilt`, nor in a band that wears
 * nothing, as a floor. The ground stops at the walls of a house, which are thinner than their cells. Its stream runs over earth and stones.
 */
export function builtPaint(
  { grounds, mottles, snow }: BuiltWear,
  bands: ArrayLike<number>,
  isBuilt: (index: number) => boolean,
  isUnderWall: (index: number) => boolean,
  stream: readonly MapPoint[],
  size: MapSize,
  gridType: GridType,
  seed: number,
  season: FieldSeason
): (x: number, y: number) => GroundShares | null {
  const wet = new Set(stream.map(({ x, y }) => y * size.width + x));
  const kindOf = (index: number) => (wet.has(index) ? STREAM : isBuilt(index) ? null : bands[index]);
  const finish = (worn: GroundShares, kind: number): GroundShares => {
    if (season !== 'winter') return sharesInSeason(worn, season);
    return mixShares(worn, BARE_GROUND, HIDDEN_BY_SNOW * (snow[kind] ?? 0));
  };
  return kindPaint(
    { grounds: { ...grounds, [STREAM]: STREAM_BED }, mottles },
    kindOf,
    finish,
    size,
    gridType,
    seed,
    isUnderWall
  );
}
