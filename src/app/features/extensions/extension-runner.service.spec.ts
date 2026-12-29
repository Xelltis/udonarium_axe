import { TestBed } from '@angular/core/testing';
import { AgentToolRunner } from '@axe/application/agent/agent-tool-runner.service';
import type { HeldExtension } from '@axe/application/extension/extension-shelf.service';
import { AGENT_TOOLS } from '@axe/core/agent/agent-tools';
import { GameCharacter } from '@axe/domain/character/game-character';
import { MOST_CHANGES } from '@axe/domain/extension/extension-rules';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import {
  ExtensionRunnerService,
  isForExtensions,
  toolsAskedFor,
} from '@axe/features/extensions/extension-runner.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

function held(tools: readonly string[], granted: readonly string[] = tools): HeldExtension {
  const manifest = {
    id: 'a',
    name: 'A',
    version: '',
    description: '',
    author: '',
    entry: 'index.html',
    tools,
    hosts: [],
  };
  return { id: 'a', manifest, url: '', files: {}, granted, hosts: [], addedAt: 0 };
}

describe('ExtensionRunnerService', () => {
  let runner: ExtensionRunnerService;
  const never = new AbortController().signal;
  const codeOf = async (extension: HeldExtension, tool: string, args: unknown = {}) => {
    const { outcome } = await runner.call(extension, tool, args, never);
    return outcome.ok ? 'ok' : outcome.error.code;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor().role = PeerRole.Player;
    runner = TestBed.inject(ExtensionRunnerService);
  });

  it('runs what was asked for and granted, and says why it does not run anything else', async () => {
    const run = vi.spyOn(TestBed.inject(AgentToolRunner), 'run');
    GameCharacter.create('三島', 1, '');
    expect(await codeOf(held(['list_pieces']), 'list_pieces')).toBe('ok');
    run.mockClear();
    expect(await codeOf(held([]), 'list_pieces')).toBe('not_allowed');
    expect(await codeOf(held(['send_chat'], []), 'send_chat', { text: 'x' })).toBe('not_allowed');
    expect(await codeOf(held(['no_such']), 'no_such')).toBe('unknown_tool');
    expect(await codeOf(held(['constructor']), 'constructor')).toBe('unknown_tool');
    expect(await codeOf(held(['list_pieces']), 'list_pieces', 'words')).toBe('invalid_input');
    expect(run).not.toHaveBeenCalled();
  });

  it('gives no extension a tool that takes a file of this computer, keeps one, waits, or reaches out by itself', async () => {
    const withheld = AGENT_TOOLS.filter((tool) => !isForExtensions(tool)).map(({ name }) => name);
    expect(withheld).toEqual(expect.arrayContaining(['wait_for_events']));
    for (const name of withheld) expect(await codeOf(held([name]), name)).toBe('unknown_tool');
    expect(toolsAskedFor([...withheld, 'send_chat', 'get_room']).map(({ name }) => name)).toEqual([
      'get_room',
      'send_chat',
    ]);
  });

  it('may do no more than the seat it runs on', async () => {
    const master = AGENT_TOOLS.find((tool) => tool.access === 'gm' && isForExtensions(tool))!;
    expect(await codeOf(held([master.name]), master.name)).not.toBe('ok');
    PeerCursor.myCursor.role = PeerRole.Guest;
    expect(await codeOf(held(['send_chat']), 'send_chat', { text: 'x' })).toBe('not_allowed');
  });

  it('is stopped once it changes too much in a while, and may go on reading as much as it likes', async () => {
    vi.spyOn(TestBed.inject(AgentToolRunner), 'run').mockResolvedValue({ ok: true, value: null });
    const extension = held(['send_chat', 'get_room']);
    for (let at = 0; at < MOST_CHANGES; at++) {
      await runner.call(extension, 'send_chat', { text: 'x' }, never);
      await runner.call(extension, 'get_room', {}, never);
    }
    expect((await runner.call(extension, 'get_room', {}, never)).isWild).toBe(false);
    const { outcome, isWild } = await runner.call(extension, 'send_chat', { text: 'x' }, never);
    expect([outcome.ok, isWild]).toEqual([false, true]);
  });
});
