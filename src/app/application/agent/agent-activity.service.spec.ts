import { TestBed } from '@angular/core/testing';
import { AGENT_AT_WORK_MS, AgentActivity } from '@axe/application/agent/agent-activity.service';
import { agentToolOf } from '@axe/core/agent/agent-tools';

describe('AgentActivity', () => {
  let activity: AgentActivity;
  const sendChat = agentToolOf('send_chat')!;
  const readChat = agentToolOf('read_chat')!;
  const wait = agentToolOf('wait_for_events')!;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    activity = TestBed.inject(AgentActivity);
  });

  afterEach(() => {
    activity.reset();
    vi.useRealTimers();
  });

  it('counts the AI at work from a call until a while after the last came back, naming the tool it called', () => {
    expect(activity.state()).toEqual({ kind: 'idle', tool: null, changing: false });

    const done = activity.begin(readChat, false);
    expect(activity.state()).toEqual({ kind: 'working', tool: 'read_chat', changing: false });
    vi.advanceTimersByTime(60_000);
    expect(activity.state().kind).toBe('working');

    done();
    vi.advanceTimersByTime(AGENT_AT_WORK_MS - 1);
    expect(activity.state()).toEqual({ kind: 'working', tool: 'read_chat', changing: false });
    vi.advanceTimersByTime(1);
    expect(activity.state()).toEqual({ kind: 'idle', tool: null, changing: false });
  });

  it('counts it waiting while it calls only a wait, at work a while once the wait comes back, and waiting again as it calls one', () => {
    activity.begin(readChat, false)();
    const waited = activity.begin(wait, false);
    expect(activity.state()).toEqual({ kind: 'waiting', tool: null, changing: false });
    vi.advanceTimersByTime(60_000);
    expect(activity.state().kind).toBe('waiting');

    waited();
    expect(activity.state()).toEqual({ kind: 'working', tool: null, changing: false });
    vi.advanceTimersByTime(5_000);
    activity.begin(wait, false);
    expect(activity.state().kind).toBe('waiting');
  });

  it('tells it changes the room only for a call that may change it, and for the while after one came back', () => {
    const said = activity.begin(sendChat, true);
    expect(activity.state()).toEqual({ kind: 'working', tool: 'send_chat', changing: true });
    said();
    vi.advanceTimersByTime(10_000);
    activity.begin(readChat, false)();
    expect(activity.state()).toEqual({ kind: 'working', tool: 'read_chat', changing: true });
    vi.advanceTimersByTime(AGENT_AT_WORK_MS - 10_000);
    expect(activity.state()).toEqual({ kind: 'working', tool: 'read_chat', changing: false });

    activity.begin(sendChat, false)();
    expect(activity.state().changing).toBe(false);
  });

  it('counts it waiting again as a turn ends, forgetting the tool and the while after its last call', () => {
    activity.begin(sendChat, true)();
    activity.backToWaiting();
    expect(activity.state()).toEqual({ kind: 'idle', tool: null, changing: false });
  });

  it('remembers where it spoke, and forgets that and every call still running once reset, holding no timer', () => {
    activity.spoke({ tab: 'main', speaker: 'goblin', to: '' });
    expect(activity.voice()).toEqual({ tab: 'main', speaker: 'goblin', to: '' });
    const running = activity.begin(sendChat, true);
    activity.begin(readChat, false)();
    expect(vi.getTimerCount()).toBe(1);

    activity.reset();
    running();
    expect(activity.state()).toEqual({ kind: 'idle', tool: null, changing: false });
    expect(activity.voice()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});
