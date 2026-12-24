import { clamp } from '@axe/core/util/clamp';
/**
 * The kinds of effect laid over the board and left there.
 *
 * Unlike an effect that fires, it never ends, so only its strength and its colour are set from outside.
 * One kind serves both the whole map and a marked-off area, but the sky and the ground are drawn apart.
 */
export type AmbienceKind =
  | 'fog'
  | 'rain'
  | 'snow'
  | 'ash'
  | 'ember'
  | 'sand'
  | 'storm'
  | 'miasma'
  | 'bloom'
  | 'swamp'
  | 'vent'
  | 'lava'
  | 'blaze'
  | 'frost'
  | 'water'
  | 'underwater'
  | 'blizzard'
  | 'hail'
  | 'diamonddust'
  | 'lowmist'
  | 'gloom'
  | 'gale'
  | 'petals'
  | 'leaves'
  | 'feathers'
  | 'confetti'
  | 'butterflies'
  | 'soapbubbles'
  | 'clouds'
  | 'sunbeams'
  | 'fireflies'
  | 'rainbow'
  | 'aurora'
  | 'meteors'
  | 'firerain'
  | 'signs'
  | 'smoke'
  | 'oil'
  | 'blood'
  | 'quicksand'
  | 'whirlwind'
  | 'briar'
  | 'web'
  | 'grass'
  | 'flowers'
  | 'mushrooms'
  | 'insects'
  | 'circle'
  | 'barrier'
  | 'holy'
  | 'shadowpool'
  | 'wisps'
  | 'rift'
  | 'crystal'
  | 'electric'
  | 'hologram'
  | 'spikes';

/** What the kinds over the whole map are told apart into where one is chosen. */
export const SKY_AMBIENCE_GROUPS = ['fall', 'air', 'flutter', 'sky', 'otherworld'] as const;

export type SkyAmbienceGroup = (typeof SKY_AMBIENCE_GROUPS)[number];

/**
 * The kinds over the whole map, in the groups they are chosen from: rain and snow, fog and wind, what
 * flutters about, light and the sky, and fire and other worlds.
 */
export const SKY_AMBIENCE_KINDS_BY_GROUP: Readonly<Record<SkyAmbienceGroup, readonly AmbienceKind[]>> = {
  fall: ['rain', 'storm', 'snow', 'blizzard', 'hail', 'diamonddust'],
  air: ['fog', 'lowmist', 'miasma', 'gloom', 'sand', 'gale'],
  flutter: ['petals', 'leaves', 'feathers', 'confetti', 'butterflies', 'soapbubbles'],
  sky: ['clouds', 'sunbeams', 'bloom', 'fireflies', 'rainbow', 'aurora', 'meteors'],
  otherworld: ['ember', 'ash', 'firerain', 'signs', 'underwater'],
};

/** The kinds over the whole map: what falls from the sky and what fills the air. */
export const SKY_AMBIENCE_KINDS: readonly AmbienceKind[] = SKY_AMBIENCE_GROUPS.flatMap(
  (group) => SKY_AMBIENCE_KINDS_BY_GROUP[group]
);

/** What the kinds laid over a marked-off area are told apart into where one is chosen. */
export const GROUND_AMBIENCE_GROUPS = ['fire', 'liquid', 'haze', 'growth', 'magic', 'device'] as const;

export type GroundAmbienceGroup = (typeof GROUND_AMBIENCE_GROUPS)[number];

/**
 * The kinds laid over a marked-off area, which cling to the ground, in the groups they are chosen from:
 * fire and smoke, water and what else is spilt, haze and wind, what grows and lives, magic, and devices.
 */
export const GROUND_AMBIENCE_KINDS_BY_GROUP: Readonly<Record<GroundAmbienceGroup, readonly AmbienceKind[]>> = {
  fire: ['blaze', 'lava', 'vent', 'smoke'],
  liquid: ['water', 'swamp', 'oil', 'blood', 'quicksand', 'frost'],
  haze: ['fog', 'miasma', 'whirlwind'],
  growth: ['briar', 'web', 'grass', 'flowers', 'mushrooms', 'insects', 'bloom'],
  magic: ['circle', 'barrier', 'holy', 'shadowpool', 'wisps', 'rift', 'crystal'],
  device: ['electric', 'hologram', 'spikes'],
};

/** The kinds laid over a marked-off area. */
export const GROUND_AMBIENCE_KINDS: readonly AmbienceKind[] = GROUND_AMBIENCE_GROUPS.flatMap(
  (group) => GROUND_AMBIENCE_KINDS_BY_GROUP[group]
);

export interface AmbiencePalette {
  /** The colour of the particles and the light. */
  primary: string;
  /** The colour of the shadow it casts on the ground. */
  secondary: string;
}

const PALETTES: Record<AmbienceKind, AmbiencePalette> = {
  fog: { primary: '#dce6f0', secondary: '#8c9bad' },
  rain: { primary: '#bcd8f0', secondary: '#3d5a78' },
  storm: { primary: '#cfe2f5', secondary: '#1d2a3a' },
  snow: { primary: '#ffffff', secondary: '#b9cfe4' },
  ash: { primary: '#b9b3ab', secondary: '#4a453f' },
  ember: { primary: '#ffb457', secondary: '#ff5a24' },
  sand: { primary: '#e2c48c', secondary: '#8a6a3c' },
  miasma: { primary: '#a86ecf', secondary: '#3d1f52' },
  bloom: { primary: '#9ff0d0', secondary: '#2f7d63' },
  swamp: { primary: '#8fd14f', secondary: '#2f4a1e' },
  vent: { primary: '#e8f0f4', secondary: '#7d8f99' },
  lava: { primary: '#ff8a33', secondary: '#8a1f08' },
  blaze: { primary: '#ffb02e', secondary: '#5c1a00' },
  frost: { primary: '#cfeaff', secondary: '#4b7fa8' },
  water: { primary: '#5ec4e8', secondary: '#0f4f70' },
  underwater: { primary: '#c8f0ff', secondary: '#06354f' },
  blizzard: { primary: '#ffffff', secondary: '#c9d9ec' },
  hail: { primary: '#f3faff', secondary: '#6f8aa3' },
  diamonddust: { primary: '#e3f2ff', secondary: '#7ea6c9' },
  lowmist: { primary: '#f2f7fb', secondary: '#8c9bad' },
  gloom: { primary: '#2c2140', secondary: '#040207' },
  gale: { primary: '#e9dfc4', secondary: '#7d8f6a' },
  petals: { primary: '#ffc4d6', secondary: '#c86a8c' },
  leaves: { primary: '#d9762b', secondary: '#6b3417' },
  feathers: { primary: '#ffffff', secondary: '#a9b6d6' },
  confetti: { primary: '#ff4f6d', secondary: '#3fc8ff' },
  butterflies: { primary: '#4aa8ff', secondary: '#1c1420' },
  soapbubbles: { primary: '#d8f4ff', secondary: '#8f6bff' },
  clouds: { primary: '#cfd8e2', secondary: '#0b1220' },
  sunbeams: { primary: '#ffe7a6', secondary: '#04120a' },
  fireflies: { primary: '#8dff3a', secondary: '#16240f' },
  rainbow: { primary: '#ffffff', secondary: '#a9d2f2' },
  aurora: { primary: '#39ffa0', secondary: '#b45cff' },
  meteors: { primary: '#cfe0ff', secondary: '#1b2350' },
  firerain: { primary: '#ff7a18', secondary: '#5a1a08' },
  signs: { primary: '#2bff9e', secondary: '#06281a' },
  smoke: { primary: '#b3b7bc', secondary: '#42464c' },
  oil: { primary: '#4a4458', secondary: '#07080b' },
  blood: { primary: '#a8141a', secondary: '#2a0103' },
  quicksand: { primary: '#efd090', secondary: '#4a3114' },
  whirlwind: { primary: '#f4eeda', secondary: '#8f8468' },
  briar: { primary: '#8a6a3a', secondary: '#1d1a10' },
  web: { primary: '#f2f4f7', secondary: '#8c9196' },
  grass: { primary: '#7fb03a', secondary: '#1d3a12' },
  flowers: { primary: '#ff8fb8', secondary: '#24451a' },
  mushrooms: { primary: '#b98a52', secondary: '#2a1d12' },
  insects: { primary: '#6b6552', secondary: '#0c0a06' },
  circle: { primary: '#9cc6ff', secondary: '#1c3a80' },
  barrier: { primary: '#8fd0ff', secondary: '#1f4f8a' },
  holy: { primary: '#ffe9a8', secondary: '#a8812a' },
  shadowpool: { primary: '#5b2aa6', secondary: '#030107' },
  wisps: { primary: '#6fd6ff', secondary: '#0a1430' },
  rift: { primary: '#c05cff', secondary: '#05010f' },
  crystal: { primary: '#b48cff', secondary: '#1a1430' },
  electric: { primary: '#7fa8ff', secondary: '#0a1230' },
  hologram: { primary: '#6fe0ff', secondary: '#063a52' },
  spikes: { primary: '#9aa0a8', secondary: '#0b0b0d' },
};

const AMBIENCE_KIND_SET = new Set<string>(Object.keys(PALETTES));

export const DEFAULT_AMBIENCE_DENSITY = 0.6;

/** Whether a value names one of the known ambience kinds. */
export function isAmbienceKind(value: unknown): value is AmbienceKind {
  return typeof value === 'string' && AMBIENCE_KIND_SET.has(value);
}

/** The value as an ambience kind, or the fallback (fog unless given) for anything unknown, such as saved data. */
export function ambienceKindOf(value: unknown, fallback: AmbienceKind = 'fog'): AmbienceKind {
  return isAmbienceKind(value) ? value : fallback;
}

/** The kind's own particle and shadow colours, used wherever no colour has been chosen. */
export function ambiencePalette(kind: AmbienceKind): AmbiencePalette {
  return PALETTES[kind];
}

/** The colour given. Empty for the colour of the kind. */
export function ambienceColorOf(kind: AmbienceKind, color: string): string {
  const trimmed = typeof color === 'string' ? color.trim() : '';
  return trimmed.length > 0 ? trimmed : PALETTES[kind].primary;
}

/** The density kept between 0 and 1; a value that is not a number reads as the default density. */
export function ambienceDensityOf(value: number): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_AMBIENCE_DENSITY;
  return clamp(numeric, 0, 1);
}
