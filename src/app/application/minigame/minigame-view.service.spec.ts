import { effect, Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MinigameViewService } from '@axe/application/minigame/minigame-view.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { CHOHAN_TABLE_IDENTIFIER, ChohanTable } from '@axe/domain/chohan/chohan-table';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { SICBO_TABLE_IDENTIFIER, SicboTable } from '@axe/domain/sicbo/sicbo-table';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MinigameViewService', () => {
  let chohan: ChohanTable;
  let sicbo: SicboTable;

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
    sicbo = new SicboTable(SICBO_TABLE_IDENTIFIER);
    sicbo.initialize();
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
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    localStorage.setItem(STORAGE_KEYS.minigame, 'sicbo');
    expect(service().game()).toBe('sicbo');
  });

  it('remembers the game shown in this browser', () => {
    service().show('sicbo');

    expect(localStorage.getItem(STORAGE_KEYS.minigame)).toBe('sicbo');
  });

  it('remembers in this browser which games have their scene spread over the panel', () => {
    expect([service().isEnlarged('chohan'), service().isEnlarged('sicbo')]).toEqual([false, false]);
    service().setEnlarged('sicbo', true);
    service().setEnlarged('chohan', true);
    service().setEnlarged('chohan', false);
    expect([service().isEnlarged('chohan'), service().isEnlarged('sicbo')]).toEqual([false, true]);
    expect(localStorage.getItem(STORAGE_KEYS.minigameEnlarged)).toBe('["sicbo"]');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    expect([service().isEnlarged('chohan'), service().isEnlarged('sicbo')]).toEqual([false, true]);
  });

  it('spreads no scene where what this browser kept is not a list of games', () => {
    localStorage.setItem(STORAGE_KEYS.minigameEnlarged, '{not json');
    expect(service().isEnlarged('sicbo')).toBe(false);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    localStorage.setItem(STORAGE_KEYS.minigameEnlarged, '["sicbo","no-such-game"]');
    expect(service().isEnlarged('sicbo')).toBe(true);
  });

  it('tells which games wait for this reader’s bet: a round open they hold no bet on', () => {
    const view = service();
    expect([view.awaitsBet('chohan'), view.awaitsBet('sicbo'), view.anyAwaitsBet()]).toEqual([false, false, false]);

    sicbo.open('r1', 'someone', 1);
    expect([view.awaitsBet('chohan'), view.awaitsBet('sicbo'), view.anyAwaitsBet()]).toEqual([false, true, true]);

    PeerCursor.myCursor.sicboBets = JSON.stringify({ r: 'r0', p: { big: 10 } });
    expect(view.awaitsBet('sicbo')).toBe(true);
    PeerCursor.myCursor.sicboBets = JSON.stringify({ r: 'r1', p: { big: 10 } });
    expect(view.awaitsBet('sicbo')).toBe(false);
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
    expect([view.holdsBetOnThrow('chohan'), view.holdsBetOnThrow('sicbo')]).toEqual([true, false]);
    chohan.open('r2', 'someone', 3);
    chohan.show([1, 2], 4);
    expect(view.holdsBetOnThrow('chohan')).toBe(false);
  });

  it('opens on a game whose round waits for a bet, else one open, and leaves the game shown last where none is', () => {
    const view = service();
    view.show('chohan');

    view.showFitting();
    expect(view.game()).toBe('chohan');

    sicbo.open('r1', 'someone', 1);
    view.showFitting();
    expect(view.game()).toBe('sicbo');

    chohan.open('r2', 'someone', 1);
    PeerCursor.myCursor.sicboBets = JSON.stringify({ r: 'r1', p: { big: 10 } });
    view.showFitting();
    expect(view.game()).toBe('chohan');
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
    sicbo.open('r1', 'someone', 1);
    TestBed.tick();

    expect(runs).toBe(1);
  });
});
