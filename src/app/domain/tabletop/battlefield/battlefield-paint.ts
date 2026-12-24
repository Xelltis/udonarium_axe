import { clamp } from '@axe/core/util/clamp';
import {
  BATTLEFIELD_GROUND_IDS,
  type BattlefieldGroundId,
  type BattlefieldTownStyleId,
} from '@axe/domain/tabletop/battlefield/battlefield-ground';
import { battlefieldLookOf, type BattlefieldWear } from '@axe/domain/tabletop/battlefield/battlefield-look';
import type { BattlefieldPlan } from '@axe/domain/tabletop/battlefield/battlefield-plan';
import { fbm, levelOfShare, makeValueNoise } from '@axe/domain/tabletop/field/field-noise';
import { cellsOver } from '@axe/domain/tabletop/field/field-sample-points';
import { type GroundRaster, groundRasterOver, paintedRaster } from '@axe/domain/tabletop/ground/ground-raster';
import {
  BARE_GROUND,
  type GroundShares,
  meanShares,
  mixShares,
  sharesInSeason,
} from '@axe/domain/tabletop/ground/ground-shares';

/** The kinds of ground that are rock, on which turf holds here and there and the rock is bare elsewhere. */
const ROCKY: ReadonlySet<BattlefieldGroundId> = new Set(['mountain', 'peak']);
/** What the ground beside a river or a lake is told by. */
const FRESH: ReadonlySet<BattlefieldGroundId> = new Set(['river', 'lake']);
/** The dry ground that is another beside fresh water than away from it. */
const BANKED: ReadonlySet<BattlefieldGroundId> = new Set(['plain', 'forest', 'sand', 'hill']);

/** How far across a patch of turf or of bare rock on a slope is, in cells to the fold of its noise. */
const PATCH = 1.9;
/** How far the edge of a patch takes to fade out, over a share of its noise. */
const PATCH_EDGE = 0.09;
/** How much of a road is still seen in winter, being trodden, against the ground beside it. */
const WINTER_ROAD = 0.6;

/** Whether a kind of ground is painted, its edges run into what lies beside it: whatever nobody has paved. */
export function isPaintedGround(
  ground: BattlefieldGroundId,
  wear: BattlefieldWear,
  style: BattlefieldTownStyleId
): boolean {
  return wear.grounds[ground] !== undefined && (ground !== 'road' || style === 'tiled');
}

/**
 * The ground of a battlefield as the table keeps it, or null where it lies flat and none of it is wild:
 * every cell at its own level over its middle. Between two raised cells it runs evenly from the one to the
 * other. The slopes down to the plain are within the raised one, as those down to the bed of water are
 * within the water, so that the plain and all that stands on it is level to its edges. What nobody has
 * built on wears the turf, soil, rock and sand of its land, each kind of it running into the next, and out
 * to nothing at the foot of what is built, and where a side comes up if that is to be seen on the ground.
 */
export function battlefieldRelief(plan: BattlefieldPlan, showsZones = false): GroundRaster | null {
  const { width, height, land, levels, request } = plan;
  const { gridType, townStyle, season, seed } = request;
  const { wear } = battlefieldLookOf(request.makeup.climate, season);
  const kinds = Array.from(plan.ground, (number) => BATTLEFIELD_GROUND_IDS[number]);
  const isPainted = new Map(BATTLEFIELD_GROUND_IDS.map((id) => [id, isPaintedGround(id, wear, townStyle)]));
  if (levels.every((level) => level === 0) && !kinds.some((kind) => isPainted.get(kind))) return null;
  const isOff = (x: number, y: number) => x < 0 || y < 0 || x >= width || y >= height;
  const raster = groundRasterOver({ width, height }, gridType, (x, y) => {
    const near = cellsOver(gridType, x, y).map((cell) =>
      isOff(cell.x, cell.y) ? land : levels[cell.y * width + cell.x]
    );
    const low = Math.min(...near);
    if (low > land) return near.reduce((sum, level) => sum + level, 0) / near.length;
    return Math.max(...near.map((level) => Math.min(level, land)));
  });
  const slopes = makeValueNoise(seed + 4099);
  const mottles = wear.mottles.map((mottle, at) => ({
    ...mottle,
    noise: makeValueNoise(seed + 8209 + at * 97),
    from: levelOfShare(mottle.share),
  }));
  const banks = banksOf(kinds, width, height, wear.bank.reach);

  const isZone = new Set(
    (showsZones ? plan.zones : []).flatMap(({ rect: { x, y, w, h } }) =>
      Array.from({ length: w * h }, (_, at) => (y + Math.floor(at / w)) * width + x + (at % w))
    )
  );

  const wornBy = (index: number, thick: readonly number[], held: number, bare: number): GroundShares => {
    const kind = kinds[index];
    if (!isPainted.get(kind) || isZone.has(index)) return BARE_GROUND;
    let worn = wear.grounds[kind] ?? BARE_GROUND;
    mottles.forEach(({ on, wears }, at) => {
      if (on.includes(kind)) worn = mixShares(worn, wears, thick[at]);
    });
    if (banks[index] > 0) worn = mixShares(worn, wear.bank.wears, banks[index]);
    if (ROCKY.has(kind)) worn = mixShares(mixShares(worn, wear.held, held), wear.bare, (1 - held) * bare);
    return kind === 'road' && season === 'winter'
      ? mixShares(BARE_GROUND, worn, WINTER_ROAD)
      : sharesInSeason(worn, season);
  };

  return paintedRaster(raster, (x, y) => {
    const near = cellsOver(gridType, x, y).filter((cell) => !isOff(cell.x, cell.y));
    if (near.length === 0) return null;
    const held = clamp((slopes.at(x / PATCH, y / PATCH) - 0.56) * 6, 0, 0.9);
    const bare = clamp((slopes.at(x / PATCH + 19, y / PATCH + 7) - 0.5) * 5, 0, 0.9);
    const thick = mottles.map(({ noise, across, from }) =>
      clamp((fbm(noise, x / across, y / across, 2) - from) / PATCH_EDGE, 0, 1)
    );
    return meanShares(near.map((cell) => wornBy(cell.y * width + cell.x, thick, held, bare)));
  });
}

/**
 * How much of a bank each cell is: nearly all of one beside a river or a lake, less of one with every cell
 * away from it as far as a bank reaches, and nothing past that or where there is no bank to be.
 */
function banksOf(kinds: readonly BattlefieldGroundId[], width: number, height: number, reach: number): Float64Array {
  const away = new Int16Array(kinds.length).fill(-1);
  const found: number[] = [];
  kinds.forEach((kind, index) => {
    if (!FRESH.has(kind)) return;
    away[index] = 0;
    found.push(index);
  });
  for (let at = 0; at < found.length; at++) {
    const index = found[at];
    if (away[index] >= reach) continue;
    const x = index % width;
    const y = Math.floor(index / width);
    for (const [nextX, nextY] of [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ]) {
      const next = nextY * width + nextX;
      if (nextX < 0 || nextY < 0 || nextX >= width || nextY >= height || away[next] >= 0) continue;
      away[next] = kinds[next] === 'shallows' ? 0 : away[index] + 1;
      found.push(next);
    }
  }
  return Float64Array.from(kinds, (kind, index) =>
    away[index] > 0 && BANKED.has(kind) ? (0.9 * (reach + 1 - away[index])) / reach : 0
  );
}
