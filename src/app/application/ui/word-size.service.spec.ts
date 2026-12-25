import { TestBed } from '@angular/core/testing';
import { WORD_SCALES, WordSizeService } from '@axe/application/ui/word-size.service';
import { AttachedDocuments } from '@axe/domain/ui/attached-documents';

describe('WordSizeService', () => {
  const written = (page: Document = document) => page.documentElement.style.getPropertyValue('--axe-word-size');

  beforeEach(() => localStorage.clear());

  afterEach(() => document.documentElement.style.removeProperty('--axe-word-size'));

  it('goes through the sizes round again, writing each on the page and keeping it for the browser', () => {
    const words = TestBed.inject(WordSizeService);
    TestBed.tick();
    expect([words.setting(), written()]).toEqual(['standard', '']);

    const seen = [1, 2, 3, 4].map(() => {
      words.cycle();
      TestBed.tick();
      return [words.setting(), written(), localStorage.getItem('ui-word-size')];
    });

    expect(seen).toEqual([
      ['large', '1.15', 'large'],
      ['extraLarge', '1.3', 'extraLarge'],
      ['small', '0.9', 'small'],
      ['standard', '', 'standard'],
    ]);
  });

  it('opens at the size kept, and as usual for one it does not know', () => {
    localStorage.setItem('ui-word-size', 'extraLarge');
    expect(TestBed.inject(WordSizeService).scale()).toBe(WORD_SCALES.extraLarge);

    TestBed.resetTestingModule();
    localStorage.setItem('ui-word-size', 'gigantic');
    expect(TestBed.inject(WordSizeService).setting()).toBe('standard');
  });

  it('writes the size on a window opened after it was chosen', () => {
    localStorage.setItem('ui-word-size', 'large');
    TestBed.inject(WordSizeService);
    TestBed.tick();
    const other = document.implementation.createHTMLDocument('panel');

    AttachedDocuments.attach(other);

    expect(written(other)).toBe('1.15');
    AttachedDocuments.detach(other);
  });
});
