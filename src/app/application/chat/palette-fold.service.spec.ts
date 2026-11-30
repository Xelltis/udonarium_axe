import { TestBed } from '@angular/core/testing';
import { PaletteFoldService } from '@axe/application/chat/palette-fold.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';

describe('PaletteFoldService', () => {
  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEYS.paletteFolds);
    TestBed.resetTestingModule();
  });

  afterEach(() => localStorage.removeItem(STORAGE_KEYS.paletteFolds));

  it('folds a heading of one piece’s palette alone, and writes it down for the next page', () => {
    const folds = TestBed.inject(PaletteFoldService);

    folds.setFolded('Goblin', 'attack#0', true);

    expect([...folds.foldedOf('Goblin')]).toEqual(['attack#0']);
    expect([...folds.foldedOf('Orc')]).toEqual([]);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.paletteFolds) ?? '[]')).toEqual([['Goblin', 'attack#0']]);
  });

  it('reads the folds written down before it', () => {
    localStorage.setItem(STORAGE_KEYS.paletteFolds, JSON.stringify([['Orc', 'guard#0']]));

    expect([...TestBed.inject(PaletteFoldService).foldedOf('Orc')]).toEqual(['guard#0']);
  });

  it('opens a heading again, and folds or opens every heading given at once', () => {
    const folds = TestBed.inject(PaletteFoldService);
    folds.setAllFolded('Goblin', ['attack#0', 'guard#0'], true);
    folds.setFolded('Orc', 'attack#0', true);

    folds.setFolded('Goblin', 'attack#0', false);
    expect([...folds.foldedOf('Goblin')]).toEqual(['guard#0']);

    folds.setAllFolded('Goblin', ['attack#0', 'guard#0'], false);
    expect([...folds.foldedOf('Goblin')]).toEqual([]);
    expect([...folds.foldedOf('Orc')]).toEqual(['attack#0']);
  });
});
