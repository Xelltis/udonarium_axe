import { TestBed } from '@angular/core/testing';
import { AgentActivity } from '@axe/application/agent/agent-activity.service';
import { AgentViews } from '@axe/application/agent/agent-views.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { diceRolled$ } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { resetPeerContextProvider, setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { CHAT_COLORS } from '@axe/domain/chat/chat-decoration';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { AgentChatTools, type AgentSaid } from '@axe/features/agent-tools/agent-chat-tools.service';
import { keepPlayersToOwnPieces, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import type GameSystemClass from 'bcdice/lib/game_system';

const signal = new AbortController().signal;
/**
 * A dice system whose pattern takes almost anything, as the plain dice bot's does, and that rolls
 * `NdM` and nothing else.
 */
const DICE = {
  ID: 'DiceBot',
  NAME: 'DiceBot',
  COMMAND_PATTERN: /^\S/,
  eval: (command: string) => (/^S?\d*D\d+/i.test(command) ? { text: `(${command}) ＞ 7`, secret: false } : null),
} as unknown as GameSystemClass;

describe('AgentChatTools', () => {
  let tools: AgentChatTools;
  let main: ChatTab;

  function call(tool: string, args: Record<string, unknown>): Promise<AgentSaid> {
    return tools.handlers[tool](args, { signal }) as Promise<AgentSaid>;
  }

  function said(): ChatMessage[] {
    return [...main.chatMessages];
  }

  beforeEach(() => {
    setPeerContextProvider({
      peerContext: { userId: 'ai-gm-user' } as IPeerContext,
      peerContexts: [],
      peerIds: [],
      peerId: 'ai-gm-peer',
    });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.name = 'AI GM';
    PeerCursor.myCursor.userId = 'ai-gm-user';
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    const table = new GameTable();
    table.width = 10;
    table.height = 10;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    main = new ChatTab();
    main.name = 'メイン';
    main.initialize();
    ChatTabList.instance.addChatTab(main);
    new DiceBot('DiceBot').initialize();
    vi.spyOn(DiceBot, 'loadGameSystemAsync').mockResolvedValue(DICE);
    // What stands in for a system until its code is fetched rolls nothing, so a tool may not go by it.
    const standIn = { ...DICE, COMMAND_PATTERN: null, eval: () => null } as unknown as GameSystemClass;
    vi.spyOn(DiceBot, 'gameSystemForLineAsync').mockResolvedValue(standIn);
    tools = TestBed.inject(AgentChatTools);
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    resetPeerContextProvider();
    vi.useRealTimers();
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('says a line as the seat, marked for everyone as the AI’s, and waits for no dice where it rolls none', async () => {
    const result = await call('send_chat', { text: 'ようこそ、冒険者たち' });

    expect(result.note).toBeUndefined();
    expect(result.lines).toEqual([
      expect.objectContaining({ speaker: 'AI GM', text: 'ようこそ、冒険者たち', by_ai: true }),
    ]);
    expect(result.dice).toEqual([]);
    const [line] = said();
    expect(line.isByAi).toBe(true);
    expect(line.toXml()).toContain('via="ai"');
  });

  it('marks nothing said outside a call of the AI', () => {
    const line = TestBed.inject(ChatMessageService).sendSystemMessageToTab(main, 'お知らせ');
    expect(line.isByAi).toBe(false);
    expect(line.toXml()).not.toContain('via=');
  });

  it('speaks as a piece, and whispers to a seat by its name', async () => {
    const goblin = GameCharacter.create('ゴブリン', 1, '');
    goblin.location = { name: 'table', x: 0, y: 0 };
    goblin.update();

    const result = await call('send_chat', { text: 'ギギッ', as: 'ゴブリン', to: 'AI GM' });

    expect(result.lines[0]).toMatchObject({ speaker: expect.stringContaining('ゴブリン'), to: ['AI GM'] });
    expect(said()[0].sendTo).toEqual(['ai-gm-user']);
  });

  it('says a line as a piece in the colour it speaks in', async () => {
    const goblin = GameCharacter.create('ゴブリン', 1, '');
    goblin.location = { name: 'table', x: 0, y: 0 };
    goblin.chatColorCode = ['#111111', '#222222', '#333333'];
    goblin.chatColorSlot = 1;
    goblin.update();

    await call('send_chat', { text: 'ギギッ', as: 'ゴブリン' });

    expect(said()[0].messColor).toBe('#222222');
  });

  it('says a line as a piece in the bubble of its first colour, or in the bubble written in the line', async () => {
    const goblin = GameCharacter.create('ゴブリン', 1, '');
    goblin.location = { name: 'table', x: 0, y: 0 };
    goblin.chatBubbleLight = ['#ffeeee', '', ''];
    goblin.chatBubbleDark = ['#330000', '', ''];
    goblin.update();

    await call('send_chat', { text: 'ギギッ', as: 'ゴブリン' });
    await call('send_chat', { text: '[吹き出し:緑]グルル', as: 'ゴブリン' });

    expect(said().map((line) => [line.text, line.messBubbleLight, line.messBubbleDark])).toEqual([
      ['ギギッ', '#ffeeee', '#330000'],
      ['グルル', CHAT_COLORS.green, CHAT_COLORS.green],
    ]);
  });

  it('says a line in the colour written for the writing in its bubble', async () => {
    await call('send_chat', { text: '[bubble:#335/white]グルル' });

    expect(said().map((line) => [line.text, line.messColor, line.messBubbleDark])).toEqual([
      ['グルル', CHAT_COLORS.white, '#333355'],
    ]);
  });

  it('reads a turn command written after a bubble’s colour as it reads one at the start', async () => {
    await expect(call('send_chat', { text: '[吹き出し:桃]&RN 次のラウンドです' })).rejects.toThrow(/line of its own/);
    expect(said()).toEqual([]);
  });

  it('is shown typing next in the tab and as the speaker of its own last line, not of one a tool says for it', async () => {
    const activity = TestBed.inject(AgentActivity);
    const goblin = GameCharacter.create('ゴブリン', 1, '');
    goblin.location = { name: 'table', x: 0, y: 0 };
    goblin.update();

    await call('send_chat', { text: 'ギギッ', as: 'ゴブリン' });
    expect(activity.voice()).toEqual({ tab: main.identifier, speaker: goblin.identifier, to: '' });
    await tools.say('補足です', '', '', '');
    expect(activity.voice()).toEqual({ tab: main.identifier, speaker: goblin.identifier, to: '' });
    await call('send_chat', { text: 'ようこそ' });
    expect(activity.voice()).toEqual({ tab: main.identifier, speaker: PeerCursor.myCursor.identifier, to: '' });
    await call('send_chat', { text: 'こっそり', to: 'AI GM' });
    expect(activity.voice()).toEqual({
      tab: main.identifier,
      speaker: PeerCursor.myCursor.identifier,
      to: PeerCursor.myCursor.identifier,
    });
    activity.reset();
  });

  it('whispers to the seat that owns a piece named, and refuses a piece no seat here owns', async () => {
    vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({ userId: 'ai-gm-user' } as IPeerContext);
    const player = new PeerCursor();
    player.name = 'プレイヤー1';
    player.userId = 'player-user';
    player.initialize();
    const hero = GameCharacter.create('アリス', 1, '');
    hero.location = { name: 'table', x: 0, y: 0 };
    hero.owner = 'player-user';
    hero.update();
    const goblin = GameCharacter.create('ゴブリン', 1, '');
    goblin.location = { name: 'table', x: 50, y: 0 };
    goblin.update();
    const left = new PeerCursor();
    left.name = 'AI GM';
    left.initialize();
    const synced = left.toContext();
    left.apply({ ...synced, syncData: { ...synced.syncData, userId: 'ai-gm-user' } });
    expect(PeerCursor.findByUserId('ai-gm-user')).toBe(left);
    const mine = GameCharacter.create('村長', 1, '');
    mine.location = { name: 'table', x: 100, y: 0 };
    mine.owner = 'ai-gm-user';
    mine.update();

    await call('send_chat', { text: '鍵は樽の中だ', to: 'アリス' });
    expect(said()[0].sendTo).toEqual(['player-user']);

    await expect(call('send_chat', { text: '聞こえるか', to: 'ゴブリン' })).rejects.toThrow(/would reach nobody/);
    await expect(call('send_chat', { text: '聞こえるか', to: '村長' })).rejects.toThrow(/would reach nobody/);
    expect(said()).toHaveLength(1);
  });

  it('does not speak as a piece whose sheet the seat may not open, which a line said as it would read and write', async () => {
    const dragon = GameCharacter.create('ドラゴン', 1, '');
    dragon.location = { name: 'table', x: 0, y: 0 };
    dragon.update();
    vi.spyOn(TestBed.inject(AgentViews), 'sheetOpen').mockReturnValue(false);

    await expect(call('send_chat', { text: '{体力}', as: 'ドラゴン' })).rejects.toThrow(
      'This seat may not open the sheet of ドラゴン, so it does not speak as it.'
    );
    await expect(call('send_chat', { text: ':体力-5', as: 'ドラゴン' })).rejects.toThrow(/does not speak as it/);
    expect(said()).toEqual([]);
  });

  it('speaks and checks as no piece the room keeps a player’s seat from speaking as, but as its own', async () => {
    sitAsPlayerInRoom('ai-pl-user');
    vi.spyOn(TestBed.inject(AgentViews), 'sheetOpen').mockReturnValue(true);
    const theirs = GameCharacter.create('よその戦士', 1, '');
    theirs.owner = 'someone';
    theirs.location = { name: 'table', x: 0, y: 0 };
    theirs.update();
    const own = GameCharacter.create('自分の戦士', 1, '');
    own.owner = 'ai-pl-user';
    own.location = { name: 'table', x: 0, y: 0 };
    own.update();
    keepPlayersToOwnPieces(true);
    try {
      const refusal =
        /keeps this seat to speaking as its own pieces and those everyone may use, so it does not speak as よその戦士/;
      await expect(call('send_chat', { text: 'やあ', as: 'よその戦士' })).rejects.toThrow(refusal);
      await expect(call('roll_dice', { command: '2d6', as: 'よその戦士' })).rejects.toThrow(refusal);
      await expect(call('check_chat', { text: 'やあ', as: 'よその戦士' })).rejects.toThrow(refusal);
      expect(said()).toEqual([]);

      await call('send_chat', { text: 'やあ', as: '自分の戦士' });
      expect(said().map((line) => line.sendFrom)).toEqual([own.identifier]);
    } finally {
      keepPlayersToOwnPieces(false);
    }
  });

  it('returns the dice bot’s answer with a line that rolls', async () => {
    const stop = diceRolled$.subscribe(() => undefined);
    const pending = call('roll_dice', { command: '2d6+1' });
    await vi.waitFor(() => expect(said()).toHaveLength(1));
    const answer = main.addMessage({
      from: 'System-BCDice',
      name: '<BCDice：AI GM>',
      text: '(2D6+1) ＞ 8',
      tag: 'system',
      timestamp: Date.now(),
    });
    diceRolled$.emit({ sourceMessageIdentifier: said()[0].identifier, resultMessageIdentifier: answer.identifier });

    const result = await pending;
    expect(result.dice).toEqual([expect.objectContaining({ text: '(2D6+1) ＞ 8' })]);
    stop();
  });

  it('refuses a turn command with words after it, saying nothing, and says one on its own', async () => {
    await expect(call('send_chat', { text: '&RN 次のラウンドです' })).rejects.toThrow(/line of its own/);
    expect(said()).toEqual([]);
  });

  it('refuses before saying anything a command the dice system does not read as a roll', async () => {
    await expect(call('roll_dice', { command: 'こんにちは' })).rejects.toThrow(/does not read こんにちは as a roll/);
    expect(said()).toEqual([]);
  });

  it('keeps a command the system reads as secret as it is, and puts S before one it does not', async () => {
    const dicebot = ObjectStore.instance.get<DiceBot>('DiceBot')!;
    vi.spyOn(dicebot, 'checkSecretDiceCommand').mockImplementation((_system, text) => /^S\d/i.test(text));
    vi.useFakeTimers();

    void call('roll_dice', { command: 'S2d6', secret: true }).catch(() => undefined);
    await vi.waitFor(() => expect(said()).toHaveLength(1));
    void call('roll_dice', { command: '1d20', secret: true }).catch(() => undefined);
    await vi.waitFor(() => expect(said()).toHaveLength(2));

    expect(said().map((line) => line.text)).toEqual(['S2d6', 'S1d20']);
    await vi.advanceTimersByTimeAsync(4000);
  });

  it('returns the line with a note, rather than failing, where the dice answer is slow', async () => {
    vi.useFakeTimers();
    const pending = call('roll_dice', { command: '2d6' });
    await vi.waitFor(() => expect(said()).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(4000);

    const result = await pending;
    expect(result.lines).toHaveLength(1);
    expect(result.dice).toEqual([]);
    expect(result.note).toMatch(/do not roll again/);
  });

  it('refuses to speak in a tab the seat may not speak in, saying nothing', async () => {
    PeerCursor.myCursor.role = PeerRole.Player;
    main.plCanSpeak = false;

    await expect(call('send_chat', { text: 'やあ', tab: 'メイン' })).rejects.toThrow(
      /may not speak in the chat tab メイン/
    );
    expect(said()).toEqual([]);
  });
});
