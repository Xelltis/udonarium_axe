import { TestBed } from '@angular/core/testing';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { CLOCK_SETTLES_MS, ProgressClockService } from '@axe/application/progress-clock/progress-clock.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ProgressClock } from '@axe/domain/progress-clock/progress-clock';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ProgressClockService', () => {
  let service: ProgressClockService;
  let said: string[];

  const beA = (role: PeerRole) => {
    PeerCursor.myCursor.role = role;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
  };
  const names = () => service.clocks().map((clock) => clock.name);

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    beA(PeerRole.GameMaster);
    said = [];
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_kind, text) => {
      said.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
      return null;
    });
    service = TestBed.inject(ProgressClockService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('makes clocks for the game master alone, each after the last and coloured apart from it', () => {
    const first = service.add(' 警備 ', 6)!;
    const second = service.add('儀式', 99)!;
    beA(PeerRole.Player);

    expect(service.add('PLの時計', 4)).toBeNull();
    expect(names()).toEqual(['警備', '儀式']);
    expect([first.size, second.size]).toEqual([6, 12]);
    expect(second.color).not.toBe(first.color);
  });

  it('shows the game master every clock, and the rest none kept to the game master', () => {
    service.add('警備', 6);
    service.set(service.add('黒幕', 6)!, { masterOnly: true });
    expect(names()).toEqual(['警備', '黒幕']);

    beA(PeerRole.Player);
    TestBed.tick();

    expect(names()).toEqual(['警備']);
  });

  it('says a run of moves by hand once, as it settles, and nothing where it ends where it began', () => {
    vi.useFakeTimers();
    const clock = service.add('警備', 4)!;

    service.move(clock, 1);
    vi.advanceTimersByTime(CLOCK_SETTLES_MS - 1);
    service.move(clock, 1);
    vi.advanceTimersByTime(CLOCK_SETTLES_MS - 1);
    expect(said).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(said).toEqual(['警備：2/4']);

    service.move(clock, 9);
    vi.advanceTimersByTime(CLOCK_SETTLES_MS);
    service.move(clock, -1);
    service.move(clock, 1);
    vi.advanceTimersByTime(CLOCK_SETTLES_MS);
    expect(said).toEqual(['警備：2/4', '警備：4/4 埋まりました']);

    service.move(clock, -1);
    service.remove(clock);
    vi.advanceTimersByTime(CLOCK_SETTLES_MS);
    expect(said).toHaveLength(2);
  });

  it('says a move made in one go at once', () => {
    service.move(service.add('警備', 4)!, 3, { atOnce: true });

    expect(said).toEqual(['警備：3/4']);
  });

  it('says nothing of a clock set to keep quiet, nor of one kept to the game master', () => {
    const quiet = service.add('警備', 4)!;
    service.set(quiet, { announces: false });
    const kept = service.add('黒幕', 4)!;
    service.set(kept, { masterOnly: true });

    service.move(quiet, 1, { atOnce: true });
    service.move(kept, 1, { atOnce: true });

    expect([quiet.progress, kept.progress]).toEqual([1, 1]);
    expect(said).toEqual([]);
  });

  it('is moved by a player only where it is open to players, and never by a guest', () => {
    const clock = service.add('警備', 4)!;
    beA(PeerRole.Player);
    service.move(clock, 1);
    expect(clock.progress).toBe(0);

    beA(PeerRole.GameMaster);
    service.set(clock, { openToPlayers: true });
    beA(PeerRole.Player);
    service.move(clock, 1);
    expect(clock.progress).toBe(1);

    beA(PeerRole.Guest);
    service.move(clock, 1);
    expect(clock.progress).toBe(1);
  });

  it('is moved by a switch for whoever pressed it, one kept to the game master on their own press alone', () => {
    const open = service.add('警備', 4)!;
    const kept = service.add('黒幕', 4)!;
    service.set(kept, { masterOnly: true });
    beA(PeerRole.Player);

    service.moveNamed('警備', 1);
    service.moveNamed('黒幕', 1);
    service.moveNamed('ない時計', 1);
    expect([open.progress, kept.progress]).toEqual([1, 0]);
    expect(said).toEqual(['警備：1/4']);

    beA(PeerRole.GameMaster);
    service.moveNamed('黒幕', 1);
    expect(kept.progress).toBe(1);
  });

  it('keeps no clock to the game master where the room server would hand it to everybody', () => {
    vi.spyOn(TestBed.inject(ServerFeaturesService), 'supports').mockReturnValue(false);
    const clock = service.add('黒幕', 4)!;

    service.set(clock, { masterOnly: true, name: '黒幕の計画' });

    expect([clock.masterOnly, clock.name]).toEqual([false, '黒幕の計画']);
  });

  it('leaves a clock full where it is given fewer segments than are filled', () => {
    const clock = service.add('警備', 8)!;
    service.move(clock, 6);

    service.set(clock, { segments: 4 });

    expect([clock.filled, clock.isFull]).toEqual([4, true]);
  });

  it('is on the screen while there is a clock to see, until it is put away', () => {
    beA(PeerRole.Player);
    expect(service.isShown()).toBe(false);

    const made = new ProgressClock();
    made.name = '警備';
    made.initialize();
    TestBed.tick();
    expect(service.isShown()).toBe(true);

    service.toggleShown();
    expect(service.isShown()).toBe(false);
    service.toggleShown();
    expect(service.isShown()).toBe(true);
  });

  it('opens empty for the game master to make the first, and tells anyone else there are none', () => {
    const told = vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => {});

    service.toggleShown();
    expect(service.isShown()).toBe(true);
    expect(told).not.toHaveBeenCalled();
    service.toggleShown();

    beA(PeerRole.Player);
    TestBed.tick();
    service.toggleShown();
    expect(service.isShown()).toBe(false);
    expect(told).toHaveBeenCalledTimes(1);
  });
});
