import { clamp } from '@axe/core/util/clamp';
import { seededRandom } from '@axe/core/util/seeded-random';
import { builtPaint } from '@axe/domain/tabletop/field/built-ground';
import { FIELD_PROP_SHAPES, FieldAtmosphere, FieldPropId } from '@axe/domain/tabletop/field/field-atmosphere';
import { dressField, dressingsInSeason, fieldPaint, layTrail } from '@axe/domain/tabletop/field/field-ground';
import type { FieldSeason } from '@axe/domain/tabletop/field/field-models';
import { makeValueNoise, ValueNoise, warpedFbm } from '@axe/domain/tabletop/field/field-noise';
import { cellsOver, layoutPointOf } from '@axe/domain/tabletop/field/field-sample-points';
import { houseWallsOf } from '@axe/domain/tabletop/field/house-floors';
import { layMillStream } from '@axe/domain/tabletop/field/mill-stream';
import { furnishSettlement } from '@axe/domain/tabletop/field/settlement-furnishing';
import { laySettlement, type SettlementLayout } from '@axe/domain/tabletop/field/settlement-layout';
import { digStreamBed, terraceSettlement } from '@axe/domain/tabletop/field/settlement-terrace';
import { FieldBuilding, layTown } from '@axe/domain/tabletop/field/town-layout';
import type { TownStreets } from '@axe/domain/tabletop/field/town-roads';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { GROUND_PAINT_LAYERS, GROUND_SAMPLES_PER_CELL } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { GroundRaster, groundRasterOver, paintedRaster } from '@axe/domain/tabletop/ground/ground-raster';
import { HazardKind } from '@axe/domain/tabletop/hazard-presets';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import type { MapAmbience } from '@axe/domain/tabletop/map-blocks';

export interface FieldLayout {
  width: number;
  height: number;
  /** Which band of ground each cell fell into. */
  ground: Uint8Array;
  /** What stands on each cell, or an empty string where nothing does. */
  props: FieldGroundMark[];
  /** What stands on the ground as whole things rather than as cells: trees, boulders, crags. */
  objects: FieldObject[];
  /** Patches of ground with something in the air over them: a poisoned pool, a vent, a mire. */
  pools: FieldPool[];
  /** The effects laid over patches of the land, which are to be looked at and no more: tall grass, flowers. */
  dressings: readonly MapAmbience[];
  /** What stands on the lots of a town. Open country has none. */
  buildings: FieldBuilding[];
  /** The streets of a town that run straight across the board. Left out elsewhere. */
  streets?: TownStreets;
  /** How high the ground stands over the board and what it is painted with, where it is either. */
  relief?: GroundRaster | null;
  /** The village or fort laid out on it, where it is one. */
  settlement?: SettlementLayout | null;
  /**
   * How high the ground a village or a fort stands on is levelled, in cells over the board, which the
   * surface of its water is laid over: 0 where the ground is not raised. Left out where there is none.
   */
  settlementLevel?: number;
}

/**
 * What a cell is taken up by: something standing on it, a patch poured over it, a building, a
 * clearing kept round a mill or along a trail for nothing to grow in, or nothing.
 */
export type FieldGroundMark = FieldPropId | 'pool' | 'building' | 'clearing' | '';

/** A patch of ground that is not merely ground: what it is, and how thick it lies. */
export interface FieldPool {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: string;
  density: number;
  name: string;
  texture: string;
  /** What it is to walk into, where it is dangerous ground and not only a picture of it. */
  hazard?: HazardKind;
}

/**
 * One whole standing thing: a tree, a boulder, a crag.
 *
 * Placed as a thing rather than as a cell, because what makes it read as what it is - a
 * crown wider than its trunk, a stack of stone leaning off the grid - does not fit in one
 * square, and because two of them side by side have to differ to read as two.
 */
export interface FieldObject {
  x: number;
  y: number;
  prop: FieldPropId;
  /** What this one is made of, where its ground calls for something other than the usual. */
  skin?: { side: string; top: string };
  span: number;
  /** How far above its standing height this one sits. No two woods are level. */
  lift: number;
  /** How far it is turned off the grid, in degrees. */
  spin: number;
  /** How far from square its footprint falls, as a share of its width. */
  squash: number;
  /** How far each layer sits off the middle, in cells. A weathered stack is not a ziggurat. */
  drift: readonly { x: number; y: number }[];
}

/** The ground band a cell fell into, or 0 for a cell off the board. */
export function bandAt(layout: FieldLayout, x: number, y: number): number {
  if (x < 0 || y < 0 || layout.width <= x || layout.height <= y) return 0;
  return layout.ground[y * layout.width + x];
}

/** What takes up a cell, or empty for a cell off the board or with nothing on it. */
export function propAt(layout: FieldLayout, x: number, y: number): FieldGroundMark {
  if (x < 0 || y < 0 || layout.width <= x || layout.height <= y) return '';
  return layout.props[y * layout.width + x];
}

/** The four ways the ground can be tilted so that the low band gathers along one side. */
export const RAMPS: readonly ((x: number, y: number, w: number, h: number) => number)[] = [
  (x, _y, w) => x / (w - 1),
  (x, _y, w) => 1 - x / (w - 1),
  (_x, y, _w, h) => y / (h - 1),
  (_x, y, _w, h) => 1 - y / (h - 1),
];

/** How many cells round a mill are kept clear of whatever grows, so that it and what turns on it are seen. */
const MILL_CLEARING = 2;

/** How far past the edge of a trail nothing grows, in cells. */
const TRAIL_VERGE = 0.6;

/** How many neighbours may already be taken before a cell is left clear, so ground stays open. */
const CROWD_LIMIT = 2;

/**
 * How the height field is read.
 *
 * Three octaves at this relief put the smallest fold at about three cells across; a fourth
 * would be finer than a cell, which is the static that made open ground read as a rash.
 */
const OCTAVES = 3;
/** How far a point is displaced before the height is read there, in lattice units. */
const WARP = 0.6;
/** How near two pools may lie, in cells. */
const POOL_SPACING = 8;

/** What is put down as a whole thing rather than as a cell of ground cover. */
const STANDING_PROPS: readonly FieldPropId[] = [
  'hill',
  'giantTree',
  'tree',
  'boulder',
  'outcrop',
  'cactus',
  'junk',
  'streetTree',
];

/** Below this share of the growth field nothing grows, and above it the stand thickens. */
const GROWTH_FLOOR = 0.3;
const GROWTH_GAIN = 2.4;

/** How thick things grow at a place in a mood, from nothing, by how high the growth field stands there. */
function clumpOf(thickness: number, atmosphere: FieldAtmosphere): number {
  const floor = atmosphere.openness ?? GROWTH_FLOOR;
  return thickness <= floor ? 0 : ((thickness - floor) / (1 - floor)) * GROWTH_GAIN;
}

function bandFor(height: number, cuts: number[]): number {
  for (let i = 0; i < cuts.length; i++) {
    if (height <= cuts[i]) return i;
  }
  return cuts.length - 1;
}

/**
 * Puts the standing things in, as things rather than as a cell each.
 *
 * A tree is a trunk with a crown several times its width above it, and a crag is a stack of
 * stone leaning off the grid; one to a cell can only ever be a post with a lid or a block of
 * tofu. They are placed as whole things instead, no two closer than their own spacing, and
 * each one turned, squashed and lifted by its own amount so that no two are the same thing.
 */
function plant(
  prop: FieldPropId,
  atmosphere: FieldAtmosphere,
  ground: Uint8Array,
  props: FieldGroundMark[],
  objects: FieldObject[],
  width: number,
  height: number,
  growthField: Float64Array,
  thinnest: number,
  growthSpan: number,
  rng: () => number,
  scale: number
): void {
  const plans = atmosphere.props.filter((entry) => entry.prop === prop);
  if (plans.length === 0 || scale <= 0) return;

  const shape = FIELD_PROP_SHAPES[prop];
  const spacing = shape.spacing ?? 2;
  const standing = objects.filter((object) => object.prop === prop);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      if (props[index]) continue;
      // Ground of one kind carries more of a thing than ground of another, so each band
      // names its own thickness.
      const plan = plans.find((entry) => entry.bands.includes(ground[index]));
      if (!plan) continue;
      if (atmosphere.bands[ground[index]].bare) continue;

      const thickness = (growthField[index] - thinnest) / growthSpan;
      const clump = clumpOf(thickness, atmosphere);
      if (rng() >= plan.chance * scale * clump) continue;
      if (standing.some((other) => Math.abs(other.x - x) < spacing && Math.abs(other.y - y) < spacing)) continue;

      // Odd widths only: an even one cannot be centred on the cell it stands in.
      const grown = shape.span > 2 && rng() < 0.3 ? shape.span - 2 : shape.span;
      const reach = (grown - 1) / 2;
      if (x - reach < 0 || y - reach < 0 || width <= x + reach || height <= y + reach) continue;

      const object: FieldObject = {
        x,
        y,
        prop,
        skin: plan.skin,
        span: grown,
        lift: Math.round(rng() * 6) / 10,
        spin: Math.round((rng() * 2 - 1) * (shape.spin ?? 0)),
        squash: (rng() * 2 - 1) * (shape.squash ?? 0),
        drift: (shape.layers ?? []).map(() => ({
          x: (rng() * 2 - 1) * (shape.drift ?? 0),
          y: (rng() * 2 - 1) * (shape.drift ?? 0),
        })),
      };
      objects.push(object);
      standing.push(object);
      if (shape.claimsGround || shape.covers) {
        for (let dy = -reach; dy <= reach; dy++) {
          for (let dx = -reach; dx <= reach; dx++) props[(y + dy) * width + x + dx] = prop;
        }
      } else {
        props[index] = prop;
      }
    }
  }
}

/**
 * Puts down the patches that are worse than ground.
 *
 * A marsh with nothing in it but mud is scenery; one with a pool of something in it that
 * wants you out of it is a place to fight over. The patch takes the ground it covers, so
 * nothing is left standing in the middle of it.
 */
function pourPools(
  atmosphere: FieldAtmosphere,
  ground: Uint8Array,
  props: FieldGroundMark[],
  pools: FieldPool[],
  width: number,
  height: number,
  rng: () => number
): void {
  for (const plan of atmosphere.pools ?? []) {
    for (let y = 1; y < height - plan.size; y++) {
      for (let x = 1; x < width - plan.size; x++) {
        if (rng() >= plan.chance / (width * height)) continue;
        if (!clearFor(ground, props, width, x, y, plan.size, plan.bands)) continue;
        if (pools.some((pool) => Math.abs(pool.x - x) < POOL_SPACING && Math.abs(pool.y - y) < POOL_SPACING)) continue;

        for (let dy = 0; dy < plan.size; dy++) {
          for (let dx = 0; dx < plan.size; dx++) props[(y + dy) * width + x + dx] = 'pool';
        }
        pools.push({
          x,
          y,
          w: plan.size,
          h: plan.size,
          kind: plan.kind,
          density: plan.density,
          name: plan.kind,
          texture: plan.texture,
          hazard: plan.hazard,
        });
      }
    }
  }
}

/** Whether a whole patch of ground is of the right sort and has nothing standing on it. */
function clearFor(
  ground: Uint8Array,
  props: FieldGroundMark[],
  width: number,
  x: number,
  y: number,
  size: number,
  bands: readonly number[]
): boolean {
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      const index = (y + dy) * width + x + dx;
      if (props[index]) return false;
      if (!bands.includes(ground[index])) return false;
    }
  }
  return true;
}

/** The heights at which each band gives way to the next, so that each gets the share it asked for. */
function quantileCuts(heights: Float64Array, shares: readonly number[]): number[] {
  const sorted = Float64Array.from(heights).sort();
  return shares.map((share) => {
    const at = clamp(Math.round(share * sorted.length) - 1, 0, sorted.length - 1);
    return sorted[at];
  });
}

/** Whether the whole footprint stands on ground that will take it, and on nothing else. */
function fits(
  atmosphere: FieldAtmosphere,
  ground: Uint8Array,
  props: FieldGroundMark[],
  width: number,
  height: number,
  x: number,
  y: number,
  span: number
): boolean {
  if (width - span < x || height - span < y) return false;
  for (let dy = 0; dy < span; dy++) {
    for (let dx = 0; dx < span; dx++) {
      const index = (y + dy) * width + x + dx;
      if (props[index]) return false;
      if (atmosphere.bands[ground[index]].bare) return false;
    }
  }
  return true;
}

function crowded(props: FieldGroundMark[], width: number, height: number, x: number, y: number): boolean {
  let taken = 0;
  if (0 < x && props[y * width + x - 1]) taken++;
  if (x < width - 1 && props[y * width + x + 1]) taken++;
  if (0 < y && props[(y - 1) * width + x]) taken++;
  if (y < height - 1 && props[(y + 1) * width + x]) taken++;
  return CROWD_LIMIT <= taken;
}

/**
 * Lays out open ground: what it is made of, and what grows on it.
 *
 * Height decides the ground, a second noise decides where things grow thickest, and a
 * neighbour count keeps a wood from closing into a wall nobody can walk through. A town takes
 * its ground from its streets instead, and nothing grows where a building stands.
 *
 * Open country is raised as high as `reliefCells` from its lowest ground to its highest, along the
 * same height the bands are cut from, with open water left level; nothing is raised where it is 0.
 * Raised so, the ground makes its own hills, and none is built of steps of blocks on it.
 *
 * What the land wears is painted over it along the same height, so that one band runs into the next, with a
 * trail across it where its mood has one. A place people have built wears what each part of it does.
 *
 * A village has a stream run through it and its mills put up after the rest of it is laid, and the
 * stream's bed is dug into the ground it stands on, raised or not.
 */
export function generateField(
  atmosphere: FieldAtmosphere,
  width: number,
  height: number,
  seed: number,
  density: number,
  reliefCells = 0,
  gridType: GridType = GridType.SQUARE,
  season: FieldSeason = ''
): FieldLayout {
  const relief = Math.max(1, atmosphere.relief);
  const ground = new Uint8Array(width * height);
  const props: FieldGroundMark[] = new Array(width * height).fill('');
  const objects: FieldObject[] = [];
  const pools: FieldPool[] = [];

  const land = makeValueNoise(seed);
  const drift = makeValueNoise(seed + 4409);
  const damp = makeValueNoise(seed + 2237);
  const growth = makeValueNoise(seed + 1013);
  const rng = seededRandom(seed + 7919);
  const ramp = RAMPS[Math.floor(rng() * RAMPS.length) % RAMPS.length];

  const buildings: FieldBuilding[] = [];
  let streets: TownStreets | null = null;
  let raster: GroundRaster | null = null;
  let settlement: SettlementLayout | null = null;
  let settlementLevel = 0;
  const heightAt = (x: number, y: number) => raisedAt(atmosphere, x, y, width, height, relief, land, drift, damp, ramp);
  if (atmosphere.settlement) {
    settlement = laySettlement(atmosphere.settlement, width, height, seed, density);
    if (settlement.kind === 'village') settlement = layMillStream(settlement, width, height, seed, gridType);
    settlement = furnishSettlement(settlement, width, height, seed, !isHexGrid(gridType));
    ground.set(settlement.zones);
    for (let index = 0; index < settlement.taken.length; index++) {
      if (settlement.taken[index]) props[index] = 'building';
    }
    for (const mill of settlement.mills ?? []) {
      const { rect } = mill;
      for (let y = rect.y - MILL_CLEARING; y < rect.y + rect.h + MILL_CLEARING; y++) {
        for (let x = rect.x - MILL_CLEARING; x < rect.x + rect.w + MILL_CLEARING; x++) {
          if (x < 0 || y < 0 || x >= width || y >= height || props[y * width + x] !== '') continue;
          props[y * width + x] = 'clearing';
        }
      }
    }
    if (reliefCells > 0) {
      const raised = raiseGround(atmosphere, new Uint8Array(width * height), width, height, heightAt);
      const country = reliefOf(atmosphere, { width, height }, gridType, reliefCells, raised, heightAt);
      const terrace = terraceSettlement(country, settlement, { width, height }, gridType);
      raster = terrace.ground;
      settlementLevel = terrace.level;
    }
    if (settlement.stream) {
      const under = raster ?? groundRasterOver({ width, height }, gridType);
      raster = digStreamBed(under, settlement, { width, height }, gridType, settlementLevel);
    }
  } else if (atmosphere.town) {
    const town = layTown(atmosphere.town, width, height, seed, density);
    ground.set(town.ground);
    buildings.push(...town.buildings);
    streets = town.streets;
    for (const building of buildings) {
      for (let dy = 0; dy < building.h; dy++) {
        for (let dx = 0; dx < building.w; dx++) props[(building.y + dy) * width + building.x + dx] = 'building';
      }
    }
  } else {
    const raised = raiseGround(atmosphere, ground, width, height, heightAt);
    if (reliefCells > 0) raster = reliefOf(atmosphere, { width, height }, gridType, reliefCells, raised, heightAt);
    const { wear } = atmosphere;
    if (wear) {
      const isDry = (x: number, y: number) => !atmosphere.bands[ground[y * width + x]].bare;
      const trail = wear.trail ? layTrail({ width, height }, wear.trail.wide, seed, isDry) : null;
      if (trail && wear.trail) {
        const kept = wear.trail.wide / 2 + TRAIL_VERGE;
        for (let index = 0; index < props.length; index++) {
          if (trail(index % width, Math.floor(index / width)) < kept) props[index] = 'clearing';
        }
      }
      const heights = { heightAt, cuts: raised.cuts, span: spanOf(raised.raised) };
      raster = paintedRaster(
        raster ?? groundRasterOver({ width, height }, gridType),
        fieldPaint(wear, heights, trail, gridType, seed, season)
      );
    }
  }

  if (atmosphere.built) {
    const walled = settlement ? houseWallsOf(settlement, width) : null;
    raster = paintedRaster(
      raster ?? groundRasterOver({ width, height }, gridType),
      builtPaint(
        atmosphere.built,
        ground,
        (index) => atmosphere.town !== undefined && props[index] === 'building',
        (index) => walled?.[index] === 1,
        (settlement?.stream?.cells ?? []).filter(({ bridge }) => !bridge),
        { width, height },
        gridType,
        seed,
        season
      )
    );
  }

  // Levelled over the board, the same way the height is, so that the bare places are as bare
  // and the thick places as thick whatever this particular board's noise happened to span.
  const growthField = new Float64Array(width * height);
  let thinnest = Infinity;
  let thickest = -Infinity;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = warpedFbm(growth, drift, x / (relief * 0.7), y / (relief * 0.7), 2, WARP);
      growthField[y * width + x] = value;
      thinnest = Math.min(thinnest, value);
      thickest = Math.max(thickest, value);
    }
  }
  const growthSpan = thickest - thinnest || 1;

  const scale = density / 50;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const band = ground[y * width + x];
      if (atmosphere.bands[band].bare) continue;
      if (crowded(props, width, height, x, y)) continue;

      // A wood is thick in places and thin in others, never evenly sprinkled, and the patches
      // it comes in are the size of the ground's own folds. Squaring it empties the thin parts
      // rather than dusting them, which is what makes a stand of trees read as a stand.
      const thickness = (growthField[y * width + x] - thinnest) / growthSpan;
      // Below the line nothing grows at all, which is what leaves clearings between the stands.
      const clump = clumpOf(thickness, atmosphere);
      for (const plan of atmosphere.props) {
        if (STANDING_PROPS.includes(plan.prop)) continue;
        if (!plan.bands.includes(band)) continue;
        const shape = FIELD_PROP_SHAPES[plan.prop];
        if (!fits(atmosphere, ground, props, width, height, x, y, shape.span)) continue;
        if (rng() < plan.chance * scale * clump) {
          for (let dy = 0; dy < shape.span; dy++) {
            for (let dx = 0; dx < shape.span; dx++) props[(y + dy) * width + x + dx] = plan.prop;
          }
          break;
        }
      }
    }
  }

  for (const prop of STANDING_PROPS) {
    if (raster && reliefCells > 0 && FIELD_PROP_SHAPES[prop].claimsGround) continue;
    plant(prop, atmosphere, ground, props, objects, width, height, growthField, thinnest, growthSpan, rng, scale);
  }
  pourPools(atmosphere, ground, props, pools, width, height, rng);
  const dressings = dressField(
    dressingsInSeason(atmosphere.dressings ?? [], season),
    { width, height },
    (index) => ground[index],
    (index) => !['pool', 'building', 'clearing'].includes(props[index]),
    scale,
    gridType,
    seed
  );

  return {
    width,
    height,
    ground,
    props,
    objects,
    pools,
    dressings,
    buildings,
    ...(streets ? { streets } : {}),
    relief: raster,
    settlement,
    ...(settlement ? { settlementLevel } : {}),
  };
}

/** A layout with nothing painted over the ground of the bands given, for the pictures they are laid with to be seen. */
export function withoutPaintOn(layout: FieldLayout, bands: readonly number[], gridType: GridType): FieldLayout {
  const { relief, ground, width, height } = layout;
  if (!relief?.paint) return layout;
  const layers = GROUND_PAINT_LAYERS.length;
  const paint = relief.paint.slice();
  for (let sample = 0; sample < relief.columns * relief.rows; sample++) {
    const x = (sample % relief.columns) / GROUND_SAMPLES_PER_CELL;
    const y = Math.floor(sample / relief.columns) / GROUND_SAMPLES_PER_CELL;
    const isBare = cellsOver(gridType, x, y).some(
      (cell) =>
        cell.x >= 0 &&
        cell.y >= 0 &&
        cell.x < width &&
        cell.y < height &&
        bands.includes(ground[cell.y * width + cell.x])
    );
    if (isBare) paint.fill(0, sample * layers, (sample + 1) * layers);
  }
  return { ...layout, relief: { ...relief, paint } };
}

/**
 * Reads the ground of open country off a height, one band to each share of it.
 *
 * Moisture is mixed in before the bands are cut rather than shifting a cell across one
 * afterwards: a hollow that holds water is lower ground as far as what grows there is
 * concerned, and folding it in here is what keeps each band to the share it asked for. Where
 * each band starts is read off the board rather than set against the raw height, so a preset
 * gets as much water or wood as it asked for whatever this board's noise happened to do.
 */
export function raiseGround(
  atmosphere: FieldAtmosphere,
  ground: Uint8Array,
  width: number,
  height: number,
  heightAt: (x: number, y: number) => number
): { raised: Float64Array; cuts: number[] } {
  const raised = new Float64Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) raised[y * width + x] = heightAt(x, y);
  }
  const cuts = quantileCuts(
    raised,
    atmosphere.bands.map((band) => band.upTo)
  );
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      ground[index] = bandFor(raised[index], cuts);
    }
  }
  return { raised, cuts };
}

function spanOf(values: Float64Array): number {
  return (
    values.reduce((most, value) => Math.max(most, value), -Infinity) -
    values.reduce((least, value) => Math.min(least, value), Infinity)
  );
}

/** How high open country stands at a point, in cells across and down, before it is cut into bands. */
export function raisedAt(
  atmosphere: FieldAtmosphere,
  x: number,
  y: number,
  width: number,
  height: number,
  relief: number,
  land: ValueNoise,
  drift: ValueNoise,
  damp: ValueNoise,
  ramp: (x: number, y: number, w: number, h: number) => number
): number {
  const gradient = atmosphere.gradient ?? 0;
  const noise = warpedFbm(land, drift, x / relief, y / relief, OCTAVES, WARP);
  const tilt = gradient > 0 ? ramp(x, y, width, height) : 0;
  const wetness = warpedFbm(damp, drift, x / (relief * 1.6), y / (relief * 1.6), 2, WARP);
  const height01 = noise * (1 - gradient) + tilt * gradient;
  return height01 + (wetness - 0.5) * atmosphere.damp;
}

/** How far over the surface of the water beside it the land of a field with water starts, in cells. */
export const SHORE_RISE_CELLS = 0.1;

/**
 * The ground of open country raised along the height its bands were cut from, at every sample of the
 * ground over the board: as high as `reliefCells` where the board stands highest, and at the board
 * where it stands lowest, or along the shore of the open water its lowest bands are. Under that water
 * the ground is dug down from the shore, as deep as the deepest of its bands asks where the board lies
 * lowest and never deeper than the ground is raised, so the water's surface lies at the board and the
 * shore runs wherever the ground comes up through it; water that asks for no depth is left level. The
 * land beside dug water starts a little over the surface, so the shore is a line, not sand awash.
 */
function reliefOf(
  atmosphere: FieldAtmosphere,
  size: { width: number; height: number },
  gridType: GridType,
  reliefCells: number,
  { raised, cuts }: { raised: Float64Array; cuts: number[] },
  heightAt: (x: number, y: number) => number
): GroundRaster {
  let lowest = Infinity;
  let top = -Infinity;
  for (const value of raised) {
    lowest = Math.min(lowest, value);
    top = Math.max(top, value);
  }
  let shore = lowest;
  for (let band = 0; band < atmosphere.bands.length - 1 && atmosphere.bands[band].bare; band++) {
    shore = cuts[band];
  }
  const span = top - shore || 1;
  const dug = Math.min(reliefCells, Math.max(0, ...atmosphere.bands.map((band) => band.water?.depth ?? 0)));
  const fall = shore - lowest || 1;
  const rise = dug > 0 ? Math.min(SHORE_RISE_CELLS, reliefCells) : 0;
  return groundRasterOver(size, gridType, (x, y) => {
    const at = layoutPointOf(gridType, x, y);
    const raisedTo = heightAt(at.x, at.y);
    return dug > 0 && raisedTo <= shore
      ? 0 - dug * Math.min(1, (shore - raisedTo) / fall)
      : rise + (reliefCells - rise) * clamp((raisedTo - shore) / span, 0, 1);
  });
}
