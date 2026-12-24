import { CREATURE_TYPES } from '@axe/domain/rules5e/creature-types';
import { SOUGHT_THINGS } from '@axe/domain/rules5e/floor-facts';
import { DEVICE, DEVICE_KINDS } from '@axe/domain/rules5e/gear-names';
import { THIEVES_TOOLS } from '@axe/domain/rules5e/helping';
import { ABILITIES, DAMAGE_KINDS } from '@axe/domain/rules5e/rules-data';
import { SKILLS } from '@axe/domain/rules5e/skills';

/** The goods a spell that makes something out of nothing has a way for each of. */
const GOODS_CREATED = [
  'rope',
  'ladder',
  'pole',
  'chest',
  'barrel',
  'torch',
  'portable-ram',
  'bottle',
  'chain',
  'iron-spikes',
  'crowbar',
];

/** The ways a spell may be cast, under what each of them is a choice of, by the words that are told in. */
const WAYS = {
  suggest: ['leave', 'stop', 'words'],
  moved: ['creature'],
  damage: ['weapon', 'radiant'],
  light: ['wider', 'narrower'],
  lights: ['as-one', 'each'],
  plants: ['plants-burn', 'plants-spared'],
  grows: ['more-fire', 'more-radiant'],
  word: ['approach', 'drop', 'flee', 'grovel', 'halt'],
  curse: ['str', 'dex', 'con', 'int', 'wis', 'cha', 'attacks', 'turns', 'harm'],
  gaze: ['asleep', 'panicked', 'sickened'],
  symbol: ['death', 'discord', 'fear', 'hopelessness', 'insanity', 'pain', 'sleep', 'stunning', 'stored'],
  presence: ['fear', 'awe'],
  state: ['disease', 'blinded', 'deafened', 'paralyzed', 'poisoned'],
  ends: ['charmed', 'petrified', 'curse', 'scores', 'maxHp', 'age'],
  shape: ['straight', 'ring', 'globe', 'panels', 'dome'],
  thickness: ['thick', 'thin'],
  aimed: ['aimed', 'cube'],
  withers: ['creature', 'plant'],
  opens: ['wall', 'floor-20', 'floor-15', 'floor-10', 'floor-5'],
  madeHand: ['fist', 'push', 'grip', 'guard', 'crush', 'haul'],
  prison: ['cage-20', 'cage-15', 'cage-10', 'cage-5', 'box-10', 'box-5'],
  wave: [300, 150, 60].flatMap((long) => [50, 25, 10].map((thick) => `wave-${long}x${thick}`)),
  circle: ['keeps-out', 'keeps-in'],
  illusion: ['image', 'sound'],
  imageSize: ['image-20', 'image-15', 'image-10', 'image-5'],
  element: ['of-air', 'of-earth', 'of-fire', 'of-water'],
  area: ['from-air', 'from-earth', 'from-fire', 'from-water'],
  challenge: ['cr-2', 'cr-1', 'cr-half', 'cr-quarter'],
  vermin: ['centipede', 'spider', 'wasp', 'scorpion'],
  bond: ['burial', 'chaining', 'hedged-prison', 'minimus-containment', 'slumber'],
  bodySize: ['enlarge', 'reduce'],
  stump: ['regrow', 'knit'],
  dead: ['raise', 'renew'],
  gate: ['opens', 'names'],
  spirit: ['celestial', 'fey', 'fiend'],
  water: ['flood', 'part', 'redirect', 'whirlpool'],
  source: ['held', 'point', 'laid'],
  flame: ['warm', 'chill'],
  change: ['aquatic', 'appearance', 'claws', 'horns', 'hooves'],
  staffForm: ['staff', 'pole', 'rod'],
  use: ['hurl', 'hold', 'release', 'dismiss'],
  minds: ['read', 'sense', 'probe'],
  sought: [...SOUGHT_THINGS, ...CREATURE_TYPES].map((one) => `seek-${one}`),
  purpose: [
    'alone',
    'together',
    'go',
    'banish',
    'return',
    'astral',
    'from-astral',
    'recall',
    'hallow',
    'tunnel',
    'seal',
    'rain',
    'dry',
    'vessel',
  ],
  told: ['mental', 'audible'],
  talks: ['plants-ask', 'plants-part', 'plants-tangle'],
  terrain: ['terrain-hard', 'terrain-easy', 'terrain-looks'],
  wide: ['growth-100', 'growth-60', 'growth-30', 'growth-15', 'enrich'],
  warding: ['sanctum-whole', 'sanctum-open'],
  hallowing: [
    'courage',
    'darkness',
    'daylight',
    'rest',
    'interference',
    'fear',
    'guard',
    'silence',
    'tongues',
    'bane',
  ].map((one) => `hallow-${one}`),
  drawing: ['antipathy', 'sympathy'],
  masked: [...CREATURE_TYPES, 'object'],
  sky: ['falls', 'heat', 'wind'].flatMap((side) => [`sky-${side}-up`, `sky-${side}-down`]),
  made: [...GOODS_CREATED, 'else'].map((one) => `creation-${one}`),
  earthwork: ['earth-trench', 'earth-wall', 'earth-level', 'earth-else'],
  wished: [
    'wish-health',
    ...DAMAGE_KINDS.map((kind) => `wish-resist-${kind}`),
    'wish-object',
    'wish-immunity',
    'wish-redo',
    'wish-learning',
    'wish-else',
  ],
  wonder: ['booming-voice', 'small-wonder'],
  focus: ['focused', 'unfocused'],
  mastery: ['push', 'sap', 'slow', 'vex', 'graze', 'topple', 'cleave', 'nick'],
  globe: ['globe-fired', 'globe-kept'],
  hit: ['topple', 'push-15', 'push-10', 'push-5', 'addle', 'strike'],
  disease: ['blinding-sickness', 'filth-fever', 'flesh-rot', 'mindfire', 'seizure', 'slimy-doom'],
  form: ['true', 'humanoid', 'small-humanoid', 'giant', 'hybrid', 'bear', 'boar', 'rat', 'tiger', 'wolf'].concat([
    'raven',
    'spider',
    'bat',
    'mist',
    'centipede',
    'toad',
    'thing',
    'small-thing',
  ]),
  device: DEVICE_KINDS['5.1'].concat(DEVICE_KINDS['5.2.1']).map((one) => `${DEVICE}${one}`),
  turning: ['into-creature', 'into-thing', 'out-of-thing'],
  ability: ABILITIES,
  skill: [...Object.keys(SKILLS), THIEVES_TOOLS],
  kind: DAMAGE_KINDS,
} as const;

/** What some ways a spell may be cast are a choice of, which the first of them that belongs to one tells. */
export type WayHead = keyof typeof WAYS;

/**
 * What the ways given are a choice of, or nothing where none of them is known: that the most of them belong to, and of
 * several of those the one with the fewest besides.
 */
export function wayHeadOf(ways: readonly (string | undefined)[]): WayHead | null {
  const knownBy = (head: WayHead): number => ways.filter((way) => WAYS[head].some((one) => one === way)).length;
  const [best] = (Object.keys(WAYS) as WayHead[])
    .filter((head) => knownBy(head) > 0)
    .sort((a, b) => knownBy(b) - knownBy(a) || WAYS[a].length - WAYS[b].length);
  return best ?? null;
}
