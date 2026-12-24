import { ADVENTURER_ROLES, type AdventurerRole, MOST_LEVEL } from '@axe/domain/rules5e/adventurers';
import type { Pack } from '@axe/domain/rules5e/arming';
import { isPackWritten, readPack, writePack } from '@axe/domain/rules5e/carried-arms';
import { type ClassPicks, readPicks, writePicks } from '@axe/domain/rules5e/class-choices';
import { RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';

/** One of the ready adventurers, at a level. */
export interface HeroKey {
  readonly edition: RulesEdition;
  readonly role: AdventurerRole;
  readonly level: number;
  /** What draws the choices the rules leave it, where it was made after any were drawn. */
  readonly seed?: string;
  /** What was chosen for it, by the names of the choices, where anything was. */
  readonly picks?: ClassPicks;
  /** All it carries to fight with, where that is no longer what its calling set it out with. */
  readonly pack?: Pack;
}

/** What the rules themselves tell of: a monster of the books, or one of the ready adventurers. */
export type BookKey =
  | {
      readonly edition: RulesEdition;
      readonly monster: string;
      /** What is settled of all its book leaves the game master to settle of it, where anything is (see `inVariant`). */
      readonly variant?: string;
    }
  | HeroKey;

/** What a piece is by the rules: one of the books', or a character of somebody's own, which its sheet tells of. */
export type RulesKey = BookKey | { readonly edition: RulesEdition; readonly own: true };

/**
 * Writes what a piece is by the rules, as `5.2.1/ghoul`, `5.2.1/half-dragon/fire`, `5.2.1/@fighter/3`,
 * `5.2.1/@fighter/3/k2x9` or `5.2.1/@own`. The seed of an adventurer comes after its level, and what was chosen for it
 * after that (see `writePicks`); what it carries to fight with is the last of all, where it is told (see `writePack`).
 */
export function writeRulesKey(key: RulesKey): string {
  if ('own' in key) return [key.edition, OWN].join(PART);
  if ('monster' in key)
    return [key.edition, key.monster, ...(key.variant === undefined ? [] : [key.variant])].join(PART);
  const chosen = key.seed === undefined ? [] : [key.seed, ...(key.picks ? [writePicks(key.picks)] : [])];
  const pack = key.pack ? [writePack(key.pack)] : [];
  return [key.edition, `@${key.role}`, key.level, ...chosen.filter((one) => one !== ''), ...pack].join(PART);
}

/** What stands between the parts of what a piece is, which is in none of them. */
const PART = '/';
const OWN = '@own';

/** What a seed may be written as: a number of 32 bits at the most. */
const SEED = /^[0-9a-z]{1,7}$/;

/** Reads the seed an adventurer is made by, or nothing for what is none. */
export function readSeed(raw: unknown): string | undefined {
  return typeof raw === 'string' && SEED.test(raw) ? raw : undefined;
}

/** Reads what a piece is by the rules, or null for a piece the rules say nothing of. */
export function readRulesKey(raw: unknown): RulesKey | null {
  if (typeof raw !== 'string') return null;
  const parts = raw.split(PART);
  const last = parts.at(-1)!;
  const pack = isPackWritten(last) ? readPack(last) : undefined;
  const [named, what, at, seed, written, ...more] = pack === undefined ? parts : parts.slice(0, -1);
  const edition = RULES_EDITIONS.find((one) => one === named);
  if (!edition || !what || pack === null) return null;
  if (!what.startsWith('@')) {
    if (pack) return null;
    if (at === undefined) return { edition, monster: what };
    return at !== '' && seed === undefined ? { edition, monster: what, variant: at } : null;
  }
  if (what === OWN) return at === undefined && !pack ? { edition, own: true } : null;
  const role = ADVENTURER_ROLES.find((one) => `@${one}` === what);
  const level = Number(at);
  if (!role || !Number.isInteger(level) || level < 1 || level > MOST_LEVEL || more.length > 0) return null;
  const hero = { edition, role, level, ...(pack ? { pack } : {}) };
  if (seed === undefined) return hero;
  if (!SEED.test(seed)) return null;
  if (written === undefined) return { ...hero, seed };
  const picks = readPicks(written);
  return picks && { ...hero, seed, picks };
}
