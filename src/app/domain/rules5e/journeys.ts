import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Beat, Fighter, RollShown } from '@axe/domain/rules5e/battle';
import { speedOf } from '@axe/domain/rules5e/conditions';
import { drinkOf, PINTS_A_GALLON } from '@axe/domain/rules5e/fare';
import { giveGoods } from '@axe/domain/rules5e/gear-held';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { mountOf, thoseOn } from '@axe/domain/rules5e/mounted';
import { hasBack } from '@axe/domain/rules5e/riding';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import {
  LADEN_FEET_A_MINUTE,
  MILES_A_DAY,
  MILES_AN_HOUR,
  noticingAt,
  paceKept,
  TRAVEL_PACES,
  type TravelPace,
} from '@axe/domain/rules5e/travel-pace';

/**
 * A party that travels over land for some hours: how fast it can over each kind of country, what it covers, and what
 * finding the way and something to eat there takes. The newer rules have a table for that; the older go by the same
 * figures for finding things, as they leave those to the game master.
 */

/** The kinds of country there are to travel over. */
export const COUNTRIES = [
  'grassland',
  'forest',
  'hill',
  'mountain',
  'swamp',
  'desert',
  'coast',
  'arctic',
  'underdark',
  'urban',
] as const;
export type Country = (typeof COUNTRIES)[number];

/** What a kind of country is to those who travel over it. */
interface CountrySheet {
  /** The fastest anybody goes there by the newer rules; without skis, where ice and snow are. */
  readonly most: TravelPace;
  /** What a check to find something to eat and drink there has to come to, and one to find the way. */
  readonly forage: number;
  readonly navigate: number;
  /** Whether it is hard going by the older rules, which halves what is covered. */
  readonly rough?: true;
}

const SHEETS: Readonly<Record<Country, CountrySheet>> = {
  grassland: { most: 'fast', forage: 15, navigate: 5 },
  forest: { most: 'plain', forage: 10, navigate: 15, rough: true },
  hill: { most: 'plain', forage: 15, navigate: 10 },
  mountain: { most: 'slow', forage: 20, navigate: 15, rough: true },
  swamp: { most: 'slow', forage: 10, navigate: 15, rough: true },
  desert: { most: 'plain', forage: 20, navigate: 10 },
  coast: { most: 'plain', forage: 10, navigate: 5 },
  arctic: { most: 'plain', forage: 20, navigate: 10, rough: true },
  underdark: { most: 'plain', forage: 20, navigate: 10 },
  urban: { most: 'plain', forage: 20, navigate: 15 },
};

/** What somebody sees to as the party travels, besides keeping an eye out. */
export const ERRANDS = ['navigate', 'forage'] as const;
export type Errand = (typeof ERRANDS)[number];

/** What each of them goes by as a check. */
export const FINDING_THE_WAY: HouseName = 'finding-the-way';
export const FORAGING: HouseName = 'foraging';

/** What the mounts are left with that were ridden at a gallop, till they have had a rest. */
export const GALLOPED: HouseName = 'galloped';

/**
 * A journey the party is to go on: over what country, for how many hours, whether there is a good road, and whether
 * those who ride have their mounts gallop as they set out.
 */
export interface Journey {
  readonly country: Country;
  readonly hours: number;
  readonly road?: boolean;
  readonly gallop?: boolean;
}

/** The hours of a day of travel. */
const DAY = 8;
const FEET_A_MILE = 5280;
const RATIONS = 'rations';

/** The spell whose steed goes at a speed of its own over land, and the miles of that in an hour, by either book. */
const PHANTOM = 'phantom-steed';
const PHANTOM_MILES = 13;
const PHANTOM_MILES_OLDER = 10;
const ROUNDS_AN_HOUR = 600;

/** Whether some country is that somebody knows well, by the older book. */
export function isAtHomeIn({ creature }: Pick<Fighter, 'creature'>, country: Country): boolean {
  return creature.traits?.some(({ roams = [] }) => roams.includes(country)) === true;
}

/** How fast a party goes over some country that chose to go so fast; no slower for it where all of them fly. */
export function paceOver(
  battle: Battle,
  party: readonly Fighter[],
  chosen: TravelPace,
  { country, road }: Pick<Journey, 'country' | 'road'>
): TravelPace {
  const kept = paceKept(battle, chosen);
  if (battle.edition === '5.1' || flownAt(battle, party) > 0) return kept;
  const most = TRAVEL_PACES.indexOf(SHEETS[country].most) + (road ? 1 : 0);
  return TRAVEL_PACES[Math.min(TRAVEL_PACES.indexOf(kept), most)];
}

/** Those a party gets on by: what each rides, or itself where it goes on its own feet, or wings. */
export function legsOf(battle: Battle, party: readonly Fighter[]): Fighter[] {
  return [...new Set(party.map((one) => mountOf(battle, one) ?? one))];
}

/** How many miles an hour a party goes that flies, all of it, by the newer rules; none for any other. */
function flownAt(battle: Battle, party: readonly Fighter[]): number {
  if (battle.edition === '5.1' || party.length < 1) return 0;
  return Math.min(...legsOf(battle, party).map((one) => speedOf(battle, one, 'fly'))) / 10;
}

/** How much of an hour is left to a steed a spell has made for no longer than that; undefined for any other creature. */
function phantomFor({ effects }: Fighter): number | undefined {
  const bound = effects.find(({ binds, name }) => binds === true && name === PHANTOM);
  return bound && (bound.isFading ? 0 : Math.min(1, (bound.turns ?? 0) / ROUNDS_AN_HOUR));
}

/**
 * Whether a party may have its mounts gallop for an hour: `may` where each of it rides, any animal with nobody on it
 * keeping up; `tired` where some of the animals have not rested since they last did (see {@link gallop}); null where
 * some go on their own feet, nobody rides, or all of them fly.
 */
export function gallopOf(battle: Battle, party: readonly Fighter[]): 'may' | 'tired' | null {
  const legs = legsOf(battle, party);
  const isRidden = (one: Fighter): boolean => thoseOn(battle, one).length > 0;
  if (flownAt(battle, party) > 0) return null;
  if (!legs.some(isRidden) || !legs.every((one) => isRidden(one) || hasBack(one.creature))) return null;
  return legs.some(({ effects }) => effects.some(({ name }) => name === GALLOPED)) ? 'tired' : 'may';
}

/** Leaves the mounts of a party as they are after an hour's gallop, and answers them; a steed of a spell tires of none. */
export function gallop(battle: Battle, party: readonly Fighter[]): Fighter[] {
  const tired = legsOf(battle, party).filter((one) => phantomFor(one) === undefined);
  for (const { id, effects } of tired) effects.push({ name: GALLOPED, from: id, until: 'shortRest' });
  return tired;
}

/**
 * How many miles a party gets on in the first hour of its way: as many as the slowest of what bears it does. By the
 * older book a gallop covers twice what a fast pace does, by the newer twice what the pace they go at does.
 */
function milesAtFirst(battle: Battle, party: readonly Fighter[], pace: TravelPace, isGalloping: boolean): number {
  const plain = MILES_AN_HOUR[pace];
  const galloped = 2 * (battle.edition === '5.1' ? MILES_AN_HOUR.fast : plain);
  const phantom = battle.edition === '5.1' && pace !== 'fast' ? PHANTOM_MILES_OLDER : PHANTOM_MILES;
  const milesOf = (one: Fighter): number => {
    const share = phantomFor(one);
    if (share !== undefined) return share * phantom + (1 - share) * plain;
    return isGalloping ? galloped : plain;
  };
  return Math.min(...legsOf(battle, party).map(milesOf));
}

/**
 * How many miles a party goes in so many hours at a pace over some country: to the tenth of one where it has more to
 * carry than it can, and hardly gets on at all.
 */
export function milesIn(
  battle: Battle,
  party: readonly Fighter[],
  pace: TravelPace,
  { country, hours, road, gallop: isGalloping = false }: Journey,
  isLaden = false
): number {
  if (isLaden) return Math.floor((hours * 60 * LADEN_FEET_A_MINUTE * 10) / FEET_A_MILE) / 10;
  const flown = flownAt(battle, party) * hours;
  if (flown > 0) return Math.floor(pace === 'fast' ? (flown * 4) / 3 : pace === 'slow' ? (flown * 2) / 3 : flown);
  const days = Math.floor(hours / DAY);
  const more = party.length > 0 ? milesAtFirst(battle, party, pace, isGalloping) - MILES_AN_HOUR[pace] : 0;
  const miles = Math.floor(days * MILES_A_DAY[pace] + (hours % DAY) * MILES_AN_HOUR[pace] + more);
  const isHard = battle.edition === '5.1' && !road && SHEETS[country].rough;
  return isHard && !party.some((one) => isAtHomeIn(one, country)) ? miles / 2 : miles;
}

/**
 * Has whoever finds the way for a party do so, and answers whether the party gets where it was going. On a road nobody
 * has to, and one at home in the country never goes astray.
 */
export function findWay(
  battle: Battle,
  party: readonly Fighter[],
  guide: Fighter | undefined,
  pace: TravelPace,
  { country, road }: Journey,
  draw: Draw
): { readonly beats: Beat[]; readonly isLost: boolean } {
  if (road || party.some((one) => isAtHomeIn(one, country))) return { beats: [], isLost: false };
  if (!guide) return { beats: [], isLost: false };
  const tried = tryInWild(battle, guide, FINDING_THE_WAY, SHEETS[country].navigate, { pace, country }, draw);
  return { beats: [{ is: 'travels', who: guide.id, name: FINDING_THE_WAY, ...tried }], isLost: !tried.made };
}

/**
 * Has somebody look for something to eat and to drink on the way: with its check made it finds what one of the party
 * needs in a day, twice as much to eat where it is at home in the country.
 */
export function forage(battle: Battle, who: Fighter, pace: TravelPace, { country }: Journey, draw: Draw): Beat[] {
  const tried = tryInWild(battle, who, FORAGING, SHEETS[country].forage, { pace, country }, draw);
  const beat = { is: 'travels', who: who.id, name: FORAGING, ...tried } as const;
  if (!tried.made) return [beat];
  const food = isAtHomeIn(who, country) ? 2 : 1;
  giveGoods(battle, RATIONS, food);
  drinkOf(battle, PINTS_A_GALLON);
  return [{ ...beat, food }];
}

/** Has somebody make a check of how it gets on in the wild, as the pace and the country it knows bear on that. */
function tryInWild(
  battle: Battle,
  who: Fighter,
  name: HouseName,
  dc: number,
  { pace, country }: { readonly pace: TravelPace; readonly country: Country },
  draw: Draw
): { readonly dc: number; readonly roll: RollShown; readonly made: boolean } {
  const { better, worse } = noticingAt(battle.edition, pace);
  const about = isAtHomeIn(who, country) ? (['favoredTerrain'] as const) : [];
  const roll = rollCheck(battle, who, { ability: 'wis', skill: 'survival', dc, name, better, worse, about }, draw);
  return { dc, roll, made: roll.total >= dc };
}

/** Whether something read is a journey a party can go on. */
export function isJourney({ country, hours }: Record<string, unknown>): boolean {
  return COUNTRIES.some((one) => one === country) && typeof hours === 'number' && hours > 0;
}
