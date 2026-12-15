import { TestBed } from '@angular/core/testing';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Alarm } from '@axe/domain/alarm/alarm';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { newSwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import { SwitchTimer } from '@axe/domain/tabletop/board-switch/switch-nested-action';
import { MAX_SWITCH_TIMERS, SWITCH_TIMER_LINGER_MS } from '@axe/domain/tabletop/board-switch/switch-timer';
import { SwitchTimerMark, SwitchTimerService } from '@axe/features/tabletop/board-switch/switch-timer.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchTimerService', () => {
  let timers: SwitchTimerService;
  const savedCursor = PeerCursor.myCursor;
  const mark: SwitchTimerMark = { switchIdentifier: 'lever', path: 'actions:0', presser: 'hero', trial: false };

  function seat(peerId: string, role: PeerRole): PeerCursor {
    return { peerId, role, isGameMaster: role === PeerRole.GameMaster } as PeerCursor;
  }

  const me = seat('peer-me', PeerRole.Player);
  const master = seat('peer-gm', PeerRole.GameMaster);
  const other = seat('peer-other', PeerRole.Player);

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    timers = TestBed.inject(SwitchTimerService);
    PeerCursor.myCursor = me;
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([me, master, other]);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    PeerCursor.myCursor = savedCursor;
    for (const alarm of ObjectStore.instance.getObjects(Alarm)) alarm.destroy();
  });

  const timer = (fields: Partial<SwitchTimer> = {}): SwitchTimer => ({ ...newSwitchAction('timer'), ...fields });

  it('starts a countdown for the room marked with the switch, which an older version shows as an alarm that pops up', () => {
    vi.useFakeTimers({ now: 50_000 });

    expect(timers.start(timer({ seconds: 90 }), '天井が落ちる', mark)).toBe(true);

    const [alarm] = timers.timers();
    expect(alarm).toMatchObject({
      alarmTitle: '天井が落ちる',
      alarmTime: 90,
      alarmPeerId: 'peer-me',
      initTimeStamp: 50_000,
      isSound: false,
      isPopUp: true,
      switchIdentifier: 'lever',
      switchPath: 'actions:0',
      switchPresser: 'hero',
      switchTrial: false,
    });
    expect([...alarm.targetPeerId].sort()).toEqual(['peer-gm', 'peer-me', 'peer-other']);
    expect(ObjectStore.instance.get('Alarm')).toBeNull();
  });

  it('shows a countdown for the presser to the presser and the masters alone', () => {
    timers.start(timer({ audience: 'presser' }), '罠', { ...mark, trial: true });

    const [alarm] = timers.timers();
    expect([...alarm.targetPeerId].sort()).toEqual(['peer-gm', 'peer-me']);
    expect(alarm.switchTrial).toBe(true);
  });

  it('starts none past as many as a room runs at once, until one has run out', () => {
    vi.useFakeTimers({ now: 0 });
    for (let count = 0; count < MAX_SWITCH_TIMERS; count++) {
      expect(timers.start(timer({ seconds: count === 0 ? 1 : 60 }), `タイマー${count}`, mark)).toBe(true);
    }

    expect(timers.start(timer(), 'あふれた', mark)).toBe(false);
    vi.setSystemTime(1_000);
    expect(timers.start(timer(), '空いた', mark)).toBe(true);
    expect(timers.timers()).toHaveLength(MAX_SWITCH_TIMERS + 1);
  });

  it('clears away a countdown that ran out a while ago as the next starts, leaving one that ran out lately', () => {
    vi.useFakeTimers({ now: 0 });
    timers.start(timer({ seconds: 1 }), '古い', mark);
    vi.setSystemTime(1_000 + SWITCH_TIMER_LINGER_MS - 1);
    timers.start(timer({ seconds: 1 }), '新しい', mark);
    expect(timers.timers().map((alarm) => alarm.alarmTitle)).toEqual(['古い', '新しい']);

    vi.setSystemTime(1_000 + SWITCH_TIMER_LINGER_MS + 1);
    timers.start(timer(), '次', mark);

    expect(timers.timers().map((alarm) => alarm.alarmTitle)).toEqual(['新しい', '次']);
  });

  it('stops every countdown under a title, leaving the others and the room alarm, and none for a blank title', () => {
    const roomAlarm = new Alarm('Alarm');
    roomAlarm.initialize();
    roomAlarm.alarmTitle = '天井';
    timers.start(timer(), '天井', mark);
    timers.start(timer(), '天井', mark);
    timers.start(timer(), '扉', mark);
    timers.start(timer(), '', mark);

    timers.stop('  ');
    expect(timers.timers()).toHaveLength(4);
    timers.stop(' 天井 ');

    expect(timers.timers().map((alarm) => alarm.alarmTitle)).toEqual(['扉', '']);
    expect(ObjectStore.instance.get('Alarm')).toBe(roomAlarm);
  });

  it('has the seat that started a countdown do what it holds, or a master once that seat has left', () => {
    timers.start(timer(), '天井', mark);
    const [alarm] = timers.timers();

    expect(timers.runnerOf(alarm)).toBe('peer-me');
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([other, master]);
    expect(timers.runnerOf(alarm)).toBe('peer-gm');
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([other]);
    expect(timers.runnerOf(alarm)).toBeNull();
  });
});
