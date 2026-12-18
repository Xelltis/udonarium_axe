import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { RulesLibraryService } from '@axe/application/adventure/rules-library.service';
import { rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';
import { TranslocoService } from '@jsverse/transloco';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

describe('RulesLibraryService', () => {
  let library: RulesLibraryService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [...provideTranslocoTesting(), provideHttpClient(), provideHttpClientTesting()],
    });
    library = TestBed.inject(RulesLibraryService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function answer(file: string, body: object): void {
    http.expectOne((request) => request.url.startsWith(`assets/rules/${file}?v=`)).flush(body);
  }

  function answerShelf(edition: '5.2.1' | '5.1'): void {
    answer(`srd-${edition}/monsters.json`, rulesShelf(edition).monsters);
    answer(`srd-${edition}/spells.json`, rulesShelf(edition).spells);
  }

  it('reads an edition the first time it is asked for, and once', async () => {
    const asked = [library.shelf('5.1'), library.shelf('5.1')];
    answerShelf('5.1');
    const [shelf, again] = await Promise.all(asked);

    expect(again).toBe(shelf);
    expect(shelf.creatureOf({ edition: '5.1', monster: 'skeleton' })?.name).toBe('Skeleton');
    expect(shelf.creatureOf({ edition: '5.1', role: 'rogue', level: 2 })?.cr).toBe(2);
    expect(shelf.creatureOf({ edition: '5.1', monster: 'nobody' })).toBeUndefined();
    expect(shelf.spellOf('fireball')?.level).toBe(3);
  });

  it('reads one that could not be read again at the next asking', async () => {
    const failed = library.shelf('5.2.1');
    http.expectOne((request) => request.url.includes('monsters')).flush('', { status: 503, statusText: 'busy' });
    http.expectOne((request) => request.url.includes('spells')).flush([]);
    await expect(failed).rejects.toBeDefined();

    const second = library.shelf('5.2.1');
    answer('srd-5.2.1/monsters.json', rulesShelf('5.2.1').monsters);
    expect((await second).monsters.length).toBeGreaterThan(300);
  });

  it('tells the names in Japanese on a screen in it, and as the books have them on any other', async () => {
    const asked = library.words('5.2.1');
    answerShelf('5.2.1');
    answer('names.ja.json', rulesNames());
    const ja = await asked;
    expect([ja.creature({ id: 'skeleton', name: 'Skeleton' }), ja.spell('fireball')]).toEqual(['スケルトン', '火球']);

    TestBed.inject(TranslocoService).setActiveLang('en');
    const en = await library.words('5.2.1');
    expect([en.creature({ id: 'skeleton', name: 'Skeleton' }), en.spell('fireball')]).toEqual(['Skeleton', 'Fireball']);
  });
});
