import { InjectionToken } from '@angular/core';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import type { RulesBook } from '@axe/domain/rules5e/books/rules-book';
import type { RulesEdition, RulesNames } from '@axe/domain/rules5e/rules-data';

/** Loads the books of the rules and the names of them in another language, each only as it is wanted. */
export interface RulesBooks {
  /** The book of an edition. Rejects where it could not be loaded. */
  readonly book: (edition: RulesEdition) => Promise<RulesBook>;
  /** The names in a language, or null for one that has none, which goes by the English ones. */
  readonly names: (language: string) => Promise<RulesNames> | null;
}

const BOOKS: Readonly<Record<RulesEdition, () => Promise<RulesBook>>> = {
  '5.1': () => import('@axe/domain/rules5e/books/srd-5.1/book').then(({ SRD_5_1 }) => SRD_5_1),
  '5.2.1': () => import('@axe/domain/rules5e/books/srd-5.2.1/book').then(({ SRD_5_2_1 }) => SRD_5_2_1),
};

const NAMES: Readonly<Record<string, () => Promise<RulesNames>>> = {
  ja: () => import('@axe/domain/rules5e/books/names.ja').then(({ NAMES_JA }) => NAMES_JA),
};

/** How the rules library loads what it reads, which a spec gives a stand-in for. */
export const RULES_BOOKS = new InjectionToken<RulesBooks>('RULES_BOOKS', {
  providedIn: 'root',
  factory: () => ({
    book: (edition) => trackLazyLoad(BOOKS[edition]()),
    names: (language) => (Object.hasOwn(NAMES, language) ? trackLazyLoad(NAMES[language]()) : null),
  }),
});
