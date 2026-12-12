import { TestBed } from '@angular/core/testing';
import { MinigamePurseService } from '@axe/application/minigame/minigame-purse.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { refuseLocalStorage } from '@axe/testing/refused-storage';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MinigamePurseService', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] }));

  afterEach(() => vi.restoreAllMocks());

  it('starts with a thousand points and keeps what it settles in the browser', () => {
    const purse = TestBed.inject(MinigamePurseService);

    expect(purse.points()).toBe(1000);
    expect(purse.settle('r1', -300)).toEqual({ from: 1000, to: 700 });
    expect(purse.points()).toBe(700);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.minigamePurse)!)).toEqual({ p: 700, s: ['r1'] });
  });

  it('settles a bet once only, and remembers one staked out of something else', () => {
    const purse = TestBed.inject(MinigamePurseService);
    purse.settle('r1', 100);
    purse.remember('r2');

    expect(purse.settle('r1', 100)).toBeNull();
    expect([purse.hasSettled('r1'), purse.hasSettled('r2'), purse.hasSettled('r3')]).toEqual([true, true, false]);
    expect(purse.points()).toBe(1100);
  });

  it('reads what another tab wrote before it settles, so that two tabs share one purse', () => {
    const purse = TestBed.inject(MinigamePurseService);
    localStorage.setItem(STORAGE_KEYS.minigamePurse, JSON.stringify({ p: 40, s: [] }));

    expect(purse.settle('r1', 10)).toEqual({ from: 40, to: 50 });
  });

  it('follows what another tab writes', () => {
    const purse = TestBed.inject(MinigamePurseService);
    window.dispatchEvent(
      new StorageEvent('storage', { key: STORAGE_KEYS.minigamePurse, newValue: JSON.stringify({ p: 5, s: [] }) })
    );

    expect(purse.points()).toBe(5);
  });

  it('gives the starting points back once none are left, and not before', () => {
    const purse = TestBed.inject(MinigamePurseService);
    purse.refill();
    expect(purse.points()).toBe(1000);
    purse.settle('r1', -1000);

    expect(purse.mayRefill()).toBe(true);
    purse.refill();
    expect(purse.points()).toBe(1000);
  });

  it('keeps the purse for as long as the page is open where the browser keeps nothing', () => {
    refuseLocalStorage();
    const purse = TestBed.inject(MinigamePurseService);
    purse.settle('r1', 250);

    expect(purse.points()).toBe(1250);
    expect(purse.settle('r1', 250)).toBeNull();
  });
});
