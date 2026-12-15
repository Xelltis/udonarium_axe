import { TestBed } from '@angular/core/testing';
import { PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Alarm } from '@axe/domain/alarm/alarm';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { newSwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import { SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';
import { SwitchTimerService } from '@axe/features/tabletop/board-switch/switch-timer.service';
import {
  SWITCH_TIMER_PANEL,
  SwitchTimerEventHandlerService,
} from '@axe/features/tabletop/board-switch/switch-timer-event-handler.service';
import { SwitchTimerWindowComponent } from '@axe/features/tabletop/board-switch/switch-timer-window.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchTimerEventHandlerService', () => {
  const savedCursor = PeerCursor.myCursor;
  let runOut: ReturnType<typeof vi.spyOn>;
  let openLazy: ReturnType<typeof vi.spyOn>;
  let closeSingle: ReturnType<typeof vi.spyOn>;
  let open: boolean;

  function seat(peerId: string, role: PeerRole): PeerCursor {
    return { peerId, role, isGameMaster: role === PeerRole.GameMaster } as PeerCursor;
  }

  const me = seat('peer-me', PeerRole.Player);
  const other = seat('peer-other', PeerRole.Player);

  beforeEach(() => {
    vi.useFakeTimers({ now: 100_000 });
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.myCursor = me;
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([me, other]);
    runOut = vi.spyOn(TestBed.inject(SwitchPressService), 'runOut').mockResolvedValue();
    const panels = TestBed.inject(PanelService);
    open = false;
    openLazy = vi.spyOn(panels, 'openLazy').mockImplementation(() => {
      open = true;
    });
    vi.spyOn(panels, 'hasSingle').mockImplementation(() => open);
    closeSingle = vi.spyOn(panels, 'closeSingle').mockImplementation(() => {
      const was = open;
      open = false;
      return was;
    });
    TestBed.inject(SwitchTimerEventHandlerService);
  });

  afterEach(() => {
    for (const alarm of ObjectStore.instance.getObjects(Alarm)) alarm.destroy();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    PeerCursor.myCursor = savedCursor;
  });

  /** A countdown as another seat would send it: every field there as it arrives. */
  function arrives(fields: Partial<Alarm>): Alarm {
    const alarm = new Alarm();
    Object.assign(alarm, {
      alarmTitle: '天井',
      alarmTime: 30,
      initTimeStamp: Date.now(),
      alarmPeerId: 'peer-other',
      targetPeerId: ['peer-me', 'peer-other'],
      switchIdentifier: 'lever',
      switchPath: 'actions:0',
      ...fields,
    });
    alarm.initialize();
    return alarm;
  }

  function starts(audience: 'all' | 'presser' = 'all'): Alarm {
    const timers = TestBed.inject(SwitchTimerService);
    timers.start({ ...newSwitchAction('timer'), seconds: 30, audience }, '天井', {
      switchIdentifier: 'lever',
      path: 'actions:0',
      presser: '',
      trial: false,
    });
    return timers.timers().at(-1)!;
  }

  it('takes a countdown this seat started away as it runs out, then does what it holds', async () => {
    const alarm = starts();
    const standingAsItRan: boolean[] = [];
    runOut.mockImplementation(async (gone: Alarm) => {
      standingAsItRan.push(ObjectStore.instance.get(gone.identifier) !== null);
    });

    await vi.advanceTimersByTimeAsync(29_999);
    expect(runOut).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(runOut).toHaveBeenCalledExactlyOnceWith(alarm);
    expect(standingAsItRan).toEqual([false]);
  });

  it('leaves a countdown another seat in the room started to that seat, which takes it away', async () => {
    const alarm = arrives({});

    await vi.advanceTimersByTimeAsync(30_000);

    expect(runOut).not.toHaveBeenCalled();
    expect(ObjectStore.instance.get(alarm.identifier)).toBe(alarm);
  });

  it('does what a countdown holds for a seat that has left, where this seat is the master to do it', async () => {
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([seat('peer-me', PeerRole.GameMaster), other]);
    const alarm = arrives({ alarmPeerId: 'peer-gone' });

    await vi.advanceTimersByTimeAsync(30_000);

    expect(runOut).toHaveBeenCalledExactlyOnceWith(alarm);
  });

  it('does what a countdown that had run out by the time it arrived holds at once', async () => {
    const alarm = arrives({ alarmPeerId: 'peer-me', initTimeStamp: Date.now() - 60_000 });

    await vi.advanceTimersByTimeAsync(0);

    expect(runOut).toHaveBeenCalledExactlyOnceWith(alarm);
  });

  it('does nothing for a countdown stopped before it ran out', async () => {
    starts();
    TestBed.inject(SwitchTimerService).stop('天井');

    await vi.advanceTimersByTimeAsync(60_000);

    expect(runOut).not.toHaveBeenCalled();
  });

  it('opens the window once a countdown shown here starts, and closes it once none shown here is left', async () => {
    arrives({ targetPeerId: ['peer-other'] });
    expect(openLazy).not.toHaveBeenCalled();

    const first = starts();
    const second = starts('presser');
    expect(openLazy).toHaveBeenCalledTimes(1);
    const [load, option] = openLazy.mock.calls[0] as [() => Promise<unknown>, { single: string }];
    expect(option.single).toBe(SWITCH_TIMER_PANEL);
    expect(await load()).toBe(SwitchTimerWindowComponent);

    first.destroy();
    expect(open).toBe(true);
    second.destroy();

    expect(closeSingle).toHaveBeenLastCalledWith(SWITCH_TIMER_PANEL);
    expect(open).toBe(false);
  });

  it('opens the window near the top of the table, between the panels docked beside it', () => {
    vi.spyOn(TestBed.inject(PanelDockService), 'tableRange').mockReturnValue({
      left: 300,
      top: 40,
      right: 1300,
      bottom: 800,
      width: 1000,
      height: 760,
    });

    starts();

    expect(openLazy.mock.calls[0][1]).toMatchObject({ left: 680, top: 104, width: 240 });
  });

  it('opens no window for a countdown shown here that had run out by the time it arrived', () => {
    arrives({ initTimeStamp: Date.now() - 60_000 });

    expect(openLazy).not.toHaveBeenCalled();
  });

  it('opens the window again for a countdown starting after the reader closed it, but not for one shown already', () => {
    starts();
    open = false;
    arrives({ alarmTitle: '別の', targetPeerId: ['peer-other'] });
    expect(openLazy).toHaveBeenCalledTimes(1);

    starts();

    expect(openLazy).toHaveBeenCalledTimes(2);
  });
});
