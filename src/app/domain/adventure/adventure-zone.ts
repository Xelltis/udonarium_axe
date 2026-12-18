import type { CreatureType } from '@axe/domain/rules5e/rules-data';
import type { DungeonAtmosphereId } from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';

/** The places an adventure goes down through, the shallowest first. */
export const ADVENTURE_ZONE_IDS = ['cathedral', 'catacombs', 'caverns'] as const;
export type AdventureZoneId = (typeof ADVENTURE_ZONE_IDS)[number];

/** One of the places an adventure goes down through: how deep it lies, how it is built, and who haunts it. */
export interface AdventureZone {
  readonly id: AdventureZoneId;
  /** The first and the last of its floors, counted from the top of the whole. */
  readonly floors: readonly [number, number];
  readonly atmosphere: DungeonAtmosphereId;
  /** The colour of what lies over the ground nobody has been to. */
  readonly fog: string;
  /** The kinds of creature met in it. */
  readonly types: readonly CreatureType[];
  /** The whole words of a creature's id, or its tags, that let it in though its kind does not. */
  readonly also: readonly string[];
}

const ZONES: readonly AdventureZone[] = [
  {
    id: 'cathedral',
    floors: [1, 4],
    atmosphere: 'cathedral',
    fog: '#08080b',
    types: ['undead'],
    also: [
      'goblinoid',
      'kobold',
      'bandit',
      'cult',
      'cultist',
      'acolyte',
      'priest',
      'gargoyle',
      'rat',
      'rats',
      'wererat',
      'bat',
      'bats',
      'spider',
      'centipede',
    ],
  },
  {
    id: 'catacombs',
    floors: [5, 8],
    atmosphere: 'ossuary',
    fog: '#070908',
    types: ['undead', 'ooze'],
    also: [
      'cult',
      'cultist',
      'spider',
      'spiders',
      'centipede',
      'scorpion',
      'crawler',
      'rat',
      'rats',
      'wererat',
      'gargoyle',
      'basilisk',
      'medusa',
      'mimic',
      'gibbering-mouther',
      'otyugh',
      'flesh-golem',
      'clay-golem',
      'spirit-naga',
      'mage',
    ],
  },
  {
    id: 'caverns',
    floors: [9, 12],
    atmosphere: 'lavaMine',
    fog: '#0d0604',
    types: [],
    also: [
      'fire',
      'magma',
      'magmin',
      'steam',
      'azer',
      'salamander',
      'earth',
      'xorn',
      'gargoyle',
      'efreeti',
      'red',
      'wyvern',
      'kobold',
      'hell-hound',
      'duergar',
      'cultist',
      'cult',
      'ogre',
      'troll',
      'ettin',
      'hill-giant',
      'stone',
      'minotaur',
      'rust-monster',
      'ankheg',
      'bulette',
      'grick',
      'roper',
      'basilisk',
      'gorgon',
      'chimera',
      'shield-guardian',
      'iron-golem',
      'mimic',
      'bat',
      'bats',
      'spider',
    ],
  },
];

/** The place of an id, or the first of them for one that names none. */
export function adventureZoneOf(id: unknown): AdventureZone {
  return ZONES.find((zone) => zone.id === id) ?? ZONES[0];
}

/** The place a floor lies in, the last of them for one deeper than any. */
export function zoneOfFloor(floor: number): AdventureZone {
  return ZONES.find((zone) => floor <= zone.floors[1]) ?? ZONES[ZONES.length - 1];
}

/** The deepest floor there is. */
export const LAST_FLOOR = ZONES[ZONES.length - 1].floors[1];
