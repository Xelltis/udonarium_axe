import {
  BATTLEFIELD_GROUNDS,
  type BattlefieldGroundId,
  type BattlefieldGroundRule,
} from '@axe/domain/tabletop/battlefield/battlefield-ground';

/** What a kind of ground is called where a land makes something else of it than its own name says. */
export const BATTLEFIELD_GROUND_NAMES = [
  'snowPlain',
  'frozenShallows',
  'frozenRiver',
  'frozenLake',
  'desertPlain',
  'scrub',
  'marshPlain',
  'bog',
  'ashPlain',
  'burntForest',
  'lavaCrust',
  'lavaRiver',
  'lavaLake',
] as const;

export type BattlefieldGroundName = BattlefieldGroundId | (typeof BATTLEFIELD_GROUND_NAMES)[number];

/** What a land makes of a kind of ground: whatever of its rule, and of its name, is not as in green country. */
type GroundChange = Partial<BattlefieldGroundRule> & { readonly name?: BattlefieldGroundName };

/** The lands a battlefield may lie in, green country unless asked otherwise. */
export const BATTLEFIELD_CLIMATE_IDS = ['green', 'snow', 'desert', 'marsh', 'volcano'] as const;

export type BattlefieldClimateId = (typeof BATTLEFIELD_CLIMATE_IDS)[number];

/** What each land makes of its ground: ice that bears a piece, lava for water, and each its own colours. */
const CHANGES: Readonly<Record<BattlefieldClimateId, Readonly<Partial<Record<BattlefieldGroundId, GroundChange>>>>> = {
  green: {},
  snow: {
    plain: { name: 'snowPlain', color: '#e4ecf4' },
    road: { color: '#cbb89c' },
    sand: { color: '#e6dfc8' },
    forest: { color: '#7fa394' },
    hill: { color: '#c3cdd8' },
    mountain: { color: '#99a5b3' },
    shallows: { name: 'frozenShallows', extraCost: 1, color: '#d2e8f0' },
    river: { name: 'frozenRiver', extraCost: 1, color: '#a3d0e4' },
    lake: { name: 'frozenLake', extraCost: 1, color: '#bfe0ec' },
    sea: { color: '#4a7f9f' },
  },
  desert: {
    plain: { name: 'desertPlain', color: '#e3c283' },
    road: { color: '#b98d5a' },
    sand: { color: '#f0dfae' },
    forest: { name: 'scrub', color: '#9aa552' },
    hill: { color: '#cfa25f' },
    mountain: { color: '#a9713f' },
    peak: { color: '#7d4c2b' },
  },
  marsh: {
    plain: { name: 'marshPlain', color: '#8a9a57' },
    road: { color: '#a58a62' },
    forest: { color: '#4c6b3a' },
    hill: { color: '#a3a05c' },
    shallows: { color: '#8fa38a' },
    river: { color: '#6b8574' },
    lake: { name: 'bog', color: '#5d7560' },
  },
  volcano: {
    plain: { name: 'ashPlain', color: '#7d746e' },
    road: { color: '#a38f7c' },
    sand: { color: '#8f867c' },
    forest: { name: 'burntForest', color: '#4d423b' },
    hill: { color: '#665b54' },
    mountain: { color: '#4f4642' },
    peak: { color: '#332d2b' },
    shallows: { name: 'lavaCrust', color: '#6b3a2a' },
    river: { name: 'lavaRiver', color: '#e2602a' },
    lake: { name: 'lavaLake', color: '#e2602a' },
  },
};

/** What a kind of ground is to cross in a land, and the colour a plan of the board shows it in. */
export function groundRuleOf(ground: BattlefieldGroundId, climate: BattlefieldClimateId): BattlefieldGroundRule {
  const { extraCost, barred, color } = { ...BATTLEFIELD_GROUNDS[ground], ...CHANGES[climate][ground] };
  return { extraCost, barred, color };
}

/** What a kind of ground is called in a land. */
export function groundNameOf(ground: BattlefieldGroundId, climate: BattlefieldClimateId): BattlefieldGroundName {
  return CHANGES[climate][ground]?.name ?? ground;
}
