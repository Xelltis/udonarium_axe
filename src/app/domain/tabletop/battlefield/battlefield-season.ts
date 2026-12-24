import type { TextureId } from '@axe/domain/media/texture-catalog';
import type { BattlefieldGroundId } from '@axe/domain/tabletop/battlefield/battlefield-ground';
import type { FieldSeason } from '@axe/domain/tabletop/field/field-models';

/** A colour laid thinly over the picture of a kind of ground, as snow or fallen leaves lie on it. */
export interface BattlefieldWash {
  readonly color: string;
  readonly opacity: number;
}

/** How a season has a battlefield look. What it leaves out is as it is in summer. */
interface BattlefieldSeasonLook {
  /** What lies over each kind of ground. */
  readonly washes: Readonly<Partial<Record<BattlefieldGroundId, BattlefieldWash>>>;
  /** The picture the crowns of trees built of blocks wear. */
  readonly crown?: TextureId;
  /** The ending the names of its groves take, each made as the grove it stands in place of. */
  readonly groves?: 'Spring' | 'Autumn' | 'Winter';
}

/** The snow lying where it is trodden, and where it is not. */
const TRODDEN_SNOW: BattlefieldWash = { color: '#eef3fa', opacity: 0.42 };
const ROCK_SNOW: BattlefieldWash = { color: '#eef3fa', opacity: 0.5 };

/**
 * How each season has a battlefield look: spring puts fresh green on the plain and blossom on the woods,
 * autumn turns both, and winter lays snow on everything but the water.
 */
const SEASONS: Readonly<Partial<Record<FieldSeason, BattlefieldSeasonLook>>> = {
  spring: {
    washes: {
      plain: { color: '#f2f58a', opacity: 0.28 },
      forest: { color: '#ffc2dc', opacity: 0.34 },
      hill: { color: '#e6f07a', opacity: 0.2 },
    },
    groves: 'Spring',
  },
  autumn: {
    washes: {
      plain: { color: '#d99a45', opacity: 0.5 },
      forest: { color: '#e0641c', opacity: 0.52 },
      hill: { color: '#c98a3c', opacity: 0.36 },
    },
    crown: 'sand',
    groves: 'Autumn',
  },
  winter: {
    washes: {
      plain: { color: '#f1f6fc', opacity: 0.9 },
      forest: { color: '#eef4fb', opacity: 0.66 },
      hill: { color: '#eef3fa', opacity: 0.62 },
      mountain: ROCK_SNOW,
      peak: ROCK_SNOW,
      road: TRODDEN_SNOW,
      street: TRODDEN_SNOW,
      plaza: TRODDEN_SNOW,
      fixture: TRODDEN_SNOW,
      court: TRODDEN_SNOW,
      gate: TRODDEN_SNOW,
      bridge: TRODDEN_SNOW,
      pier: TRODDEN_SNOW,
      sand: TRODDEN_SNOW,
      house: TRODDEN_SNOW,
      rampart: TRODDEN_SNOW,
    },
    crown: 'bone_floor',
    groves: 'Winter',
  },
};

/** What a season lays over a kind of ground, or null where it leaves the ground as it is. */
export function battlefieldWash(ground: BattlefieldGroundId, season: FieldSeason): BattlefieldWash | null {
  return SEASONS[season]?.washes[ground] ?? null;
}

/** The picture the crown of a tree built of blocks wears in a season. */
export function battlefieldCrown(season: FieldSeason): TextureId {
  return SEASONS[season]?.crown ?? 'forest';
}

/** The two groves a wood is stood with: of a cell, and of four. */
export interface BattlefieldGroves {
  readonly single: string;
  readonly quad: string;
}

/** The groves of any season that has none of its own. */
const GROVES: BattlefieldGroves = { single: 'grove_single', quad: 'grove_quad' };

/**
 * The groves a wood is stood with in a season: the season's own, `grove_singleAutumn` and
 * `grove_quadAutumn` for one, or the ordinary ones where there are not models of both. Null where
 * there are not models of those either, and the trees are built of blocks.
 */
export function battlefieldGroves(season: FieldSeason, has: (model: string) => boolean): BattlefieldGroves | null {
  const ending = SEASONS[season]?.groves;
  const own = ending && { single: `${GROVES.single}${ending}`, quad: `${GROVES.quad}${ending}` };
  return [own, GROVES].find((groves) => groves && has(groves.single) && has(groves.quad)) ?? null;
}
