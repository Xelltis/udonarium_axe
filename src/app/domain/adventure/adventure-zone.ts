import type { Land } from '@axe/domain/rules5e/battle-ground';
import type { Clime } from '@axe/domain/rules5e/climate';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import type { DungeonAtmosphereId } from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';

/** The places an adventure goes down through, the shallowest first. */
export const ADVENTURE_ZONE_IDS = ['cathedral', 'catacombs', 'caverns', 'keep'] as const;
export type AdventureZoneId = (typeof ADVENTURE_ZONE_IDS)[number];

/** One of the places an adventure goes down through: how deep it lies, how it is built, and who haunts it. */
export interface AdventureZone {
  readonly id: AdventureZoneId;
  /** The first and the last of its floors, counted from the top of the whole. */
  readonly floors: readonly [number, number];
  readonly atmosphere: DungeonAtmosphereId;
  /** The colour of what lies over the ground nobody has been to. */
  readonly fog: string;
  /** The kind of land it is, where some creatures blend into it. */
  readonly land?: Land;
  /** What it is like for whoever is not at home in it, where it is any harder on them than others are. */
  readonly clime?: Clime;
  /** The kinds of creature met in it. */
  readonly types: readonly CreatureType[];
  /**
   * A creature's whole id, whole words of it, or its tags, that let it in though its kind does not, each of
   * them something a party can meet as the strongest of a band.
   */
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
      'centipede',
      'scorpion',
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
      'mage',
    ],
  },
  {
    id: 'caverns',
    floors: [9, 12],
    atmosphere: 'lavaMine',
    land: 'rocky',
    clime: { heat: true },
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
      'mimic',
      'bat',
      'bats',
      'spider',
    ],
  },
  {
    id: 'keep',
    floors: [13, 16],
    atmosphere: 'abyssKeep',
    fog: '#0c0406',
    types: ['fiend'],
    also: [
      'chromatic',
      'red',
      'blue',
      'white',
      'green-dragon-wyrmling',
      'black-dragon-wyrmling',
      'young-black-dragon',
      'half-dragon',
      'wyvern',
      'kobold',
      'cultist',
      'cult',
      'gargoyle',
      'shadow',
      'ogre',
      'oni',
      'death-dog',
      'mage',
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
