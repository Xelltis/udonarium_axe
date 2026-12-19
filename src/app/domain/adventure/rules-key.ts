import { ADVENTURER_ROLES, type AdventurerRole, MOST_LEVEL } from '@axe/domain/rules5e/adventurers';
import { RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';

/** What the rules themselves tell of: a monster of the books, or one of the ready adventurers at a level. */
export type BookKey =
  | { readonly edition: RulesEdition; readonly monster: string }
  | {
      readonly edition: RulesEdition;
      readonly role: AdventurerRole;
      readonly level: number;
      /** What draws the choices the rules leave it, where it was made after any were drawn. */
      readonly seed?: string;
    };

/** What a piece is by the rules: one of the books', or a character of somebody's own, which its sheet tells of. */
export type RulesKey = BookKey | { readonly edition: RulesEdition; readonly own: true };

/**
 * Writes what a piece is by the rules, as `5.2.1/ghoul`, `5.2.1/@fighter/3`, `5.2.1/@fighter/3/k2x9` or
 * `5.2.1/@own`. The seed of an adventurer comes last, where an older app that knows nothing of it reads past it.
 */
export function writeRulesKey(key: RulesKey): string {
  if ('own' in key) return `${key.edition}/${OWN}`;
  if ('monster' in key) return `${key.edition}/${key.monster}`;
  return `${key.edition}/@${key.role}/${key.level}${key.seed === undefined ? '' : `/${key.seed}`}`;
}

const OWN = '@own';

/** What a seed may be written as. */
const SEED = /^[0-9a-z]{1,16}$/;

/** Reads what a piece is by the rules, or null for a piece the rules say nothing of. */
export function readRulesKey(raw: unknown): RulesKey | null {
  if (typeof raw !== 'string') return null;
  const [named, what, at, seed, ...more] = raw.split('/');
  const edition = RULES_EDITIONS.find((one) => one === named);
  if (!edition || !what) return null;
  if (!what.startsWith('@')) return at === undefined ? { edition, monster: what } : null;
  if (what === OWN) return at === undefined ? { edition, own: true } : null;
  const role = ADVENTURER_ROLES.find((one) => `@${one}` === what);
  const level = Number(at);
  if (!role || !Number.isInteger(level) || level < 1 || level > MOST_LEVEL || more.length > 0) return null;
  if (seed === undefined) return { edition, role, level };
  return SEED.test(seed) ? { edition, role, level, seed } : null;
}
