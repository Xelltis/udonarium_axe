import { clamp } from '@axe/core/util/clamp';
import { seededRandom } from '@axe/core/util/seeded-random';
import { SQUARE_STEPS_WITH_CORNERS } from '@axe/domain/tabletop/cell-steps';
import { DungeonCell, type DungeonLayout, type DungeonPoint } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { FIELD_ATMOSPHERES, FIELD_PROP_SHAPES } from '@axe/domain/tabletop/field/field-atmosphere';
import { standingThingBlocks } from '@axe/domain/tabletop/field/field-blocks';
import type { FieldObject } from '@axe/domain/tabletop/field/field-layout';
import { fbm, makeValueNoise } from '@axe/domain/tabletop/field/field-noise';
import { cellsOver } from '@axe/domain/tabletop/field/field-sample-points';
import type { GridType } from '@axe/domain/tabletop/grid-type';
import { type GroundRaster, groundRasterOver, paintedRaster } from '@axe/domain/tabletop/ground/ground-raster';
import { type GroundShares, mixShares } from '@axe/domain/tabletop/ground/ground-shares';
import type { MapBlock } from '@axe/domain/tabletop/map-blocks';

/** What the country about a place wears: turf, with the soil showing in patches so far across, in cells. */
const TURF: GroundShares = [12, 2, 0, 0];
const SOIL: GroundShares = [4, 10, 0, 0];
const PATCH = 3.2;

/** How likely a tree stands on a cell it might, where it grows thickest, and a bush where no tree does. */
const TREE_CHANCE = 1.2;
const BUSH_CHANCE = 0.16;

/**
 * Makes a board wider by so many cells on every side, with the place in the middle of it. An even number of them
 * leaves every cell lying as it did on a board of hexes.
 */
export function widenBoard(layout: DungeonLayout, margin: number): void {
  const { width, height, cells } = layout;
  const wide = width + margin * 2;
  const tall = height + margin * 2;
  const widened = new Uint8Array(wide * tall).fill(DungeonCell.Rock);
  for (let y = 0; y < height; y++) {
    widened.set(cells.subarray(y * width, (y + 1) * width), (y + margin) * wide + margin);
  }
  const moved = <T extends DungeonPoint>(at: T): T => ({ ...at, x: at.x + margin, y: at.y + margin });
  Object.assign(layout, {
    width: wide,
    height: tall,
    cells: widened,
    rooms: layout.rooms.map(moved),
    doors: layout.doors.map(moved),
    stones: layout.stones?.map(moved),
    entrance: moved(layout.entrance),
    exit: moved(layout.exit),
    mouth: layout.mouth && moved(layout.mouth),
  } satisfies Partial<DungeonLayout>);
}

function outsideOf(layout: DungeonLayout): (x: number, y: number) => boolean {
  const { width, height, outside } = layout;
  return (x, y) => x < 0 || y < 0 || x >= width || y >= height || outside?.[y * width + x] === 1;
}

/** The trees and the bushes standing about a place, clear of its walls, the same for the same place. */
export function growthAbout(layout: DungeonLayout, models: boolean): MapBlock[] {
  const isOutside = outsideOf(layout);
  const thick = makeValueNoise(layout.seed + 3643);
  const rng = seededRandom(layout.seed + 4001);
  const grown: FieldObject[] = [];
  for (let y = 0; y < layout.height; y++) {
    for (let x = 0; x < layout.width; x++) {
      const isClear = isOutside(x, y) && SQUARE_STEPS_WITH_CORNERS.every(([dx, dy]) => isOutside(x + dx, y + dy));
      if (!isClear) continue;
      const roll = rng();
      const isTree = roll < TREE_CHANCE * thick.at(x / PATCH, y / PATCH);
      const prop = isTree ? 'tree' : roll > 1 - BUSH_CHANCE ? 'bush' : null;
      if (!prop) continue;
      const spacing = FIELD_PROP_SHAPES[prop].spacing ?? 1;
      if (grown.some((other) => Math.abs(other.x - x) < spacing && Math.abs(other.y - y) < spacing)) continue;
      const span = prop === 'tree' ? 3 : 1;
      grown.push({
        x,
        y,
        prop,
        span,
        lift: Math.round(rng() * 6) / 10,
        spin: Math.round(rng() * 360),
        squash: 0,
        drift: (FIELD_PROP_SHAPES[prop].layers ?? []).map(() => ({ x: 0, y: 0 })),
      });
    }
  }
  return grown.flatMap((object) => standingThingBlocks(object, FIELD_ATMOSPHERES.woodland, layout.seed, models, ''));
}

/** The turf about a place, painted from the middle of its outer walls outwards, the ground lying flat. */
export function turfAbout(layout: DungeonLayout, gridType: GridType): GroundRaster {
  const isOutside = outsideOf(layout);
  const isWall = (x: number, y: number) => layout.cells[y * layout.width + x] === DungeonCell.Rock;
  const patches = makeValueNoise(layout.seed + 7121);
  return paintedRaster(groundRasterOver(layout, gridType), (x, y) => {
    const near = cellsOver(gridType, x, y);
    const past = near.reduce((sum, at) => sum + (isOutside(at.x, at.y) ? 1 : isWall(at.x, at.y) ? 0.5 : 0), 0);
    const share = clamp((past / near.length - 0.25) * 2, 0, 1);
    if (share === 0) return null;
    const bare = clamp((fbm(patches, x / PATCH, y / PATCH, 2) - 0.55) * 6, 0, 1);
    return mixShares(TURF, SOIL, bare).map((worn) => worn * share);
  });
}
