import type { TextureId } from '@axe/domain/media/texture-catalog';
import type { BattlefieldClimateId } from '@axe/domain/tabletop/battlefield/battlefield-climate';
import type { BattlefieldGroundId } from '@axe/domain/tabletop/battlefield/battlefield-ground';
import type { AmbiencePatches } from '@axe/domain/tabletop/field/ambience-patches';
import { FIELD_ATMOSPHERES } from '@axe/domain/tabletop/field/field-atmosphere';
import { dressingsInSeason } from '@axe/domain/tabletop/field/field-ground';
import type { FieldSeason } from '@axe/domain/tabletop/field/field-models';
import type { GeneratedWater } from '@axe/domain/tabletop/field/water-areas';
import type { GroundShares } from '@axe/domain/tabletop/ground/ground-shares';
import type { MapMood } from '@axe/domain/tabletop/map-blocks';

/** A colour laid thinly over the picture of a kind of ground, as snow or fallen leaves lie on it. */
export interface BattlefieldWash {
  readonly color: string;
  readonly opacity: number;
}

type ByGround<T> = Readonly<Partial<Record<BattlefieldGroundId, T>>>;

/** Patches of the ground that wear something else than the rest of its kind. */
export interface BattlefieldMottle {
  readonly on: readonly BattlefieldGroundId[];
  readonly wears: GroundShares;
  /** How much of it they come to, from none of it to 1. */
  readonly share: number;
  /** About how far across one is, in cells. */
  readonly across: number;
}

/** An effect laid over patches of the kinds of ground given. */
export interface BattlefieldDressing extends AmbiencePatches {
  readonly on: readonly BattlefieldGroundId[];
}

/** What the wild ground of a land wears, painted over its pictures so that one kind of it runs into the next. */
export interface BattlefieldWear {
  /** What each kind wears. What is left out shows its picture alone. */
  readonly grounds: ByGround<GroundShares>;
  /** What a slope of rock wears where something has held on it, and where it is bare. */
  readonly held: GroundShares;
  readonly bare: GroundShares;
  readonly mottles: readonly BattlefieldMottle[];
  /** What the ground beside a river or a lake wears, and how far from it, in cells. */
  readonly bank: { readonly wears: GroundShares; readonly reach: number };
}

/** What lies in a bed of water: water, or lava with how it burns, or nothing, the bed being filled to the brim. */
export type BattlefieldFluid = { readonly water: GeneratedWater } | { readonly lava: number };

/** How a land has a battlefield look. */
export interface BattlefieldLook {
  /** The pictures its ground is painted with, where they are not those of green country. */
  readonly textures: ByGround<TextureId>;
  /** What lies over each kind of ground. */
  readonly washes: ByGround<BattlefieldWash>;
  readonly wear: BattlefieldWear;
  readonly fluids: ByGround<BattlefieldFluid>;
  /** How fast its rivers run, from 0 for still water to 1 for a racing river. */
  readonly runs: number;
  readonly dressings: readonly BattlefieldDressing[];
  readonly weather: Pick<MapMood, 'weatherKind' | 'weatherDensity' | 'ambientColor'>;
  /** The picture the crowns of trees built of blocks wear. */
  readonly crown: TextureId;
  /** What a mountain built of blocks wears, and what lies on its last course where it is tall enough for snow. */
  readonly rock: TextureId;
  readonly summit: TextureId;
  /** The endings the names of its groves and of its mountains take, each made as the one it stands in place of. */
  readonly groves: string;
  readonly mountains: string;
}

const [DEEP_SEA, SHALLOWS, BOG] = [
  FIELD_ATMOSPHERES.coast.bands[0],
  FIELD_ATMOSPHERES.coast.bands[1],
  FIELD_ATMOSPHERES.marsh.bands[0],
].map(({ water }): BattlefieldFluid => {
  const { color = '', turbidity = 0, dirt = 0, leaves = 0, ice = 0 } = water ?? {};
  return { water: { surface: 0, color, turbidity, dirt, leaves, ice } };
});

function waterOf(color: string, turbidity: number, more: Partial<GeneratedWater> = {}): BattlefieldFluid {
  return { water: { surface: 0, color, turbidity, dirt: 0, leaves: 0, ice: 0, ...more } };
}

const ICE = waterOf('', 0.3, { ice: 1 });
const LAVA: BattlefieldFluid = { lava: 0.7 };

/** Snow as it lies where nobody goes, and thinner where it is trodden. */
const DEEP_SNOW: BattlefieldWash = { color: '#eef3fa', opacity: 0.92 };
const TRODDEN_SNOW: BattlefieldWash = { color: '#eef3fa', opacity: 0.42 };
/** The ash a volcano rains on everything about it, pale where it lies deep, and the soot of what it has burnt. */
const ASH: BattlefieldWash = { color: '#9a8f86', opacity: 0.62 };
const THIN_ASH: BattlefieldWash = { color: '#7a706a', opacity: 0.34 };
const SOOT: BattlefieldWash = { color: '#4b433f', opacity: 0.6 };

const BUILT: readonly BattlefieldGroundId[] = [
  'street',
  'plaza',
  'fixture',
  'court',
  'gate',
  'bridge',
  'pier',
  'house',
  'rampart',
];

function allOf<T>(grounds: readonly BattlefieldGroundId[], one: T): ByGround<T> {
  return Object.fromEntries(grounds.map((ground) => [ground, one])) as ByGround<T>;
}

const NOTHING: GroundShares = [0, 0, 0, 0];

const LOOKS: Readonly<Record<BattlefieldClimateId, BattlefieldLook>> = {
  green: {
    textures: {},
    washes: {},
    wear: {
      grounds: {
        plain: [8, 1, 0, 0],
        road: [0, 9, 0, 6],
        sand: [0, 0, 0, 14],
        forest: [5, 7, 0, 0],
        hill: [7, 3, 1, 0],
        mountain: [2, 7, 5, 0],
        peak: [0, 8, 1, 6],
        shallows: [0, 0, 0, 8],
        river: [0, 4, 5, 2],
        lake: [0, 3, 4, 2],
        sea: [0, 0, 2, 2],
      },
      held: [12, 2, 1, 0],
      bare: [0, 3, 12, 0],
      mottles: [
        { on: ['plain', 'hill'], wears: [6, 0, 0, 5], share: 0.24, across: 6 },
        { on: ['plain'], wears: [3, 9, 1, 0], share: 0.07, across: 2.6 },
        { on: ['plain', 'forest'], wears: [12, 0, 0, 0], share: 0.2, across: 4.5 },
        { on: ['sand'], wears: [7, 0, 0, 8], share: 0.16, across: 2.6 },
      ],
      bank: { wears: [6, 8, 0, 1], reach: 1 },
    },
    fluids: {
      sea: DEEP_SEA,
      lake: DEEP_SEA,
      shallows: SHALLOWS,
      river: waterOf('#3f7f94', 0.2),
    },
    runs: 0.45,
    dressings: [{ kind: 'flowers', on: ['plain'], share: 0.07, across: 3, density: 0.45, most: 18 }],
    weather: { weatherKind: '', weatherDensity: 0, ambientColor: '#141a10' },
    crown: 'forest',
    rock: 'gravel',
    summit: 'bone_floor',
    groves: '',
    mountains: '',
  },
  /** Under snow the year round, what fresh water it has frozen hard enough to march over, and floes on its sea. */
  snow: {
    textures: {
      plain: 'gravel',
      road: 'gravel',
      forest: 'gravel',
      hill: 'gravel',
      mountain: 'gravel',
      peak: 'gravel',
      shallows: 'gravel',
      lake: 'gravel',
    },
    washes: {
      ...allOf(['plain', 'road', 'forest', 'hill', 'mountain', 'peak', 'shallows', 'river', 'lake'], DEEP_SNOW),
      ...allOf(['sand', ...BUILT], TRODDEN_SNOW),
    },
    wear: {
      grounds: {
        plain: NOTHING,
        road: [0, 6, 1, 0],
        sand: [0, 0, 2, 4],
        forest: [0, 2, 0, 0],
        hill: [0, 1, 2, 0],
        mountain: [0, 1, 5, 0],
        peak: [0, 1, 6, 0],
        shallows: NOTHING,
        river: NOTHING,
        lake: NOTHING,
        sea: [0, 0, 4, 0],
      },
      held: NOTHING,
      bare: [0, 1, 11, 0],
      mottles: [
        { on: ['plain'], wears: [2, 3, 2, 0], share: 0.1, across: 3.5 },
        { on: ['hill', 'mountain'], wears: [0, 1, 8, 0], share: 0.18, across: 2.2 },
      ],
      bank: { wears: [0, 1, 4, 0], reach: 1 },
    },
    fluids: { sea: waterOf('#3b6479', 0.3, { ice: 0.3 }), lake: ICE, shallows: ICE, river: ICE },
    runs: 0,
    dressings: [],
    weather: { weatherKind: 'snow', weatherDensity: 0.25, ambientColor: '#141c22' },
    crown: 'bone_floor',
    rock: 'gravel',
    summit: 'bone_floor',
    groves: 'Winter',
    mountains: 'Snow',
  },
  /** Sand and red rock, green nowhere but along its water. */
  desert: {
    textures: {
      plain: 'desert',
      road: 'desert',
      forest: 'desert',
      hill: 'desert',
      mountain: 'rubble_floor',
      peak: 'rubble_floor',
      river: 'sand',
      street: 'sandstone_floor',
      plaza: 'sandstone_floor',
      fixture: 'sandstone_floor',
      house: 'sandstone_floor',
      court: 'sandstone_floor',
      rampart: 'sandstone_floor',
    },
    washes: {},
    wear: {
      grounds: {
        plain: [0, 1, 0, 9],
        road: [0, 13, 1, 0],
        sand: [0, 0, 0, 14],
        forest: [3, 4, 0, 7],
        hill: [0, 5, 2, 6],
        mountain: [0, 7, 5, 2],
        peak: [0, 8, 5, 1],
        shallows: [2, 1, 0, 9],
        river: [0, 5, 2, 6],
        lake: [0, 2, 1, 6],
        sea: [0, 0, 2, 2],
      },
      held: [0, 3, 0, 11],
      bare: [0, 5, 10, 0],
      mottles: [
        { on: ['plain', 'hill'], wears: [0, 6, 0, 6], share: 0.24, across: 6 },
        { on: ['plain', 'hill'], wears: [0, 4, 9, 2], share: 0.06, across: 2.4 },
        { on: ['plain'], wears: [5, 3, 0, 7], share: 0.05, across: 2.6 },
      ],
      bank: { wears: [12, 2, 0, 1], reach: 3 },
    },
    fluids: {
      sea: DEEP_SEA,
      lake: waterOf('#2c8f98', 0.15),
      shallows: waterOf('#52b0a8', 0.12),
      river: waterOf('#7f8a62', 0.45, { dirt: 0.2 }),
    },
    runs: 0.3,
    dressings: [],
    weather: { weatherKind: 'sand', weatherDensity: 0.14, ambientColor: '#1a140e' },
    crown: 'forest',
    rock: 'sandstone_floor',
    summit: 'desert',
    groves: 'Desert',
    mountains: 'Desert',
  },
  /** Mud and moss under a low mist, its lakes gone to bog. */
  marsh: {
    textures: {
      plain: 'swamp_mud',
      road: 'swamp_mud',
      sand: 'swamp_mud',
      forest: 'swamp_mud',
      hill: 'moss_stone_floor',
      shallows: 'swamp_mud',
      river: 'swamp_mud',
      lake: 'swamp_mud',
    },
    washes: {},
    wear: {
      grounds: {
        plain: [7, 7, 0, 0],
        road: [1, 12, 2, 0],
        sand: [1, 10, 0, 4],
        forest: [9, 5, 0, 0],
        hill: [10, 4, 1, 0],
        mountain: [6, 5, 4, 0],
        peak: [3, 7, 5, 0],
        shallows: [4, 10, 1, 0],
        river: [2, 11, 2, 0],
        lake: [3, 11, 1, 0],
        sea: [0, 4, 2, 2],
      },
      held: [13, 2, 0, 0],
      bare: [2, 4, 9, 0],
      mottles: [
        { on: ['plain'], wears: [1, 13, 1, 0], share: 0.22, across: 3.2 },
        { on: ['plain', 'forest', 'hill'], wears: [14, 1, 0, 0], share: 0.2, across: 3.8 },
      ],
      bank: { wears: [3, 11, 1, 0], reach: 1 },
    },
    fluids: {
      sea: waterOf('#3d6a72', 0.4),
      lake: BOG,
      shallows: BOG,
      river: waterOf('#55695a', 0.6, { dirt: 0.35, leaves: 0.1 }),
    },
    runs: 0.2,
    dressings: [{ kind: 'grass', on: ['plain'], share: 0.13, across: 2.4, density: 0.45, color: '#7f9148', most: 22 }],
    weather: { weatherKind: 'lowmist', weatherDensity: 0.2, ambientColor: '#101511' },
    crown: 'rock_moss',
    rock: 'rock_moss',
    summit: 'rock_moss',
    groves: 'Marsh',
    mountains: '',
  },
  /** Black ground under falling ash, lava running where water would and its woods burnt to the trunks. */
  volcano: {
    textures: {
      plain: 'black_soil',
      road: 'black_soil',
      sand: 'black_soil',
      forest: 'black_soil',
      hill: 'black_soil',
      mountain: 'rock',
      peak: 'rock',
      shallows: 'lava_crust',
      river: 'lava_crust',
      lake: 'lava_crust',
    },
    washes: {
      ...allOf(['plain', 'road', 'sand', 'hill'], ASH),
      ...allOf(['forest', 'mountain', 'peak'], SOOT),
      ...allOf(BUILT, THIN_ASH),
    },
    wear: {
      grounds: {
        plain: [0, 2, 2, 0],
        road: [0, 8, 2, 1],
        sand: [0, 1, 1, 3],
        forest: [0, 3, 0, 0],
        hill: [0, 2, 4, 0],
        mountain: [0, 1, 6, 0],
        peak: [0, 1, 7, 0],
        shallows: NOTHING,
        river: NOTHING,
        lake: NOTHING,
        sea: [0, 0, 3, 0],
      },
      held: [0, 6, 0, 0],
      bare: [0, 0, 11, 0],
      mottles: [
        { on: ['plain', 'hill'], wears: [0, 1, 8, 0], share: 0.18, across: 3 },
        { on: ['plain'], wears: [0, 6, 0, 1], share: 0.18, across: 5 },
      ],
      bank: { wears: [0, 0, 3, 0], reach: 1 },
    },
    fluids: { sea: waterOf('#33505c', 0.4), river: LAVA, lake: LAVA },
    runs: 0,
    dressings: [
      { kind: 'vent', on: ['plain', 'hill'], share: 0.008, across: 2, density: 0.4, most: 4 },
      { kind: 'smoke', on: ['forest', 'hill'], share: 0.01, across: 2, density: 0.35, most: 3 },
    ],
    weather: { weatherKind: 'ash', weatherDensity: 0.25, ambientColor: '#1a0f0c' },
    crown: 'black_soil',
    rock: 'rock',
    summit: 'obsidian',
    groves: 'Burnt',
    mountains: 'Volcano',
  },
};

/** What a season makes of green country. What it leaves out is as it is in summer. */
type SeasonLook = Partial<Pick<BattlefieldLook, 'washes' | 'crown' | 'groves'>> & {
  readonly weather?: Pick<MapMood, 'weatherKind' | 'weatherDensity'>;
};

/** The snow lying on bare rock, thinner than on the plain. */
const ROCK_SNOW: BattlefieldWash = { color: '#eef3fa', opacity: 0.5 };

/**
 * How each season has green country look: spring puts fresh green on the plain and blossom on the woods,
 * autumn turns both, and winter lays snow on everything but the water.
 */
const SEASONS: Readonly<Partial<Record<FieldSeason, SeasonLook>>> = {
  spring: {
    washes: {
      ...allOf(['plain', 'road'], { color: '#f2f58a', opacity: 0.28 }),
      forest: { color: '#ffc2dc', opacity: 0.34 },
      hill: { color: '#e6f07a', opacity: 0.2 },
    },
    groves: 'Spring',
    weather: { weatherKind: 'petals', weatherDensity: 0.12 },
  },
  autumn: {
    washes: {
      ...allOf(['plain', 'road'], { color: '#d99a45', opacity: 0.5 }),
      forest: { color: '#e0641c', opacity: 0.52 },
      hill: { color: '#c98a3c', opacity: 0.36 },
    },
    crown: 'sand',
    groves: 'Autumn',
    weather: { weatherKind: 'leaves', weatherDensity: 0.14 },
  },
  winter: {
    washes: {
      ...allOf(['plain', 'road'], { color: '#f1f6fc', opacity: 0.9 }),
      forest: { color: '#eef4fb', opacity: 0.8 },
      hill: { color: '#eef3fa', opacity: 0.8 },
      ...allOf(['mountain', 'peak'], ROCK_SNOW),
      ...allOf(['sand', ...BUILT], TRODDEN_SNOW),
    },
    crown: 'bone_floor',
    groves: 'Winter',
    weather: { weatherKind: 'snow', weatherDensity: 0.16 },
  },
};

/** How a battlefield looks in a land and, in green country, a season. */
export function battlefieldLookOf(climate: BattlefieldClimateId, season: FieldSeason): BattlefieldLook {
  const look = LOOKS[climate];
  const turned = climate === 'green' ? SEASONS[season] : undefined;
  if (!turned) return look;
  return {
    ...look,
    ...turned,
    weather: { ...look.weather, ...turned.weather },
    dressings: dressingsInSeason(look.dressings, season),
  };
}

/** The two groves a wood is stood with: of a cell, and of four. */
export interface BattlefieldGroves {
  readonly single: string;
  readonly quad: string;
}

/** The groves of green country in no season in particular. */
const GROVES: BattlefieldGroves = { single: 'grove_single', quad: 'grove_quad' };

/**
 * The groves a wood is stood with: those of the look, `grove_singleAutumn` and `grove_quadAutumn` for one,
 * or the ordinary ones where there are not models of both. Null where there are not models of those either,
 * and the trees are built of blocks.
 */
export function battlefieldGroves(
  { groves }: Pick<BattlefieldLook, 'groves'>,
  has: (model: string) => boolean
): BattlefieldGroves | null {
  const own = { single: `${GROVES.single}${groves}`, quad: `${GROVES.quad}${groves}` };
  return [own, GROVES].find(({ single, quad }) => has(single) && has(quad)) ?? null;
}
