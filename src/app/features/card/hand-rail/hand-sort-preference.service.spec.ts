import { TestBed } from '@angular/core/testing';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { HandSortPreferenceService } from '@axe/features/card/hand-rail/hand-sort-preference.service';
import { refuseLocalStorage } from '@axe/testing/refused-storage';

describe('HandSortPreferenceService', () => {
  const KEY = STORAGE_KEYS.handSort;

  function service(): HandSortPreferenceService {
    TestBed.resetTestingModule();
    return TestBed.inject(HandSortPreferenceService);
  }

  beforeEach(() => localStorage.removeItem(KEY));

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(KEY);
  });

  it('lays the hand out as it was arranged by hand at first', () => {
    expect(service().sort()).toBe('manual');
  });

  it('writes the way picked down in this browser, and takes it up again next time', () => {
    const preference = service();

    preference.setSort('rank');

    expect(preference.sort()).toBe('rank');
    expect(localStorage.getItem(KEY)).toBe('rank');
    expect(service().sort()).toBe('rank');
  });

  it('goes back to the arrangement by hand on a stored value it does not know', () => {
    localStorage.setItem(KEY, 'colour');

    expect(service().sort()).toBe('manual');
  });

  it('holds the way picked while the page is open where the browser refuses to keep it', () => {
    refuseLocalStorage();
    const preference = service();

    preference.setSort('suit');

    expect(preference.sort()).toBe('suit');
  });
});
