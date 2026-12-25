import { TestBed } from '@angular/core/testing';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { AgentKindTools } from '@axe/features/agent-tools/agent-kind-tools.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const signal = new AbortController().signal;

describe('AgentProgressKinds', () => {
  let tools: AgentKindTools;

  const call = (tool: string, args: Record<string, unknown>) =>
    tools.handlers[tool]({ kind: 'progress-clock', ...args }, { signal }) as Record<string, unknown>;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(null);
    tools = TestBed.inject(AgentKindTools);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('makes a clock for the game master, moves it and takes it away', () => {
    const made = call('create_object', { fields: { name: '警備', segments: 4, colour: '#336699' } });
    expect(made).toMatchObject({ name: '警備', segments: 4, filled: 0, colour: '#336699', master_only: false });

    expect(call('act_on_object', { id: '警備', action: 'move', args: { by: 9 } })).toMatchObject({
      filled: 4,
      segments: 4,
      full: true,
    });

    call('remove_object', { id: '警備' });
    expect(call('list_objects', {})).toEqual([]);
  });

  it('lets a player move only a clock open to players, and shows them none kept to the game master', () => {
    call('create_object', { fields: { name: '警備' } });
    call('create_object', { fields: { name: '儀式', players_move: true } });
    call('create_object', { fields: { name: '黒幕', master_only: true } });
    PeerCursor.myCursor.role = PeerRole.Player;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);

    expect(call('list_objects', {})).toHaveLength(2);
    expect(() => call('act_on_object', { id: '警備', action: 'move', args: { by: 1 } })).toThrow(/game master's/);
    expect(call('act_on_object', { id: '儀式', action: 'move', args: { by: 1 } })).toMatchObject({ filled: 1 });
  });

  it('refuses a colour the picker does not write, and a clock kept to the game master on an older server', () => {
    vi.spyOn(TestBed.inject(ServerFeaturesService), 'supports').mockReturnValue(false);

    expect(() => call('create_object', { fields: { colour: 'red' } })).toThrow(/#rrggbb/);
    expect(() => call('create_object', { fields: { master_only: true } })).toThrow(/too old/);
    expect(call('list_objects', {})).toEqual([]);
  });
});
