import { effect, Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MinigameViewService } from '@axe/application/minigame/minigame-view.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { CHOHAN_TABLE_IDENTIFIER, ChohanTable } from '@axe/domain/chohan/chohan-table';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MinigameViewService', () => {
  let chohan: ChohanTable;

  function service(): MinigameViewService {
    return TestBed.inject(MinigameViewService);
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.peerId = 'me-peer';
    PeerCursor.myCursor.role = PeerRole.Player;
    chohan = new ChohanTable(CHOHAN_TABLE_IDENTIFIER);
    chohan.initialize();
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
    localStorage.clear();
  });

  it('shows chō-han before this browser has shown any game, and the game it showed last after', () => {
    expect(service().game()).toBe('chohan');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    localStorage.setItem(STORAGE_KEYS.minigame, 'no-such-game');
    expect(service().game()).toBe('chohan');
  });

  it('remembers the game shown in this browser', () => {
    service().show('chohan');

    expect(localStorage.getItem(STORAGE_KEYS.minigame)).toBe('chohan');
  });

  it('remembers in this browser which games have their scene spread over the panel', () => {
    expect(service().isEnlarged('chohan')).toBe(false);
    service().setEnlarged('chohan', true);
    expect(service().isEnlarged('chohan')).toBe(true);
    expect(localStorage.getItem(STORAGE_KEYS.minigameEnlarged)).toBe('["chohan"]');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    expect(service().isEnlarged('chohan')).toBe(true);
    service().setEnlarged('chohan', false);
    expect(localStorage.getItem(STORAGE_KEYS.minigameEnlarged)).toBe('[]');
  });

  it('spreads no scene where what this browser kept is not a list of games', () => {
    localStorage.setItem(STORAGE_KEYS.minigameEnlarged, '{not json');
    expect(service().isEnlarged('chohan')).toBe(false);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    localStorage.setItem(STORAGE_KEYS.minigameEnlarged, '["chohan","no-such-game"]');
    expect(service().isEnlarged('chohan')).toBe(true);
  });

  it('tells which games wait for this reader’s bet: a round open they hold no bet on', () => {
    const view = service();
    expect([view.awaitsBet('chohan'), view.anyAwaitsBet()]).toEqual([false, false]);

    chohan.open('r1', 'someone', 1);
    expect([view.awaitsBet('chohan'), view.anyAwaitsBet()]).toEqual([true, true]);

    PeerCursor.myCursor.chohanBet = JSON.stringify({ r: 'r0', s: 'cho', a: 10 });
    expect(view.awaitsBet('chohan')).toBe(true);
    PeerCursor.myCursor.chohanBet = JSON.stringify({ r: 'r1', s: 'cho', a: 10 });
    expect(view.awaitsBet('chohan')).toBe(false);
  });

  it('marks no round for a seat that only watches', () => {
    PeerCursor.myCursor.role = PeerRole.Guest;
    chohan.open('r1', 'someone', 1);

    expect([service().isOpen('chohan'), service().awaitsBet('chohan')]).toEqual([true, false]);
  });

  it('tells a throw shown on a round this reader bet on, which is theirs to settle', () => {
    const view = service();
    chohan.open('r1', 'someone', 1);
    PeerCursor.myCursor.chohanBet = JSON.stringify({ r: 'r1', s: 'cho', a: 10 });
    expect(view.holdsBetOnThrow('chohan')).toBe(false);

    chohan.show([1, 1], 2);
    expect(view.holdsBetOnThrow('chohan')).toBe(true);
    chohan.open('r2', 'someone', 3);
    chohan.show([1, 2], 4);
    expect(view.holdsBetOnThrow('chohan')).toBe(false);
  });

  it('opens on a game whose round is open, and leaves the game shown last where none is', () => {
    const view = service();
    const show = vi.spyOn(view, 'show');

    view.showFitting();
    expect(show).not.toHaveBeenCalled();

    chohan.open('r1', 'someone', 1);
    view.showFitting();
    expect(show).toHaveBeenCalledWith('chohan');
  });

  it('follows nothing as it picks the game, so an effect that asks it runs once', () => {
    const view = service();
    let runs = 0;
    runInInjectionContext(TestBed.inject(Injector), () =>
      effect(() => {
        runs++;
        view.showFitting();
      })
    );
    TestBed.tick();
    chohan.open('r1', 'someone', 1);
    TestBed.tick();

    expect(runs).toBe(1);
  });
});
