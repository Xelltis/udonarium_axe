import { ADVENTURER_ROLES, type AdventurerRole, MOST_LEVEL } from '@axe/domain/rules5e/adventurers';
import { RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';

/** What the rules themselves tell of: a monster of the books, or one of the ready adventurers at a level. */
export type BookKey =
  | { readonly edition: RulesEdition; readonly monster: string }
  | { readonly edition: RulesEdition; readonly role: AdventurerRole; readonly level: number };

/** What a piece is by the rules: one of the books', or a character of somebody's own, which its sheet tells of. */
export type RulesKey = BookKey | { readonly edition: RulesEdition; readonly own: true };

/** Writes what a piece is by the rules, as `5.2.1/ghoul`, `5.2.1/@fighter/3` or `5.2.1/@own`. */
export function writeRulesKey(key: RulesKey): string {
  if ('own' in key) return `${key.edition}/${OWN}`;
  return 'monster' in key ? `${key.edition}/${key.monster}` : `${key.edition}/@${key.role}/${key.level}`;
}

const OWN = '@own';

/** Reads what a piece is by the rules, or null for a piece the rules say nothing of. */
export function readRulesKey(raw: unknown): RulesKey | null {
  if (typeof raw !== 'string') return null;
  const [named, what, at] = raw.split('/');
  const edition = RULES_EDITIONS.find((one) => one === named);
  if (!edition || !what) return null;
  if (!what.startsWith('@')) return at === undefined ? { edition, monster: what } : null;
  if (what === OWN) return at === undefined ? { edition, own: true } : null;
  const role = ADVENTURER_ROLES.find((one) => `@${one}` === what);
  const level = Number(at);
  if (!role || !Number.isInteger(level) || level < 1 || level > MOST_LEVEL) return null;
  return { edition, role, level };
}
