import { TestBed } from '@angular/core/testing';
import { RULES_BOOKS, type RulesBooks } from '@axe/application/adventure/rules-books';
import { RulesLibraryService } from '@axe/application/adventure/rules-library.service';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';
import { TranslocoService } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

describe('RulesLibraryService', () => {
  let library: RulesLibraryService;
  let book: Mock<RulesBooks['book']>;

  beforeEach(() => {
    book = vi.fn((edition: RulesEdition) => Promise.resolve(rulesShelf(edition)));
    const books: RulesBooks = {
      book,
      names: (language) => (language === 'ja' ? Promise.resolve(rulesNames()) : null),
    };
    TestBed.configureTestingModule({
      providers: [...provideTranslocoTesting(), { provide: RULES_BOOKS, useValue: books }],
    });
    library = TestBed.inject(RulesLibraryService);
  });

  it('reads an edition the first time it is asked for, and once', async () => {
    const [shelf, again] = await Promise.all([library.shelf('5.1'), library.shelf('5.1')]);

    expect(book.mock.calls).toEqual([['5.1']]);
    expect(again).toBe(shelf);
    expect(shelf.creatureOf({ edition: '5.1', monster: 'skeleton' })?.name).toBe('Skeleton');
    expect(shelf.creatureOf({ edition: '5.1', role: 'rogue', level: 2 })?.cr).toBe(2);
    expect(shelf.creatureOf({ edition: '5.1', monster: 'nobody' })).toBeUndefined();
    const swarm = { edition: '5.1', monster: 'swarm-of-insects' } as const;
    expect(shelf.creatureOf({ ...swarm, variant: 'wasps' })).toMatchObject({ variant: 'wasps', speed: { fly: 30 } });
    expect(shelf.creatureOf(swarm)).toMatchObject({ variant: 'insects', speed: { climb: 20 } });
    expect(shelf.spellOf('fireball')?.level).toBe(3);
  });

  it('asks again for one that could not be read the next time it is wanted', async () => {
    book.mockRejectedValueOnce(new Error('offline'));
    await expect(library.shelf('5.2.1')).rejects.toThrow('offline');

    expect((await library.shelf('5.2.1')).monsters.length).toBeGreaterThan(300);
    expect(book).toHaveBeenCalledTimes(2);
  });

  it('tells the names in Japanese on a screen in it, and as the books have them on any other', async () => {
    const ja = await library.words('5.2.1');
    expect([ja.creature({ id: 'skeleton', name: 'Skeleton' }), ja.spell('fireball')]).toEqual(['スケルトン', '火球']);

    TestBed.inject(TranslocoService).setActiveLang('en');
    const en = await library.words('5.2.1');
    expect([en.creature({ id: 'skeleton', name: 'Skeleton' }), en.spell('fireball')]).toEqual(['Skeleton', 'Fireball']);
  });
});

describe('the books the library reads by itself', () => {
  it('are those of the edition and of the language asked for', async () => {
    const books = TestBed.inject(RULES_BOOKS);
    expect(await books.book('5.1')).toBe(await books.book('5.1'));
    expect((await books.book('5.1')).spells).toBe(rulesShelf('5.1').spells);
    expect((await books.book('5.2.1')).monsters).toBe(rulesShelf('5.2.1').monsters);
    expect(await books.names('ja')).toBe(rulesNames());
    expect([books.names('en'), books.names('toString')]).toEqual([null, null]);
  });
});
