import type { RunWish } from '@axe/application/adventure/adventure-begin.service';
import { MAP_SEED_LIMIT } from '@axe/application/tabletop/map-generation/map-settings';
import { seedOf } from '@axe/core/util/seeded-random';
import { ADVENTURE_ZONE_IDS, type AdventureZoneId, adventureZoneOf } from '@axe/domain/adventure/adventure-zone';
import type { HeroKey } from '@axe/domain/adventure/rules-key';
import type { ReadyHero } from '@axe/domain/adventure/run-began';
import { DEFAULT_RUN_OPTIONS, readRunGrade, readRunOptions, type RunOptions } from '@axe/domain/adventure/run-records';
import { ADVENTURER_ROLES, type AdventurerRole, MOST_LEVEL } from '@axe/domain/rules5e/adventurers';
import { asPicks, type ClassPicks } from '@axe/domain/rules5e/class-choices';
import type { EncounterGrade } from '@axe/domain/rules5e/encounter-grades';
import { asRulesEdition, RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';

/** The most who may go down together. */
export const MOST_HEROES = 6;

/** How many of each kind of adventurer go down. */
export type PartyDraft = Readonly<Record<AdventurerRole, number>>;

/** What somebody is about to begin an adventure with, kept between one adventure and the next. */
export interface RunDraft {
  readonly zone: AdventureZoneId;
  readonly floor: number;
  readonly grade: EncounterGrade;
  readonly edition: RulesEdition;
  /** The level every one of the party begins at. */
  readonly level: number;
  readonly party: PartyDraft;
  /** What was chosen for each of the ready adventurers, where anything was (see `chosenBy`). */
  readonly picks: Readonly<Record<string, ClassPicks>>;
  /** The characters of somebody's own that go down with them, by their identifiers. */
  readonly own: readonly string[];
  readonly options: RunOptions;
}

export const DEFAULT_RUN_DRAFT: RunDraft = {
  zone: ADVENTURE_ZONE_IDS[0],
  floor: adventureZoneOf(ADVENTURE_ZONE_IDS[0]).floors[0],
  grade: 'moderate',
  edition: asRulesEdition(''),
  level: 1,
  party: {
    fighter: 1,
    cleric: 1,
    rogue: 1,
    wizard: 1,
    barbarian: 0,
    bard: 0,
    druid: 0,
    monk: 0,
    paladin: 0,
    ranger: 0,
    sorcerer: 0,
    warlock: 0,
  },
  picks: {},
  own: [],
  options: DEFAULT_RUN_OPTIONS,
};

/**
 * Reads what was kept of the last one, each that is missing or makes no sense as it comes. The characters of
 * somebody's own it names are those that are still here, as `isHere` says.
 */
export function readRunDraft(
  raw: string | null | undefined,
  isHere: (identifier: string) => boolean = () => false
): RunDraft {
  const read = parsed(raw);
  const kept = Array.isArray(read['own']) ? read['own'] : [];
  const named = kept.filter((one): one is string => typeof one === 'string' && isHere(one));
  const own = [...new Set(named)].slice(0, MOST_HEROES);
  const zone = adventureZoneOf(read['zone']);
  const [first, last] = zone.floors;
  return {
    zone: zone.id,
    floor: whole(read['floor'], first, last, first),
    grade: readRunGrade(read['grade']),
    edition: asRulesEdition(read['edition']),
    level: whole(read['level'], 1, MOST_LEVEL, DEFAULT_RUN_DRAFT.level),
    party: readParty(read['party'], own.length),
    picks: readChosen(read['picks']),
    own,
    options: readRunOptions(JSON.stringify(read['options'] ?? null)),
  };
}

/** A seed drawn at random, of those a map may be made by. */
export function anySeed(): number {
  return Math.floor(Math.random() * MAP_SEED_LIMIT);
}

/** How many go down in all. */
export function heroCountOf({ party, own }: Pick<RunDraft, 'party' | 'own'>): number {
  return readyCountOf(party) + own.length;
}

function readyCountOf(party: PartyDraft): number {
  return ADVENTURER_ROLES.reduce((sum, role) => sum + party[role], 0);
}

/** A party with one more or one fewer of a kind, as it was where it would be left with nobody or too many. */
export function withHeroes(draft: RunDraft, role: AdventurerRole, change: 1 | -1): RunDraft {
  const party = { ...draft.party, [role]: draft.party[role] + change };
  return party[role] < 0 ? draft : withinBounds(draft, { ...draft, party });
}

/**
 * A party with a character of somebody's own brought along, or left behind again. Where there is no room for
 * one more, one of the ready adventurers stays behind for them, of the kind there are the most of; and the
 * last to go is not left behind.
 */
export function withOwn(draft: RunDraft, identifier: string, comes: boolean): RunDraft {
  const others = draft.own.filter((one) => one !== identifier);
  const next = { ...draft, own: comes ? [...others, identifier] : others };
  if (heroCountOf(next) <= MOST_HEROES) return withinBounds(draft, next);
  const most = [...ADVENTURER_ROLES].sort((a, b) => draft.party[b] - draft.party[a])[0];
  return withHeroes(next, most, -1) === next ? draft : withHeroes(next, most, -1);
}

function withinBounds(draft: RunDraft, next: RunDraft): RunDraft {
  const count = heroCountOf(next);
  return count < 1 || count > MOST_HEROES ? draft : next;
}

/** One of the ready adventurers who go down: which one of its calling it is, from the first. */
export interface HeroPlace {
  readonly role: AdventurerRole;
  readonly number: number;
}

/** The ready adventurers who go down, calling by calling. */
export function readyOf({ party }: Pick<RunDraft, 'party'>): HeroPlace[] {
  return ADVENTURER_ROLES.flatMap((role) => Array.from({ length: party[role] }, (_, at) => ({ role, number: at + 1 })));
}

/** The key what was chosen for one of them is kept under: there are others to choose in each edition. */
function pickedBy(edition: RulesEdition, { role, number }: HeroPlace): string {
  return `${edition}/${role}/${number}`;
}

/** What was chosen for one of them, by the names of the choices, at whatever level it comes to them. */
export function chosenBy({ edition, picks }: Pick<RunDraft, 'edition' | 'picks'>, place: HeroPlace): ClassPicks {
  return picks[pickedBy(edition, place)] ?? {};
}

/** The same with something else chosen for one of them, or left to chance again where nothing is told of it. */
export function withPick(draft: RunDraft, place: HeroPlace, id: string, option: string | undefined): RunDraft {
  const { edition, picks } = draft;
  const key = pickedBy(edition, place);
  const { [id]: _was, ...others } = chosenBy(draft, place);
  const chosen = option === undefined ? others : { ...others, [id]: option };
  const { [key]: _gone, ...rest } = picks;
  return { ...draft, picks: Object.keys(chosen).length > 0 ? { ...rest, [key]: chosen } : rest };
}

/**
 * What one of them is by the rules on the adventure a map of a seed makes: that seed draws whatever nobody chose for
 * it, so that it is known who goes down before anybody does.
 */
export function heroKeyOf(
  { edition, level, picks }: Pick<RunDraft, 'edition' | 'level' | 'picks'>,
  place: HeroPlace,
  seed: number
): HeroKey {
  const chosen = picks[pickedBy(edition, place)];
  const drawn = (seedOf(`${seed}/${place.role}/${place.number}`) >>> 0).toString(36);
  return { edition, role: place.role, level, seed: drawn, ...(chosen ? { picks: chosen } : {}) };
}

/** What an adventure is begun with, off what was chosen for it. */
export function wishOf(draft: RunDraft, seed: number): RunWish {
  const { level: _level, party: _party, picks: _picks, ...chosen } = draft;
  const heroes = readyOf(draft).map((place): ReadyHero => {
    const { edition: _edition, ...hero } = heroKeyOf(draft, place, seed);
    return hero;
  });
  return { ...chosen, seed, heroes };
}

function readChosen(raw: unknown): Record<string, ClassPicks> {
  if (!raw || typeof raw !== 'object') return {};
  const read = raw as Record<string, unknown>;
  const places = ADVENTURER_ROLES.flatMap((role) =>
    Array.from({ length: MOST_HEROES }, (_, at) => ({ role, number: at + 1 }))
  );
  const all = RULES_EDITIONS.flatMap((edition) => places.map((place) => pickedBy(edition, place)));
  return Object.fromEntries(
    all.flatMap((key) => {
      const picks = asPicks(read[key]);
      return picks === undefined ? [] : [[key, picks]];
    })
  );
}

function readParty(raw: unknown, others: number): PartyDraft {
  if (!raw || typeof raw !== 'object') return DEFAULT_RUN_DRAFT.party;
  const read = raw as Record<string, unknown>;
  const party = { ...DEFAULT_RUN_DRAFT.party };
  for (const role of ADVENTURER_ROLES) party[role] = whole(read[role], 0, MOST_HEROES, 0);
  const count = readyCountOf(party) + others;
  return count < 1 || count > MOST_HEROES ? DEFAULT_RUN_DRAFT.party : party;
}

function whole(raw: unknown, least: number, most: number, otherwise: number): number {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= least && raw <= most ? raw : otherwise;
}

function parsed(raw: string | null | undefined): Record<string, unknown> {
  try {
    const read: unknown = JSON.parse(raw || 'null');
    return read && typeof read === 'object' && !Array.isArray(read) ? (read as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
