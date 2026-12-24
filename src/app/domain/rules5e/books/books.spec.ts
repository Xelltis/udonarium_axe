import type { RulesBook } from '@axe/domain/rules5e/books/rules-book';
import { bookOf } from '@axe/domain/rules5e/books/rules-book';
import { SRD_5_1 } from '@axe/domain/rules5e/books/srd-5.1/book';
import { SRD_5_2_1 } from '@axe/domain/rules5e/books/srd-5.2.1/book';
import { dummy } from '@axe/testing/rules5e-fights';

const BOOKS: readonly (readonly [string, RulesBook, monsters: number, spells: number])[] = [
  ['5.1', SRD_5_1, 317, 319],
  ['5.2.1', SRD_5_2_1, 330, 339],
];

describe('a book of the rules', () => {
  it.each(BOOKS)('has all of SRD %s, each once, in the order of their ids', (_edition, book, monsters, spells) => {
    expect([book.monsters.length, book.spells.length]).toEqual([monsters, spells]);
    for (const all of [book.monsters, book.spells]) {
      const ids = all.map(({ id }) => id);
      expect(ids).toEqual([...new Set(ids)].sort());
    }
  });

  it('puts what comes kind by kind in one order', () => {
    const named = (id: string) => dummy({ id });
    const book = bookOf([[named('wolf'), named('bear')], [named('imp')]], [[]]);
    expect(book.monsters.map(({ id }) => id)).toEqual(['bear', 'imp', 'wolf']);
  });
});
