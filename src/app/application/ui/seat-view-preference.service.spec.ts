import { TestBed } from '@angular/core/testing';
import { SeatViewPreferenceService } from '@axe/application/ui/seat-view-preference.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ISOMETRIC_RECOMMENDATION, UNCHOSEN_SEAT_VIEW } from '@axe/domain/tabletop/seat-view';

describe('SeatViewPreferenceService', () => {
  const KEYS = [
    STORAGE_KEYS.seatView,
    STORAGE_KEYS.viewMode,
    STORAGE_KEYS.tabletopDisplay,
    STORAGE_KEYS.topDownLook,
    STORAGE_KEYS.topDownAdvice,
  ];
  const clear = () => KEYS.forEach((key) => localStorage.removeItem(key));

  beforeEach(clear);
  afterEach(clear);

  /** The service as a page opened again makes it, reading what the browser kept. */
  function opened(): SeatViewPreferenceService {
    TestBed.resetTestingModule();
    return TestBed.inject(SeatViewPreferenceService);
  }

  it('starts with nothing chosen, and keeps what is chosen for the next time the page opens', () => {
    const service = opened();
    expect(service.choice()).toEqual(UNCHOSEN_SEAT_VIEW);

    service.update((choice) => ({ ...choice, chosen: 'tabletop' }));

    expect(opened().choice().chosen).toBe('tabletop');
  });

  it('takes over the settings the choice was once spread over, and goes by its own record from then on', () => {
    localStorage.setItem(STORAGE_KEYS.viewMode, 'flat');
    localStorage.setItem(STORAGE_KEYS.topDownLook, 'north');
    localStorage.setItem(STORAGE_KEYS.tabletopDisplay, '{"orthographicProjection":true}');

    const service = opened();
    expect(service.choice()).toMatchObject({
      chosen: 'flat',
      fine: { flat: { look: { northUp: true }, display: { orthographicProjection: true } } },
    });

    service.update((choice) => ({ ...choice, chosen: null }));
    expect(opened().choice().chosen).toBeNull();
  });

  it('starts afresh from a record that cannot be read', () => {
    localStorage.setItem(STORAGE_KEYS.seatView, '{');
    localStorage.setItem(STORAGE_KEYS.tabletopDisplay, 'nonsense');

    expect(opened().choice()).toEqual(UNCHOSEN_SEAT_VIEW);
  });

  it('writes nothing down of what is recommended while something goes on', () => {
    const service = opened();
    service.suggest(ISOMETRIC_RECOMMENDATION);

    expect(service.suggested()).toBe(ISOMETRIC_RECOMMENDATION);
    expect(localStorage.getItem(STORAGE_KEYS.seatView)).toBeNull();
    service.suggest(null);
    expect(service.suggested()).toBeNull();
  });
});
