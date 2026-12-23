import { ObjectStore } from '@axe/core/sync/object-store';
import { Alarm } from '@axe/domain/alarm/alarm';
import type { SwitchDefinition } from '@axe/domain/tabletop/board-switch/switch-definition';
import { defaultSwitchDefinition, newSwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import { newSwitchWord, noSwitchHeard } from '@axe/domain/tabletop/board-switch/switch-heard';
import type { SwitchChoice, SwitchTimer } from '@axe/domain/tabletop/board-switch/switch-nested-action';
import {
  switchActionAt,
  switchActionPath,
  switchTimerEndsAt,
  switchTimerLeft,
  switchTimerRunner,
} from '@axe/domain/tabletop/board-switch/switch-timer';

describe('where an action stands in a switch', () => {
  const timer: SwitchTimer = { ...newSwitchAction('timer'), title: '天井' };
  const inner = newSwitchAction('say');
  const deepTimer: SwitchTimer = { ...newSwitchAction('timer'), title: '奥', actions: [inner] };
  const choice: SwitchChoice = {
    ...newSwitchAction('choice'),
    options: [
      { label: '開ける', actions: [], extra: {} },
      { label: '待つ', actions: [newSwitchAction('say'), deepTimer], extra: {} },
    ],
  };
  const definition: SwitchDefinition = {
    ...defaultSwitchDefinition(),
    actions: [newSwitchAction('say'), timer],
    offActions: [choice],
  };

  it('finds the very action the switch holds, in either list and inside what holds it', () => {
    expect(switchActionPath(definition, timer)).toBe('actions:1');
    expect(switchActionPath(definition, deepTimer)).toBe('offActions:0.1.1');
    expect(switchActionPath(definition, inner)).toBe('offActions:0.1.1.0.0');
    expect(switchActionPath(definition, { ...timer })).toBeNull();
  });

  it('leads back to the action a path was written for, as long as the switch holds it there', () => {
    for (const action of [timer, deepTimer, inner, choice]) {
      expect(switchActionAt(definition, switchActionPath(definition, action)!)).toBe(action);
    }
    expect(switchActionAt({ ...definition, offActions: [] }, 'offActions:0.1.1')).toBeNull();
  });

  it('finds an action done for a word the switch listens for, and leads back to it', () => {
    const waits: SwitchTimer = { ...newSwitchAction('timer'), title: '鐘' };
    const listens: SwitchDefinition = {
      ...definition,
      heard: { ...noSwitchHeard(), words: [newSwitchWord('甲'), { ...newSwitchWord('乙'), actions: [waits] }] },
    };

    expect(switchActionPath(listens, waits)).toBe('word1:0');
    expect(switchActionAt(listens, 'word1:0')).toBe(waits);
    expect(switchActionAt(definition, 'word1:0')).toBeNull();
  });

  it('leads nowhere from a path it could not have written', () => {
    for (const path of [
      '',
      'actions',
      'actions:',
      'steps:0',
      'actions:1:0',
      'actions:0.0',
      'offActions:0.1',
      'actions: 1',
      'actions:-1',
      'actions:1.x.0',
      'actions:0.0.0',
      'offActions:0.5.0',
      'actions:9',
    ]) {
      expect(switchActionAt(definition, path)).toBeNull();
    }
    expect(switchActionAt(definition, undefined as never)).toBeNull();
  });
});

describe('the seat that does what a countdown holds', () => {
  const seats = [
    { peerId: 'peer-c', gameMaster: true },
    { peerId: 'peer-a', gameMaster: false },
    { peerId: 'peer-b', gameMaster: true },
  ];

  it('is the seat that started it while it is in the room', () => {
    expect(switchTimerRunner('peer-a', seats)).toBe('peer-a');
  });

  it('is never a seat with no peer id yet, for a countdown no seat is known to have started', () => {
    expect(switchTimerRunner('', [{ peerId: '', gameMaster: false }, ...seats])).toBe('peer-b');
  });

  it('is otherwise the same master on every seat, whatever order each seat knows them in', () => {
    expect(switchTimerRunner('peer-gone', seats)).toBe('peer-b');
    expect(switchTimerRunner('peer-gone', [...seats].reverse())).toBe('peer-b');
    expect(switchTimerRunner('', seats)).toBe('peer-b');
  });

  it('is nobody where neither the starter nor a master is in the room', () => {
    expect(switchTimerRunner('peer-gone', [{ peerId: 'peer-a', gameMaster: false }])).toBeNull();
  });
});

describe('how long a countdown has left', () => {
  afterEach(() => {
    for (const alarm of ObjectStore.instance.getObjects(Alarm)) alarm.destroy();
  });

  function countdown(seconds: number, startedAt: unknown): Alarm {
    const alarm = new Alarm();
    alarm.initialize();
    alarm.alarmTime = seconds;
    alarm.initTimeStamp = startedAt as number;
    return alarm;
  }

  it('counts down from when it started, by the clock of the seat that started it', () => {
    const alarm = countdown(60, 10_000);

    expect(switchTimerEndsAt(alarm)).toBe(70_000);
    expect(switchTimerLeft(alarm, 25_000)).toBe(45_000);
    expect(switchTimerLeft(alarm, 90_000)).toBe(0);
  });

  it('never has more left than it runs for, however far behind a clock runs', () => {
    expect(switchTimerLeft(countdown(60, 10_000), 0)).toBe(60_000);
  });

  it('has run out already where its start is not a time', () => {
    expect(switchTimerLeft(countdown(60, 'soon'), Date.UTC(2026, 11, 16))).toBe(0);
    expect(switchTimerEndsAt(countdown(60, Number.NaN))).toBe(60_000);
  });
});
