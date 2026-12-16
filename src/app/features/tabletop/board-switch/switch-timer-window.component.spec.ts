import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Alarm } from '@axe/domain/alarm/alarm';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import {
  switchTimerClock,
  SwitchTimerWindowComponent,
} from '@axe/features/tabletop/board-switch/switch-timer-window.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchTimerWindowComponent', () => {
  let fixture: ComponentFixture<SwitchTimerWindowComponent>;
  const savedCursor = PeerCursor.myCursor;

  function countdown(title: string, seconds: number, startedAt: number, to = ['peer-me']): Alarm {
    const alarm = new Alarm();
    Object.assign(alarm, {
      alarmTitle: title,
      alarmTime: seconds,
      initTimeStamp: startedAt,
      targetPeerId: to,
      switchIdentifier: 'lever',
    });
    alarm.initialize();
    return alarm;
  }

  function shown(testId: string): string[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll(`[data-testid="${testId}"]`) as NodeListOf<HTMLElement>
    ).map((element) => element.textContent?.trim() ?? '');
  }

  function bars(): string[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll('[data-testid="switch-timer-bar"]') as NodeListOf<HTMLElement>
    ).map((bar) => bar.style.width);
  }

  beforeEach(() => {
    vi.useFakeTimers({ now: 100_000 });
    PeerCursor.myCursor = { peerId: 'peer-me' } as PeerCursor;
    TestBed.configureTestingModule({ imports: [SwitchTimerWindowComponent], providers: [...TEST_PROVIDERS] });
  });

  afterEach(() => {
    fixture?.destroy();
    for (const alarm of ObjectStore.instance.getObjects(Alarm)) alarm.destroy();
    vi.useRealTimers();
    PeerCursor.myCursor = savedCursor;
  });

  it("shows the switches' countdowns this seat is shown, the soonest to run out first, and counts them down", async () => {
    countdown('扉が閉まる', 120, 100_000);
    countdown('天井が落ちる', 60, 70_000);
    countdown('見えない', 10, 100_000, ['peer-other']);
    const roomAlarm = new Alarm('Alarm');
    roomAlarm.initialize();
    Object.assign(roomAlarm, { alarmTitle: '部屋のアラーム', alarmTime: 5, targetPeerId: ['peer-me'] });

    fixture = TestBed.createComponent(SwitchTimerWindowComponent);
    fixture.detectChanges();

    expect(shown('switch-timer-title')).toEqual(['天井が落ちる', '扉が閉まる']);
    expect(shown('switch-timer-clock')).toEqual(['0:30', '2:00']);
    expect(bars()).toEqual(['50%', '100%']);

    await vi.advanceTimersByTimeAsync(29_750);
    fixture.detectChanges();

    expect(shown('switch-timer-clock')).toEqual(['0:01', '1:31']);
  });

  it('counts a countdown that has run out as none left, and stops counting once it is closed', async () => {
    countdown('天井が落ちる', 30, 50_000);
    fixture = TestBed.createComponent(SwitchTimerWindowComponent);
    fixture.detectChanges();

    expect(shown('switch-timer-clock')).toEqual(['0:00']);
    expect(bars()).toEqual(['0%']);

    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('the time a countdown has left, as the window writes it', () => {
  it('writes minutes and seconds, a part of a second counted as a whole one', () => {
    expect(switchTimerClock(0)).toBe('0:00');
    expect(switchTimerClock(1)).toBe('0:01');
    expect(switchTimerClock(59_001)).toBe('1:00');
    expect(switchTimerClock(3_600_000)).toBe('60:00');
    expect(switchTimerClock(-5)).toBe('0:00');
    expect(switchTimerClock(-5_000)).toBe('0:00');
  });
});
