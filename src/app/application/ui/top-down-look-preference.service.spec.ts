import { TestBed } from '@angular/core/testing';
import { TopDownLookPreferenceService } from '@axe/application/ui/top-down-look-preference.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { PLAIN_TOP_DOWN_LOOK } from '@axe/domain/tabletop/top-down-look';
import { refuseLocalStorage } from '@axe/testing/refused-storage';

describe('TopDownLookPreferenceService', () => {
  const NORTH_AND_BELOW = { northUp: true, bare: false, labelsBelow: true };

  function service(): TopDownLookPreferenceService {
    TestBed.resetTestingModule();
    return TestBed.inject(TopDownLookPreferenceService);
  }

  const clear = () => {
    localStorage.removeItem(STORAGE_KEYS.topDownLook);
    localStorage.removeItem(STORAGE_KEYS.topDownAdvice);
  };
  beforeEach(clear);
  afterEach(() => {
    vi.restoreAllMocks();
    clear();
  });

  it('starts with the plain look, asking about advice', () => {
    const preference = service();

    expect(preference.own()).toEqual(PLAIN_TOP_DOWN_LOOK);
    expect(preference.treatment()).toBe('ask');
  });

  it('keeps the look and the way of taking advice for the next session, each under its own key', () => {
    service().setOwn(NORTH_AND_BELOW);
    service().setTreatment('never');

    const preference = service();
    expect(preference.own()).toEqual(NORTH_AND_BELOW);
    expect(preference.treatment()).toBe('never');
    expect(localStorage.getItem(STORAGE_KEYS.topDownLook)).toBe('north below');
    expect(localStorage.getItem(STORAGE_KEYS.topDownAdvice)).toBe('never');
  });

  it('reads the plain look and asking from what it cannot read', () => {
    localStorage.setItem(STORAGE_KEYS.topDownLook, 'sideways');
    localStorage.setItem(STORAGE_KEYS.topDownAdvice, 'sometimes');

    const preference = service();
    expect(preference.own()).toEqual(PLAIN_TOP_DOWN_LOOK);
    expect(preference.treatment()).toBe('ask');
  });

  it('forgets both, leaving nothing written down', () => {
    const preference = service();
    preference.setOwn(NORTH_AND_BELOW);
    preference.setTreatment('always');

    preference.forget();

    expect(preference.own()).toEqual(PLAIN_TOP_DOWN_LOOK);
    expect(preference.treatment()).toBe('ask');
    expect(localStorage.getItem(STORAGE_KEYS.topDownLook)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.topDownAdvice)).toBeNull();
  });

  it('still chooses for this session in a browser that will not keep it', () => {
    refuseLocalStorage();
    const preference = service();

    expect(() => preference.setOwn(NORTH_AND_BELOW)).not.toThrow();
    expect(preference.own()).toEqual(NORTH_AND_BELOW);
  });
});
