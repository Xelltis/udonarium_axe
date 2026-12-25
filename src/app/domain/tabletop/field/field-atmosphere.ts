import { clamp } from '@axe/core/util/clamp';
import { TextureId, WallTextureId } from '@axe/domain/media/texture-catalog';
import type { BuiltWear } from '@axe/domain/tabletop/field/built-ground';
import type { FieldDressing, FieldWear } from '@axe/domain/tabletop/field/field-ground';
import type { FieldSeason } from '@axe/domain/tabletop/field/field-models';
import { type SettlementKind } from '@axe/domain/tabletop/field/settlement-layout';
import type { BuildingFormId, RoofThingId } from '@axe/domain/tabletop/field/town-buildings';
import type { GroundShares } from '@axe/domain/tabletop/ground/ground-shares';
import { HazardKind } from '@axe/domain/tabletop/hazard-presets';
import { MapLightKind, MapMood } from '@axe/domain/tabletop/map-blocks';

export const FIELD_ATMOSPHERE_IDS = [
  'woodland',
  'meadow',
  'coast',
  'marsh',
  'snowfield',
  'wasteland',
  'city',
  'sfCity',
  'slum',
  'dump',
  'village',
  'barbarianFort',
  'stoneFort',
  'castleTown',
] as const;

export type FieldAtmosphereId = (typeof FIELD_ATMOSPHERE_IDS)[number];

export const FIELD_PROP_IDS = [
  'tree',
  'bush',
  'boulder',
  'outcrop',
  'hill',
  'cactus',
  'junk',
  'streetTree',
  'giantTree',
] as const;

export type FieldPropId = (typeof FIELD_PROP_IDS)[number];

export interface FieldPropShape {
  /** A prop wears whatever picture suits it, a wall texture or a ground one. */
  side: WallTextureId | TextureId;
  top: WallTextureId | TextureId;
  height: number;
  /** How wide a patch of it grows, in cells. An outcrop is a hillside, not a stone. */
  span: number;
  blocksSight: boolean;
  /** How far off the ground it starts. A canopy hangs; everything else sits on the earth. */
  altitude?: number;
  /** The post that holds it up, where it is held up by one rather than standing on the ground. */
  trunk?: { side: WallTextureId; top: TextureId; width: number; height: number };
  /**
   * What it is built of, in layers from the bottom up.
   *
   * One slab is a table on a leg, or a block of tofu. A crown narrows as it rises and a
   * boulder narrows as it rises, and it is that taper - and the daylight the taper leaves
   * at the corners - that reads as a growing or a weathered thing rather than as furniture.
   */
  layers?: readonly { spread: number; height: number }[];
  /**
   * How far it may be turned off the grid, in degrees, and how far from square its footprint
   * may fall. Nothing in open country is square to the board or square in itself.
   */
  spin?: number;
  squash?: number;
  /**
   * How far a layer may sit off the middle of the one under it, in cells.
   *
   * Layers stacked concentrically make a ziggurat, which is a built thing. What weather
   * leaves behind is off-centre, and that is most of the difference.
   */
  drift?: number;
  /** How near two of them may stand, in cells, when they are placed as whole things. */
  spacing?: number;
  /** Whether it takes the ground it covers, so that nothing else is put down on top of it. */
  claimsGround?: boolean;
  /**
   * Whether nothing else stands on the ground under it, as nothing grows in the shade of a giant
   * tree. Unlike ground it claims, it is still stood where the ground is raised in hills.
   */
  covers?: boolean;
  /** Stubs set out on its flanks, which is what tells a cactus from a post. */
  arms?: readonly { at: number; reach: number; size: number; height: number }[];
}

/**
 * A tree is not a box.
 *
 * Built as one it is a plank with a leaf lid, which reads as a vegetable pushed out of the
 * ground rather than as a tree. It takes two pieces: a post of a third of a cell standing on
 * the earth, and a canopy hanging over it that is wider than the post and clear of the ground,
 * so that what walks under a wood walks under it.
 */
export const FIELD_PROP_SHAPES: Record<FieldPropId, FieldPropShape> = {
  tree: {
    side: 'forest',
    top: 'forest',
    height: 0.9,
    span: 5,
    blocksSight: true,
    altitude: 1.5,
    trunk: { side: 'wall_timber', top: 'black_soil', width: 0.38, height: 1.9 },
    layers: [
      { spread: 4.8, height: 0.55 },
      { spread: 3.2, height: 0.5 },
      { spread: 1.6, height: 0.45 },
    ],
    drift: 0.35,
    spacing: 3,
  },
  bush: { side: 'steppe', top: 'steppe', height: 0.45, span: 1, blocksSight: false },
  /**
   * A stone worn round, not a little pyramid.
   *
   * Layers that only ever narrow are a staircase, and a staircase is the one thing a grid
   * makes on its own. A boulder is undercut: its widest course sits above its foot, so the
   * base is in shadow and the mass leans out over it.
   *
   * The courses are near enough the same width as each other, though. Seen from the side a
   * stone is about as wide most of the way up as it is at the bottom, and narrows only at the
   * crown; courses that step in and out by a third of their width read as stacked plates.
   */
  boulder: {
    side: 'rock',
    top: 'rock',
    height: 0.9,
    span: 1,
    blocksSight: false,
    layers: [
      { spread: 0.82, height: 0.3 },
      { spread: 0.92, height: 0.34 },
      { spread: 0.56, height: 0.2 },
    ],
    spin: 45,
    squash: 0.32,
    drift: 0.08,
    spacing: 2,
  },
  outcrop: {
    side: 'rock_moss',
    top: 'rock_moss',
    height: 2.4,
    span: 3,
    blocksSight: true,
    layers: [
      { spread: 2.4, height: 0.8 },
      { spread: 2.7, height: 0.9 },
      { spread: 1.6, height: 0.7 },
    ],
    spin: 45,
    squash: 0.28,
    drift: 0.14,
    spacing: 4,
  },
  /**
   * A column with its arms up.
   *
   * What tells a cactus from a post is the pair of stubs on its flanks, so it is a narrow
   * trunk with two of them set at different heights on opposite sides.
   */
  cactus: {
    side: 'cactus_skin',
    top: 'cactus_skin',
    height: 1.4,
    span: 1,
    blocksSight: false,
    layers: [
      { spread: 0.34, height: 0.6 },
      { spread: 0.3, height: 0.6 },
      { spread: 0.22, height: 0.2 },
    ],
    arms: [
      { at: 0.55, reach: 0.28, size: 0.2, height: 0.42 },
      { at: 0.85, reach: -0.26, size: 0.18, height: 0.34 },
    ],
    spin: 45,
    spacing: 3,
  },
  /**
   * A heap of scrap: sheets of tin and whatever else was not worth carrying off.
   *
   * Built the way a boulder is, undercut and off square, since a heap left lying is as shapeless
   * as a stone is and a box of rust would read as a crate.
   */
  junk: {
    side: 'wall_corrugated',
    top: 'slum_ground',
    height: 0.7,
    span: 1,
    blocksSight: false,
    layers: [
      { spread: 0.86, height: 0.28 },
      { spread: 0.7, height: 0.24 },
      { spread: 0.42, height: 0.18 },
    ],
    spin: 45,
    squash: 0.3,
    drift: 0.12,
    spacing: 2,
  },
  /**
   * A tree grown huge with age, standing alone with nothing under it.
   *
   * Its crown is as wide as a stand of ordinary trees, and it is found once or twice on a
   * board, far from another of its kind.
   */
  giantTree: {
    side: 'forest',
    top: 'forest',
    height: 1.2,
    span: 7,
    blocksSight: true,
    altitude: 2.0,
    trunk: { side: 'wall_timber', top: 'black_soil', width: 1.0, height: 2.6 },
    layers: [
      { spread: 6.6, height: 0.8 },
      { spread: 5.0, height: 0.7 },
      { spread: 3.0, height: 0.6 },
    ],
    drift: 0.4,
    spacing: 14,
    covers: true,
  },
  /**
   * A tree planted in the pavement.
   *
   * A wood's tree is a crown five cells across; one that grows beside a row of houses has a
   * narrow crown on a thin trunk, hung clear of the heads of whoever walks under it and kept
   * off the walls behind it.
   */
  streetTree: {
    side: 'forest',
    top: 'forest',
    height: 0.9,
    span: 3,
    blocksSight: false,
    altitude: 1.3,
    trunk: { side: 'wall_timber', top: 'black_soil', width: 0.18, height: 1.5 },
    layers: [
      { spread: 1.15, height: 0.4 },
      { spread: 0.85, height: 0.35 },
      { spread: 0.45, height: 0.25 },
    ],
    drift: 0.08,
    spacing: 4,
  },
  /**
   * A rise in the ground rather than a thing standing on it.
   *
   * The ground itself is a picture painted flat, so the only way a meadow gets a fold in it
   * is to build one: broad, low steps with the grass of the field on top of them.
   */
  hill: {
    side: 'black_soil',
    top: 'steppe',
    height: 1.2,
    span: 7,
    blocksSight: false,
    layers: [
      { spread: 6.6, height: 0.28 },
      { spread: 4.8, height: 0.26 },
      { spread: 3, height: 0.24 },
    ],
    spin: 10,
    squash: 0.22,
    drift: 0.5,
    spacing: 9,
    claimsGround: true,
  },
};

/**
 * A band of ground, taken by height.
 *
 * The lowest band is water on a coast and hollows on a moor, and it is the one thing the
 * ground of a field cannot be painted without: every cell lands in some band.
 */
export interface GroundBand {
  /** How much of the board this band covers by the time it ends, counting from the lowest. */
  upTo: number;
  /** What the band is, which names it and shows it on a plan of the field, and is laid on its floor. */
  texture: TextureId;
  /**
   * The picture laid on its floor instead, where that is not what the band is: under water too
   * murky to show its bottom, what shows of the floor is where the ground comes up through the
   * water at its shore, which is the ground of the land beside it.
   */
  floor?: TextureId;
  /** Whether a piece can be put down here at all. Nothing grows out of open water. */
  bare?: boolean;
  /** The water lying over the band, its surface at the board, on one of the lowest bands. */
  water?: FieldWater;
}

/**
 * A body of water lying over a band of ground, its surface at the board. On a field whose ground is
 * raised, the ground under it is dug down from the shore, deepest where the board lies lowest.
 */
export interface FieldWater {
  /** How far the ground is dug under the water where the board lies lowest, in cells. */
  depth: number;
  /** Empty for the colour of water itself. */
  color: string;
  turbidity: number;
  dirt: number;
  leaves: number;
  /** How much of it is frozen over, from 0 for open water to 1 for ice. */
  ice: number;
}

export interface FieldPropPlan {
  prop: FieldPropId;
  /** What this ground makes it of, where that is not what it is usually made of. */
  skin?: { side: WallTextureId | TextureId; top: TextureId };
  /** How much of the ground it takes where it grows thickest, from nothing to all of it. */
  chance: number;
  /** Which bands it grows in, by index. */
  bands: readonly number[];
}

/** A patch of ground with something in the air over it, and how often one turns up. */
export interface FieldPoolPlan {
  kind: string;
  texture: TextureId;
  /** What wading it comes to. Left out, it is a picture on the ground and nothing more. */
  hazard?: HazardKind;
  density: number;
  /** How wide across it spreads, in cells. */
  size: number;
  /** About how many of them a board gets. */
  chance: number;
  bands: readonly number[];
}

/**
 * How a built-up place is laid out: its streets, the blocks between them, and what stands on each lot.
 *
 * Nothing about a town comes out of the lie of the land. Its streets are cut across the board and
 * its buildings are put down in the lots between them, so it has a plan of its own rather than
 * bands of ground read off a height.
 */
export interface TownPlan {
  /** How wide a street is cut, in cells, at its narrowest and at its widest. */
  street: { least: number; most: number };
  /** How big a block between streets is, in cells, at its smallest and at its largest. */
  block: { least: number; most: number };
  /** How wide the pavement round a block is, in cells. */
  kerb: number;
  /** How small a lot may be cut and how big it may be left, in cells. */
  lot: { least: number; most: number };
  /** How tall a building stands, in cells, at its lowest and at its highest. */
  storeys: { least: number; most: number };
  /** Whether the tallest stand in the middle of the board, the way they do downtown. */
  downtown: boolean;
  /** How many lots in a hundred stand empty at a middling density. */
  vacancy: number;
  /**
   * What the buildings are made of; each building wears one of these, of those built as low as `least` and as
   * high as `most`, in cells, where they say.
   */
  skins: readonly { side: WallTextureId; top: WallTextureId | TextureId; least?: number; most?: number }[];
  /** What the buildings are massed as, each as often as its weight against the others. Left out, plain blocks. */
  forms?: Partial<Record<BuildingFormId, number>>;
  /** How tall a building has to be before it is built in wings or with a room over its roof. Left out, three and a half cells. */
  shapedAbove?: number;
  /** How tall a building has to be before it is set back from the edge of its lot, on a podium or in steps. */
  setbackAbove?: number;
  /**
   * What stands on the roofs: how many buildings in a hundred carry anything, how many things at the most, and
   * each kind as often as its weight against the others. Left out, the roofs are bare.
   */
  roof?: { share: number; most: number; things: Partial<Record<RoofThingId, number>> };
  /**
   * How deep a row house runs back from the pavement, in cells, where a block is lined with
   * them rather than filled; the middle of the block is left for yards.
   */
  frontage?: number;
  /** Whether each row of blocks is cut on its own, so that the lanes crossing it do not line up. */
  crooked?: boolean;
  /** How far a building may stand off square, in degrees. Left out, square to its street. */
  spin?: number;
  /** How much of its lot a building leaves bare round its walls, in cells on each side. */
  inset?: number;
  /** How much of the street stands under water, from none of it to all of it. */
  puddles?: number;
  /** The colour the streets are marked in, their crossings among it. Left out, nothing is painted on them. */
  markings?: string;
  /** Which band of ground each part of the town is painted with. */
  zones: { street: number; kerb: number; lot: number; puddle?: number };
}

/** What a place is lit by at night, and where those lights may stand. */
export interface FieldFirePlan {
  kinds: readonly MapLightKind[];
  bands: readonly number[];
  /** The colours they burn, taken in turn. Left out, each burns the colour of its kind. */
  colors?: readonly string[];
}

export interface FieldAtmosphere extends MapMood {
  id: FieldAtmosphereId;
  defaultGround: TextureId;
  defaultProp: WallTextureId;
  bands: readonly GroundBand[];
  props: readonly FieldPropPlan[];
  /** How large the hills are, in cells to the hill. */
  relief: number;
  /**
   * How much a hollow holding water counts as lower ground, from nothing to as much as the
   * height itself. It is what breaks the bands out of rings round the high ground.
   */
  damp: number;
  /** Patches of ground that are worse than ground: a poisoned pool, a vent. */
  pools?: readonly FieldPoolPlan[];
  /**
   * How much of a slope runs across the board, from nothing to all of it.
   *
   * Height taken from noise alone puts its water in ponds in the middle. A coast needs the
   * sea along one side, which is a ramp with the noise laid over it.
   */
  gradient?: number;
  /** How the place is built up, where it is a town rather than open country. */
  town?: TownPlan;
  /**
   * The settlement laid out on it, where it is a village or a fort rather than open country: its
   * bands are then the ground of each part of it, in the order of `SETTLEMENT_ZONES`.
   */
  settlement?: SettlementKind;
  /** What it is lit by and where. Left out, fires anywhere on open ground. */
  fires?: FieldFirePlan;
  /** What its land is painted with over the pictures of its bands. Left out, the pictures are all it wears. */
  wear?: FieldWear;
  /** What the ground of a place people have built is painted with, told by its bands. Left out, its pictures are all it wears. */
  built?: BuiltWear;
  /** The effects laid over patches of it: tall grass, flowers, toadstools. */
  dressings?: readonly FieldDressing[];
  /** How much of the ground nothing grows on at all, where it is thinnest. Left out, as open country has it. */
  openness?: number;
  /** What fills its air in a season, where that is not what does the rest of the year. */
  seasonWeathers?: Readonly<Partial<Record<FieldSeason, Pick<MapMood, 'weatherKind' | 'weatherDensity'>>>>;
  /** How thick the snow lies on it whatever the season, from none to 1, which hides what is under it. Left out, none. */
  snow?: number;
}

export const MIN_FIELD_SIZE = 20;
export const MAX_FIELD_SIZE = 60;
export const MIN_FIELD_DENSITY = 0;
export const MAX_FIELD_DENSITY = 100;
/** How high the ground of a field may be raised from its lowest to its highest, in cells. */
export const MAX_FIELD_RELIEF = 6;
/** How high it is raised unless asked otherwise: hills a piece walks up, rather than steps of blocks. */
export const DEFAULT_FIELD_RELIEF = 2;

/**
 * A requested board width held between 20 and 60 cells and rounded; the smallest for anything that
 * is not a number.
 */
export function clampFieldSize(size: number): number {
  if (!Number.isFinite(size)) return MIN_FIELD_SIZE;
  return clamp(Math.round(size), MIN_FIELD_SIZE, MAX_FIELD_SIZE);
}

/**
 * A requested prop density held between 0 and 100 and rounded; 50 for anything that is not a
 * number.
 */
export function clampFieldDensity(density: number): number {
  if (!Number.isFinite(density)) return 50;
  return clamp(Math.round(density), MIN_FIELD_DENSITY, MAX_FIELD_DENSITY);
}

/**
 * A requested height for the ground of a field held between none and six cells, in half cells; none
 * for anything that is not a number.
 */
export function clampFieldRelief(relief: number): number {
  if (!Number.isFinite(relief)) return 0;
  return clamp(Math.round(relief * 2) / 2, 0, MAX_FIELD_RELIEF);
}

/** What the grass round a village or a fort wears, and the patches in it: dry, bare and lush. */
const PASTURE: GroundShares = [13, 1, 0, 0];
const PASTURE_MOTTLES: BuiltWear['mottles'] = [
  { on: [0], wears: [8, 0, 0, 6], share: 0.22, across: 6 },
  { on: [0], wears: [4, 10, 1, 0], share: 0.08, across: 2.8 },
  { on: [0], wears: [10, 4, 0, 0], share: 0.2, across: 4.5 },
];
/** What falls over a village, a fort or a town of the country as the year turns. */
const COUNTRY_WEATHERS: FieldAtmosphere['seasonWeathers'] = {
  spring: { weatherKind: 'petals', weatherDensity: 0.14 },
  autumn: { weatherKind: 'leaves', weatherDensity: 0.16 },
  winter: { weatherKind: 'snow', weatherDensity: 0.2 },
};
/** What falls over the streets of a city, where nothing blossoms. */
const STREET_WEATHERS: FieldAtmosphere['seasonWeathers'] = {
  autumn: { weatherKind: 'leaves', weatherDensity: 0.1 },
  winter: { weatherKind: 'snow', weatherDensity: 0.2 },
};

export const FIELD_ATMOSPHERES: Record<FieldAtmosphereId, FieldAtmosphere> = {
  woodland: {
    id: 'woodland',
    defaultGround: 'steppe',
    defaultProp: 'wall_timber',
    relief: 11,
    damp: 0.45,
    // The wood is trees standing on the ground, not a picture of a wood painted on it: the
    // high band is the floor of the forest and what makes it a forest is what stands there.
    bands: [
      { upTo: 0.26, texture: 'swamp_mud', floor: 'steppe' },
      { upTo: 0.58, texture: 'steppe' },
      { upTo: 1, texture: 'black_soil', floor: 'steppe' },
    ],
    wear: {
      bands: [
        [5, 6, 1, 0],
        [9, 2, 0, 0],
        [6, 6, 0, 0],
      ],
      mottles: [
        { wears: [2, 10, 0, 0], share: 0.2, across: 4 },
        { wears: [10, 0, 0, 0], share: 0.24, across: 5 },
        { wears: [5, 3, 7, 0], share: 0.06, across: 2.6 },
      ],
      trail: { wears: [1, 11, 0, 2], wide: 1.8 },
    },
    openness: 0.12,
    props: [
      { prop: 'giantTree', chance: 0.02, bands: [1, 2] },
      { prop: 'tree', chance: 0.95, bands: [2] },
      { prop: 'tree', chance: 0.3, bands: [1] },
      { prop: 'tree', chance: 0.08, bands: [0] },
      { prop: 'bush', chance: 0.08, bands: [0, 1, 2] },
      { prop: 'boulder', chance: 0.03, bands: [0, 1, 2] },
    ],
    dressings: [
      { kind: 'grass', bands: [0, 1], share: 0.14, across: 3, density: 0.45, most: 30 },
      { kind: 'mushrooms', bands: [2], share: 0.05, across: 2, density: 0.4, most: 9 },
    ],
    darkness: 0,
    ambientColor: '#101a12',
    weatherKind: 'sunbeams',
    weatherDensity: 0.25,
    seasonWeathers: {
      spring: { weatherKind: 'petals', weatherDensity: 0.2 },
      autumn: { weatherKind: 'leaves', weatherDensity: 0.25 },
      winter: { weatherKind: 'snow', weatherDensity: 0.2 },
    },
    gridShow: true,
    torches: 1,
  },
  meadow: {
    id: 'meadow',
    defaultGround: 'steppe',
    defaultProp: 'wall_rubble',
    relief: 12,
    damp: 0.45,
    bands: [
      { upTo: 0.38, texture: 'black_soil', floor: 'steppe' },
      { upTo: 0.82, texture: 'steppe' },
      { upTo: 1, texture: 'gravel', floor: 'steppe' },
    ],
    wear: {
      bands: [
        [8, 3, 0, 0],
        [9, 0, 0, 0],
        [6, 2, 4, 0],
      ],
      mottles: [
        { wears: [6, 0, 0, 4], share: 0.26, across: 7 },
        { wears: [3, 8, 1, 0], share: 0.08, across: 3 },
      ],
      trail: { wears: [1, 10, 0, 3], wide: 2 },
    },
    props: [
      { prop: 'hill', chance: 0.08, bands: [1] },
      { prop: 'bush', chance: 0.09, bands: [0, 1] },
      { prop: 'tree', chance: 0.12, bands: [1] },
      { prop: 'giantTree', chance: 0.012, bands: [1] },
      { prop: 'boulder', chance: 0.08, bands: [2] },
      { prop: 'boulder', chance: 0.015, bands: [0, 1] },
    ],
    dressings: [
      { kind: 'flowers', bands: [0, 1], share: 0.13, across: 3.5, density: 0.5, most: 30 },
      { kind: 'grass', bands: [0, 1, 2], share: 0.12, across: 3.5, density: 0.45, most: 30 },
    ],
    darkness: 0,
    ambientColor: '#141a10',
    weatherKind: 'butterflies',
    weatherDensity: 0.12,
    seasonWeathers: {
      autumn: { weatherKind: 'leaves', weatherDensity: 0.15 },
      winter: { weatherKind: 'snow', weatherDensity: 0.2 },
    },
    gridShow: true,
    torches: 1,
  },
  coast: {
    id: 'coast',
    defaultGround: 'sand',
    defaultProp: 'wall_rubble',
    relief: 14,
    damp: 0.45,
    gradient: 0.6,
    bands: [
      {
        upTo: 0.34,
        texture: 'sea',
        bare: true,
        water: { depth: 1.5, color: '#2f6f8f', turbidity: 0.2, dirt: 0, leaves: 0, ice: 0 },
      },
      {
        upTo: 0.46,
        texture: 'shallows',
        floor: 'sea',
        bare: true,
        water: { depth: 1.5, color: '#4f9fb0', turbidity: 0.15, dirt: 0, leaves: 0, ice: 0 },
      },
      { upTo: 0.68, texture: 'sand' },
      { upTo: 1, texture: 'steppe' },
    ],
    wear: {
      bands: [
        [0, 0, 2, 2],
        [0, 0, 0, 8],
        [0, 0, 0, 13],
        [9, 0, 0, 1],
      ],
      mottles: [
        { wears: [7, 0, 0, 8], share: 0.18, across: 3, bands: [2] },
        { wears: [1, 1, 11, 2], share: 0.1, across: 3, bands: [2] },
        { wears: [6, 1, 0, 4], share: 0.24, across: 5, bands: [3] },
      ],
    },
    props: [
      { prop: 'boulder', chance: 0.09, bands: [2] },
      { prop: 'boulder', chance: 0.03, bands: [3] },
      { prop: 'bush', chance: 0.08, bands: [3] },
      { prop: 'tree', chance: 0.12, bands: [3] },
      { prop: 'outcrop', chance: 0.05, bands: [2, 3] },
    ],
    dressings: [{ kind: 'grass', bands: [3], share: 0.16, across: 3, density: 0.45, most: 28 }],
    darkness: 0,
    ambientColor: '#0e161c',
    weatherKind: '',
    weatherDensity: 0,
    gridShow: true,
    torches: 1,
  },
  marsh: {
    id: 'marsh',
    defaultGround: 'swamp_mud',
    defaultProp: 'wall_timber',
    relief: 10,
    damp: 0.45,
    gradient: 0.15,
    bands: [
      {
        upTo: 0.4,
        texture: 'shallows',
        floor: 'swamp_mud',
        bare: true,
        water: { depth: 0.4, color: '#5f6b4a', turbidity: 0.8, dirt: 0.6, leaves: 0.25, ice: 0 },
      },
      { upTo: 0.74, texture: 'swamp_mud' },
      { upTo: 1, texture: 'moss_stone_floor' },
    ],
    wear: {
      bands: [
        [4, 10, 1, 0],
        [6, 9, 0, 0],
        [11, 4, 0, 0],
      ],
      mottles: [
        { wears: [1, 13, 1, 0], share: 0.24, across: 3.5 },
        { wears: [14, 1, 0, 0], share: 0.18, across: 4, bands: [1, 2] },
      ],
      trail: { wears: [3, 11, 1, 0], wide: 1.6 },
    },
    openness: 0.15,
    props: [
      { prop: 'tree', chance: 0.24, bands: [1, 2] },
      { prop: 'bush', chance: 0.1, bands: [1, 2] },
      { prop: 'boulder', chance: 0.02, bands: [1, 2] },
    ],
    dressings: [
      { kind: 'grass', bands: [1, 2], share: 0.16, across: 2.6, density: 0.55, most: 30 },
      { kind: 'mushrooms', bands: [2], share: 0.05, across: 2, density: 0.45, most: 8 },
      { kind: 'insects', bands: [1], share: 0.02, across: 3, density: 0.35, most: 2 },
    ],
    pools: [
      { kind: 'miasma', texture: 'poison_pool', density: 0.55, size: 3, chance: 5, bands: [0, 1], hazard: 'bog' },
    ],
    darkness: 0.35,
    ambientColor: '#101511',
    weatherKind: 'lowmist',
    weatherDensity: 0.25,
    gridShow: true,
    torches: 2,
  },
  snowfield: {
    id: 'snowfield',
    defaultGround: 'gravel',
    defaultProp: 'wall_ice',
    relief: 12,
    damp: 0.45,
    bands: [
      {
        upTo: 0.4,
        texture: 'gravel',
        bare: true,
        water: { depth: 0.5, color: '', turbidity: 0.3, dirt: 0, leaves: 0, ice: 1 },
      },
      { upTo: 0.85, texture: 'gravel' },
      { upTo: 1, texture: 'rock' },
    ],
    snow: 0.92,
    wear: {
      bands: [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 1, 5, 0],
      ],
      mottles: [
        { wears: [2, 3, 2, 0], share: 0.12, across: 4, bands: [1] },
        { wears: [0, 1, 10, 0], share: 0.16, across: 2.4, bands: [2] },
      ],
      trail: { wears: [0, 4, 1, 0], wide: 1.8 },
    },
    openness: 0.15,
    props: [
      { prop: 'tree', chance: 0.34, bands: [1] },
      { prop: 'tree', chance: 0.12, bands: [2] },
      { prop: 'boulder', chance: 0.05, bands: [1, 2] },
      { prop: 'outcrop', chance: 0.08, bands: [2] },
    ],
    darkness: 0,
    ambientColor: '#141c22',
    weatherKind: 'snow',
    weatherDensity: 0.35,
    gridShow: true,
    torches: 2,
  },
  wasteland: {
    id: 'wasteland',
    defaultGround: 'desert',
    defaultProp: 'wall_sandstone',
    relief: 11,
    damp: 0.45,
    bands: [
      { upTo: 0.38, texture: 'packed_earth', floor: 'desert' },
      { upTo: 0.82, texture: 'desert' },
      { upTo: 1, texture: 'rubble_floor', floor: 'desert' },
    ],
    wear: {
      bands: [
        [0, 9, 1, 2],
        [0, 1, 0, 8],
        [0, 4, 6, 3],
      ],
      mottles: [
        { wears: [0, 6, 0, 5], share: 0.26, across: 6 },
        { wears: [0, 3, 10, 2], share: 0.1, across: 2.6 },
        { wears: [5, 3, 0, 7], share: 0.08, across: 3, bands: [0, 1] },
      ],
      trail: { wears: [0, 5, 0, 8], wide: 2 },
    },
    props: [
      { prop: 'boulder', chance: 0.08, bands: [0, 1, 2] },
      { prop: 'cactus', chance: 0.08, bands: [0, 1] },
      { prop: 'outcrop', chance: 0.16, bands: [2] },
      { prop: 'outcrop', chance: 0.015, bands: [0, 1] },
      { prop: 'bush', chance: 0.05, bands: [0], skin: { side: 'rock_moss', top: 'rock_moss' } },
    ],
    dressings: [{ kind: 'whirlwind', bands: [1], share: 0.01, across: 3, density: 0.4, most: 1 }],
    darkness: 0,
    ambientColor: '#1a140e',
    weatherKind: 'sand',
    weatherDensity: 0.2,
    gridShow: true,
    torches: 1,
  },
  /**
   * Streets between office blocks, the tallest in the middle, at dusk.
   *
   * The blocks are cut on one grid so the avenues run straight across the board, with a
   * pavement round each block and a square here and there where a lot was left open. The towers
   * are glass or concrete, and stop at seven cells: any taller and a table seen at a slant is
   * all facade and no street.
   */
  city: {
    id: 'city',
    defaultGround: 'asphalt',
    defaultProp: 'wall_facade',
    relief: 10,
    damp: 0,
    bands: [
      { upTo: 0.4, texture: 'asphalt' },
      { upTo: 0.7, texture: 'sidewalk' },
      { upTo: 1, texture: 'stone_tile' },
    ],
    built: {
      grounds: { 0: [0, 0, 0, 0], 2: [10, 1, 0, 0] },
      mottles: [
        { on: [0], wears: [0, 1, 4, 0], share: 0.16, across: 4 },
        { on: [2], wears: [13, 0, 0, 0], share: 0.3, across: 2.6 },
      ],
      snow: [0.36, 0.62, 0.84],
    },
    props: [
      { prop: 'bush', chance: 0.22, bands: [2] },
      { prop: 'streetTree', chance: 0.7, bands: [2] },
      { prop: 'streetTree', chance: 0.1, bands: [1] },
    ],
    dressings: [
      { kind: 'flowers', bands: [2], share: 0.16, across: 2, density: 0.45, most: 8 },
      { kind: 'vent', bands: [0], share: 0.006, across: 2, density: 0.25, most: 3 },
    ],
    seasonWeathers: STREET_WEATHERS,
    town: {
      street: { least: 2, most: 3 },
      block: { least: 7, most: 11 },
      kerb: 1,
      lot: { least: 3, most: 5 },
      storeys: { least: 2.5, most: 7 },
      downtown: true,
      vacancy: 18,
      skins: [
        { side: 'wall_tower_glass', top: 'rooftop', least: 4 },
        { side: 'wall_tower_banded', top: 'rooftop', least: 4 },
        { side: 'wall_tower_concrete', top: 'rooftop' },
        { side: 'wall_tower_stone', top: 'rooftop' },
        { side: 'wall_tower_tile', top: 'rooftop', most: 5 },
        { side: 'wall_tower_flats', top: 'rooftop', most: 5.5 },
      ],
      forms: { block: 1, podium: 2.4, stepped: 2.2, wings: 2.4, core: 1.6 },
      setbackAbove: 4.5,
      markings: 'rgba(236, 232, 218, 0.82)',
      roof: {
        share: 92,
        most: 3,
        things: {
          plant: 2,
          stair: 3,
          tank: 3,
          antenna: 1.6,
          chiller: 3,
          solar: 1.4,
          billboard: 2.4,
          helipad: 1.4,
          garden: 1.8,
        },
      },
      zones: { street: 0, kerb: 1, lot: 2 },
    },
    fires: { kinds: ['streetlamp'], bands: [1] },
    darkness: 0.35,
    ambientColor: '#101626',
    weatherKind: '',
    weatherDensity: 0,
    gridShow: true,
    torches: 10,
  },
  /**
   * The same streets a century on, at night and in the rain.
   *
   * Towers of black glass banded with light and white panels seamed with it, streets paved in
   * metal, squares that glow, and light poles burning cyan and magenta along the walkways.
   */
  sfCity: {
    id: 'sfCity',
    defaultGround: 'sf_road',
    defaultProp: 'wall_sf_glass',
    relief: 10,
    damp: 0,
    bands: [
      { upTo: 0.4, texture: 'sf_road' },
      { upTo: 0.7, texture: 'sf_walkway' },
      { upTo: 1, texture: 'neon_floor' },
    ],
    props: [],
    dressings: [
      { kind: 'hologram', bands: [2], share: 0.1, across: 2, density: 0.5, most: 4 },
      { kind: 'vent', bands: [0], share: 0.008, across: 2, density: 0.3, most: 4 },
    ],
    town: {
      street: { least: 2, most: 3 },
      block: { least: 7, most: 11 },
      kerb: 1,
      lot: { least: 3, most: 5 },
      storeys: { least: 3.5, most: 8 },
      downtown: true,
      vacancy: 14,
      skins: [
        { side: 'wall_sf_glass', top: 'sf_rooftop' },
        { side: 'wall_sf_panel', top: 'sf_rooftop' },
        { side: 'wall_sf_neon', top: 'sf_rooftop', most: 6.5 },
      ],
      forms: { block: 1, podium: 2.4, stepped: 2, wings: 2, core: 1.4 },
      setbackAbove: 5,
      markings: 'rgba(92, 226, 255, 0.7)',
      roof: {
        share: 90,
        most: 3,
        things: { plant: 3, antenna: 2.6, chiller: 2.4, hologram: 3, helipad: 1.8 },
      },
      zones: { street: 0, kerb: 1, lot: 2 },
    },
    fires: { kinds: ['neonpole'], bands: [1], colors: ['#00e5ff', '#ff2bd6'] },
    darkness: 0.6,
    ambientColor: '#0a0820',
    weatherKind: 'rain',
    weatherDensity: 0.2,
    gridShow: true,
    torches: 12,
  },
  /**
   * An old quarter of brick walk-ups, the kind of downtown the city grew out of.
   *
   * Every block is lined with row houses standing shoulder to shoulder on the pavement, brick
   * and brownstone, three and four storeys with water tanks on some of the roofs and yards
   * behind them in the middle of the block. Trees grow out of the pavement, lamps light it,
   * and now and then somebody has a fire going in a drum on the corner.
   */
  slum: {
    id: 'slum',
    defaultGround: 'asphalt',
    defaultProp: 'wall_brick_tenement',
    relief: 10,
    damp: 0,
    bands: [
      { upTo: 0.4, texture: 'asphalt' },
      { upTo: 0.7, texture: 'sidewalk' },
      { upTo: 1, texture: 'concrete_floor', floor: 'cracked_concrete' },
    ],
    built: {
      grounds: { 0: [0, 0, 0, 0], 1: [0, 0, 0, 0], 2: [0, 0, 0, 0] },
      mottles: [
        { on: [0], wears: [0, 3, 4, 0], share: 0.24, across: 3.4 },
        { on: [1, 2], wears: [5, 3, 0, 0], share: 0.18, across: 2.2 },
      ],
      snow: [0.36, 0.6, 0.74],
    },
    props: [{ prop: 'streetTree', chance: 0.7, bands: [1] }],
    dressings: [{ kind: 'vent', bands: [0], share: 0.008, across: 2, density: 0.3, most: 4 }],
    seasonWeathers: STREET_WEATHERS,
    town: {
      street: { least: 2, most: 2 },
      block: { least: 9, most: 12 },
      kerb: 1,
      lot: { least: 2, most: 3 },
      storeys: { least: 2.5, most: 4 },
      downtown: false,
      vacancy: 8,
      skins: [
        { side: 'wall_brick_tenement', top: 'tar_roof' },
        { side: 'wall_brownstone', top: 'tar_roof' },
      ],
      roof: { share: 70, most: 2, things: { tub: 3, stair: 2, antenna: 1.2, chiller: 0.8 } },
      frontage: 3,
      markings: 'rgba(214, 206, 184, 0.42)',
      zones: { street: 0, kerb: 1, lot: 2 },
    },
    fires: { kinds: ['streetlamp', 'streetlamp', 'brazier'], bands: [1] },
    darkness: 0.35,
    ambientColor: '#17121a',
    weatherKind: '',
    weatherDensity: 0,
    gridShow: true,
    torches: 9,
  },
  /**
   * The tip at the edge of town where the city's rubbish ends up, and the people who live off it.
   *
   * Tin shacks put up anyhow along lanes of mud, heaps of scrap between them and standing water
   * in the ruts, in the rain. The lanes wander because every row of shacks was put up on its own,
   * the shacks are low, knocked off square and never quite touching, and whoever is out tonight
   * is round a drum.
   */
  dump: {
    id: 'dump',
    defaultGround: 'slum_ground',
    defaultProp: 'wall_corrugated',
    relief: 9,
    damp: 0,
    bands: [
      { upTo: 0.5, texture: 'slum_ground' },
      { upTo: 0.85, texture: 'rubble_floor' },
      { upTo: 1, texture: 'swamp_mud' },
    ],
    built: {
      grounds: { 0: [0, 6, 1, 1], 1: [0, 7, 4, 0], 2: [0, 10, 0, 0] },
      mottles: [
        { on: [0, 1], wears: [0, 12, 0, 0], share: 0.24, across: 3 },
        { on: [1], wears: [6, 4, 1, 0], share: 0.18, across: 2.4 },
      ],
      snow: [0.45, 0.6, 0.3],
    },
    props: [
      { prop: 'junk', chance: 0.14, bands: [0, 1] },
      { prop: 'bush', chance: 0.04, bands: [1], skin: { side: 'rock_moss', top: 'rock_moss' } },
    ],
    town: {
      street: { least: 1, most: 2 },
      block: { least: 4, most: 7 },
      kerb: 0,
      lot: { least: 2, most: 3 },
      storeys: { least: 1, most: 2.7 },
      downtown: false,
      vacancy: 24,
      skins: [{ side: 'wall_corrugated', top: 'wall_corrugated' }],
      forms: { block: 1.6, core: 2 },
      shapedAbove: 2,
      crooked: true,
      spin: 6,
      inset: 0.22,
      puddles: 0.22,
      zones: { street: 0, kerb: 0, lot: 1, puddle: 2 },
    },
    dressings: [
      { kind: 'oil', bands: [0, 2], share: 0.05, across: 1.8, density: 0.5, most: 6 },
      { kind: 'smoke', bands: [1], share: 0.012, across: 2, density: 0.35, most: 4 },
    ],
    seasonWeathers: { winter: { weatherKind: 'snow', weatherDensity: 0.25 } },
    fires: { kinds: ['brazier', 'campfire'], bands: [0, 1] },
    darkness: 0.5,
    ambientColor: '#140f0a',
    weatherKind: 'rain',
    weatherDensity: 0.3,
    gridShow: true,
    torches: 6,
  },
  /**
   * A farming village: a road across open grassland with houses along it, fields of vegetables, wheat,
   * maize and rice behind them, and trees here and there.
   */
  village: {
    id: 'village',
    defaultGround: 'steppe',
    defaultProp: 'wall_timber',
    relief: 12,
    damp: 0.45,
    bands: [
      { upTo: 1, texture: 'steppe', floor: 'black_soil' },
      { upTo: 1, texture: 'desert', floor: 'slum_ground' },
      { upTo: 1, texture: 'desert', floor: 'slum_ground' },
      { upTo: 1, texture: 'wood_plank', floor: 'mine_planks' },
      { upTo: 1, texture: 'black_soil' },
      { upTo: 1, texture: 'black_soil' },
    ],
    built: {
      grounds: { 0: PASTURE, 1: [0, 9, 0, 5], 2: [1, 10, 0, 3] },
      mottles: [
        ...PASTURE_MOTTLES,
        { on: [1, 2], wears: [0, 14, 0, 0], share: 0.24, across: 2.6 },
        { on: [2], wears: [7, 5, 0, 1], share: 0.24, across: 2.2 },
      ],
      snow: [0.86, 0.45, 0.6, 0, 0.7, 0],
    },
    props: [
      { prop: 'tree', chance: 0.06, bands: [0] },
      { prop: 'bush', chance: 0.04, bands: [0] },
      { prop: 'boulder', chance: 0.01, bands: [0] },
    ],
    dressings: [
      { kind: 'flowers', bands: [0], share: 0.07, across: 2.6, density: 0.45, most: 16 },
      { kind: 'grass', bands: [0], share: 0.08, across: 2.6, density: 0.4, color: '#86a047', most: 16 },
    ],
    seasonWeathers: COUNTRY_WEATHERS,
    settlement: 'village',
    darkness: 0,
    ambientColor: '#141a10',
    weatherKind: '',
    weatherDensity: 0,
    gridShow: true,
    torches: 0,
  },
  /**
   * The fort of a people who build in wood: a ring of sharpened logs on the steppe with watchtowers
   * and a gate, the chief's hall and tents round a great fire inside, woods round it.
   */
  barbarianFort: {
    id: 'barbarianFort',
    defaultGround: 'steppe',
    defaultProp: 'wall_timber',
    relief: 12,
    damp: 0.45,
    bands: [
      { upTo: 1, texture: 'steppe', floor: 'black_soil' },
      { upTo: 1, texture: 'desert', floor: 'slum_ground' },
      { upTo: 1, texture: 'desert', floor: 'slum_ground' },
      { upTo: 1, texture: 'wood_plank', floor: 'mine_planks' },
      { upTo: 1, texture: 'black_soil' },
      { upTo: 1, texture: 'black_soil' },
    ],
    built: {
      grounds: { 0: [10, 4, 0, 0], 1: [0, 11, 0, 3], 2: [0, 13, 0, 1] },
      mottles: [
        ...PASTURE_MOTTLES,
        { on: [2], wears: [0, 7, 0, 7], share: 0.26, across: 3.2 },
        { on: [2], wears: [7, 6, 0, 0], share: 0.12, across: 2.2 },
      ],
      snow: [0.86, 0.45, 0.45, 0, 0.7, 0],
    },
    props: [
      { prop: 'tree', chance: 0.15, bands: [0] },
      { prop: 'bush', chance: 0.06, bands: [0] },
      { prop: 'boulder', chance: 0.02, bands: [0] },
    ],
    dressings: [
      { kind: 'grass', bands: [0], share: 0.1, across: 2.8, density: 0.45, color: '#86a047', most: 18 },
      { kind: 'mushrooms', bands: [0], share: 0.012, across: 2, density: 0.4, most: 4 },
    ],
    seasonWeathers: COUNTRY_WEATHERS,
    settlement: 'barbarianFort',
    darkness: 0.3,
    ambientColor: '#1a120c',
    weatherKind: '',
    weatherDensity: 0,
    gridShow: true,
    torches: 0,
  },
  /**
   * A fort of stone: a square curtain wall with towers on its corners and either side of its gate, a
   * paved courtyard, the keep with its rooms, barracks and stables, on grassland strewn with rock.
   */
  stoneFort: {
    id: 'stoneFort',
    defaultGround: 'steppe',
    defaultProp: 'wall_ashlar',
    relief: 12,
    damp: 0.45,
    bands: [
      { upTo: 1, texture: 'steppe', floor: 'black_soil' },
      { upTo: 1, texture: 'gravel' },
      { upTo: 1, texture: 'stone_paving_big', floor: 'stone_paving_small' },
      { upTo: 1, texture: 'stone_tile', floor: 'flagstone_worn' },
      { upTo: 1, texture: 'black_soil' },
      { upTo: 1, texture: 'black_soil' },
    ],
    built: {
      grounds: { 0: PASTURE, 1: [0, 7, 6, 1], 2: [0, 0, 0, 0] },
      mottles: [
        ...PASTURE_MOTTLES,
        { on: [0], wears: [3, 2, 9, 0], share: 0.08, across: 2.4 },
        { on: [2], wears: [0, 5, 1, 1], share: 0.2, across: 3 },
        { on: [2], wears: [7, 3, 0, 0], share: 0.14, across: 2.2 },
      ],
      snow: [0.86, 0.45, 0.5, 0, 0.7, 0],
    },
    props: [
      { prop: 'bush', chance: 0.05, bands: [0] },
      { prop: 'boulder', chance: 0.03, bands: [0] },
      { prop: 'tree', chance: 0.08, bands: [0] },
    ],
    dressings: [
      { kind: 'grass', bands: [0], share: 0.09, across: 2.8, density: 0.45, color: '#86a047', most: 16 },
      { kind: 'flowers', bands: [0], share: 0.04, across: 2.4, density: 0.4, most: 8 },
    ],
    seasonWeathers: COUNTRY_WEATHERS,
    settlement: 'stoneFort',
    darkness: 0,
    ambientColor: '#141a10',
    weatherKind: '',
    weatherDensity: 0,
    gridShow: true,
    torches: 0,
  },
  /**
   * The town below a castle that stands off the board, at dusk: the castle's wall along the top of
   * the board with its gate and its banners, cobbled streets from the gate, and a market square round
   * a fountain. Every building has its rooms, furnished as what it is, and a few trees grow in the
   * grass of the yards left between them. Lanterns burn by the doors and the lamp posts glow.
   */
  castleTown: {
    id: 'castleTown',
    defaultGround: 'steppe',
    defaultProp: 'wall_timber',
    relief: 12,
    damp: 0,
    bands: [
      { upTo: 1, texture: 'steppe', floor: 'black_soil' },
      { upTo: 1, texture: 'stone_paving_small' },
      { upTo: 1, texture: 'stone_paving_big', floor: 'stone_tile' },
      { upTo: 1, texture: 'wood_plank', floor: 'oak_parquet' },
      { upTo: 1, texture: 'black_soil' },
      { upTo: 1, texture: 'black_soil' },
    ],
    built: {
      grounds: { 0: PASTURE, 1: [0, 0, 0, 0], 2: [0, 0, 0, 0] },
      mottles: [...PASTURE_MOTTLES, { on: [1, 2], wears: [1, 4, 0, 1], share: 0.2, across: 3 }],
      snow: [0.86, 0.45, 0.45, 0, 0.7, 0],
    },
    props: [
      { prop: 'tree', chance: 0.14, bands: [0] },
      { prop: 'bush', chance: 0.03, bands: [0] },
    ],
    dressings: [
      { kind: 'flowers', bands: [0], share: 0.14, across: 2, density: 0.45, most: 14 },
      { kind: 'grass', bands: [0], share: 0.06, across: 2, density: 0.35, color: '#86a047', most: 8 },
    ],
    seasonWeathers: COUNTRY_WEATHERS,
    settlement: 'castleTown',
    darkness: 0.3,
    ambientColor: '#1c1626',
    weatherKind: '',
    weatherDensity: 0,
    gridShow: true,
    torches: 0,
  },
};

/** A mood of open country as it is in a season: what fills its air then. */
export function fieldAtmosphereIn(atmosphere: FieldAtmosphere, season: FieldSeason): FieldAtmosphere {
  return { ...atmosphere, ...atmosphere.seasonWeathers?.[season] };
}

/** Whether a band is the ground a mood calls its own, by what it is or what it is laid with: that a chosen one stands in for. */
export function isOwnGround({ bands, defaultGround }: FieldAtmosphere, band: number): boolean {
  return bands[band].texture === defaultGround || bands[band].floor === defaultGround;
}

/** The mood with that id, or woodland for an unknown one. */
export function fieldAtmosphereById(id: string): FieldAtmosphere {
  return FIELD_ATMOSPHERES[id as FieldAtmosphereId] ?? FIELD_ATMOSPHERES.woodland;
}
