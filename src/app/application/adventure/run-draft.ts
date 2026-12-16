import type { RunWish } from '@axe/application/adventure/adventure-begin.service';
import type { ReadyHero } from '@axe/application/adventure/adventure-cast';
import { ADVENTURE_ZONE_IDS, type AdventureZoneId, adventureZoneOf } from '@axe/domain/adventure/adventure-zone';
import { DEFAULT_RUN_OPTIONS, readRunGrade, readRunOptions, type RunOptions } from '@axe/domain/adventure/run-records';
import { ADVENTURER_ROLES, type AdventurerRole, MOST_LEVEL } from '@axe/domain/rules5e/adventurers';
import type { EncounterGrade } from '@axe/domain/rules5e/encounter';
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
  readonly options: RunOptions;
}

export const DEFAULT_RUN_DRAFT: RunDraft = {
  zone: ADVENTURE_ZONE_IDS[0],
  floor: adventureZoneOf(ADVENTURE_ZONE_IDS[0]).floors[0],
  grade: 'moderate',
  edition: asRulesEdition(''),
  level: 1,
  party: { fighter: 1, cleric: 1, rogue: 1, wizard: 1 },
  options: DEFAULT_RUN_OPTIONS,
};

/** Reads what was kept of the last one, each that is missing or makes no sense as it comes. */
export function readRunDraft(raw: string | null | undefined): RunDraft {
  const read = parsed(raw);
  const zone = adventureZoneOf(read['zone']);
  const [first, last] = zone.floors;
  return {
    zone: zone.id,
    floor: whole(read['floor'], first, last, first),
    grade: readRunGrade(read['grade']),
    edition: asRulesEdition(read['edition']),
    level: whole(read['level'], 1, MOST_LEVEL, DEFAULT_RUN_DRAFT.level),
    party: readParty(read['party']),
    options: readRunOptions(JSON.stringify(read['options'] ?? null)),
  };
}

/** How many go down in all. */
export function heroCountOf(party: PartyDraft): number {
  return ADVENTURER_ROLES.reduce((sum, role) => sum + party[role], 0);
}

/** The party with one more or one fewer of a kind, as it was where it would be left with nobody or too many. */
export function withHeroes(party: PartyDraft, role: AdventurerRole, change: 1 | -1): PartyDraft {
  const next = { ...party, [role]: party[role] + change };
  const count = heroCountOf(next);
  return next[role] < 0 || count < 1 || count > MOST_HEROES ? party : next;
}

/** What an adventure is begun with, off what was chosen for it. */
export function wishOf({ level, party, ...chosen }: RunDraft, seed: number): RunWish {
  const heroes: ReadyHero[] = ADVENTURER_ROLES.flatMap((role) =>
    Array.from({ length: party[role] }, () => ({ role, level }))
  );
  return { ...chosen, seed, heroes };
}

function readParty(raw: unknown): PartyDraft {
  if (!raw || typeof raw !== 'object') return DEFAULT_RUN_DRAFT.party;
  const read = raw as Record<string, unknown>;
  const party = { ...DEFAULT_RUN_DRAFT.party };
  for (const role of ADVENTURER_ROLES) party[role] = whole(read[role], 0, MOST_HEROES, 0);
  const count = heroCountOf(party);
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
