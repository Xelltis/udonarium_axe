import { effect, Injector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChohanService } from '@axe/application/chohan/chohan.service';
import { MinigameViewService } from '@axe/application/minigame/minigame-view.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MinigameViewService', () => {
  const open = signal(false);
  const awaits = signal(false);

  function service(): MinigameViewService {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.overrideProvider(ChohanService, { useValue: { isOpen: () => open(), awaitsBet: () => awaits() } });
    return TestBed.inject(MinigameViewService);
  }

  beforeEach(() => {
    localStorage.clear();
    open.set(false);
    awaits.set(false);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  it('shows chō-han before this browser has shown any game, and the game it showed last after', () => {
    expect(service().game()).toBe('chohan');
    TestBed.resetTestingModule();
    localStorage.setItem(STORAGE_KEYS.minigame, 'no-such-game');
    expect(service().game()).toBe('chohan');
  });

  it('remembers the game shown in this browser', () => {
    service().show('chohan');

    expect(localStorage.getItem(STORAGE_KEYS.minigame)).toBe('chohan');
  });

  it('tells which games wait for this reader’s bet, as the menu and the tabs mark them', () => {
    const view = service();
    expect([view.awaitsBet('chohan'), view.anyAwaitsBet()]).toEqual([false, false]);

    awaits.set(true);
    expect([view.awaitsBet('chohan'), view.anyAwaitsBet()]).toEqual([true, true]);
  });

  it('opens on a game whose round is open, and leaves the game shown last where none is', () => {
    const view = service();
    const show = vi.spyOn(view, 'show');

    view.showFitting();
    expect(show).not.toHaveBeenCalled();

    open.set(true);
    view.showFitting();
    expect(show).toHaveBeenCalledWith('chohan');
  });

  it('follows none of the games when it picks one, so that an effect asking for it does not run again as they change', () => {
    const view = service();
    let runs = 0;
    runInInjectionContext(TestBed.inject(Injector), () =>
      effect(() => {
        runs++;
        view.showFitting();
      })
    );
    TestBed.tick();
    open.set(true);
    awaits.set(true);
    TestBed.tick();

    expect(runs).toBe(1);
  });
});
