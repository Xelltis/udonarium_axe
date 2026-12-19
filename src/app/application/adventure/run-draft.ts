import type { RunWish } from '@axe/application/adventure/adventure-begin.service';
import { MAP_SEED_LIMIT } from '@axe/application/tabletop/map-generation/map-settings';
import { ADVENTURE_ZONE_IDS, type AdventureZoneId, adventureZoneOf } from '@axe/domain/adventure/adventure-zone';
import type { ReadyHero } from '@axe/domain/adventure/run-began';
import { DEFAULT_RUN_OPTIONS, readRunGrade, readRunOptions, type RunOptions } from '@axe/domain/adventure/run-records';
import { ADVENTURER_ROLES, type AdventurerRole, MOST_LEVEL } from '@axe/domain/rules5e/adventurers';
import type { EncounterGrade } from '@axe/domain/rules5e/encounter-grades';
import { asRulesEdition, type RulesEdition } from '@axe/domain/rules5e/rules-data';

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

/** What an adventure is begun with, off what was chosen for it. */
export function wishOf({ level, party, ...chosen }: RunDraft, seed: number): RunWish {
  const heroes: ReadyHero[] = ADVENTURER_ROLES.flatMap((role) =>
    Array.from({ length: party[role] }, () => ({ role, level }))
  );
  return { ...chosen, seed, heroes };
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
