import { TestBed } from '@angular/core/testing';
import { ViewLockService } from '@axe/application/ui/view-lock.service';
import { lookBy } from '@axe/testing/seat-view';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ViewLockService', () => {
  function service(): ViewLockService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    return TestBed.inject(ViewLockService);
  }

  it('leaves the table free to move until somebody locks it', () => {
    expect(service().locked()).toBe(false);
  });

  it('turns the lock on and off again', () => {
    const lock = service();

    lock.toggle();
    expect(lock.locked()).toBe(true);

    lock.toggle();
    expect(lock.locked()).toBe(false);
  });

  it('starts every session unlocked, since a board that comes back locked looks broken', () => {
    const first = service();
    first.set(true);

    expect(service().locked()).toBe(false);
  });

  it('leaves no trace in the browser', () => {
    service().set(true);

    expect(localStorage.getItem('ui-view-lock')).toBeNull();
  });

  it('is held for each way of looking apart, and found as it was left', () => {
    const lock = service();
    lookBy('tabletop');
    lock.set(true);

    for (const view of ['flat', 'perspective'] as const) {
      lookBy(view);
      expect(lock.locked(), view).toBe(false);
    }
    lookBy('tabletop');
    expect(lock.locked()).toBe(true);
  });
});
