import { TestBed } from '@angular/core/testing';
import { FeatureGuideService } from '@axe/application/ui/feature-guide.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { refuseLocalStorage, refuseLocalStorageOutright } from '@axe/testing/refused-storage';

describe('FeatureGuideService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(STORAGE_KEYS.featureGuideSeen);
    TestBed.resetTestingModule();
  });

  it('brings the search out and puts it away', () => {
    const guide = TestBed.inject(FeatureGuideService);

    guide.toggleSearch();
    expect(guide.searching()).toBe(true);
    guide.toggleSearch();
    expect(guide.searching()).toBe(false);
    guide.openSearch();
    guide.closeSearch();
    expect(guide.searching()).toBe(false);
  });

  it('tells one asking for an entry from the asking before it, and forgets it once answered', () => {
    const guide = TestBed.inject(FeatureGuideService);

    guide.show('range');
    const first = guide.asked();
    guide.show('range');

    expect(first?.id).toBe('range');
    expect(guide.asked()?.turn).not.toBe(first?.turn);

    guide.answered();
    expect(guide.asked()).toBeNull();
  });

  it('is shown unasked once to a browser that has never had it up, and not at the start after', () => {
    expect(TestBed.inject(FeatureGuideService).takeFirstShowing()).toBe(true);
    expect(TestBed.inject(FeatureGuideService).takeFirstShowing()).toBe(false);
    TestBed.resetTestingModule();

    expect(TestBed.inject(FeatureGuideService).takeFirstShowing()).toBe(false);
    expect(localStorage.getItem(STORAGE_KEYS.featureGuideSeen)).toBe('seen');
  });

  it('is not shown unasked to a browser that opened it by hand', () => {
    TestBed.inject(FeatureGuideService).noteOpened();
    TestBed.resetTestingModule();

    expect(TestBed.inject(FeatureGuideService).takeFirstShowing()).toBe(false);
  });

  it('is not shown unasked to a browser that keeps nothing, which would be shown it at every start', () => {
    refuseLocalStorage();

    expect(TestBed.inject(FeatureGuideService).takeFirstShowing()).toBe(false);
  });

  it('is not shown unasked to a browser that will not hand its storage over at all', () => {
    refuseLocalStorageOutright();

    expect(TestBed.inject(FeatureGuideService).takeFirstShowing()).toBe(false);
  });
});
