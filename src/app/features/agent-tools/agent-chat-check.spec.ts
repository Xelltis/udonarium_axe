import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AgentViews } from '@axe/application/agent/agent-views.service';
import { ChatLintService } from '@axe/application/chat/chat-lint.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { diceRolled$ } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { setNetworkIsolated } from '@axe/core/network/network-isolation';
import { networkMessage$ } from '@axe/core/network/network-messaging';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { resetPeerContextProvider, setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ObjectStore } from '@axe/core/sync/object-store';
import { delay } from '@axe/core/util/delay';
import { GameCharacter } from '@axe/domain/character/game-character';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { DataElement } from '@axe/domain/data/data-element';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { type AgentChatCheck, AgentChatTools } from '@axe/features/agent-tools/agent-chat-tools.service';
import { ChatSendService } from '@axe/features/chat/chat-send.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import type GameSystemClass from 'bcdice/lib/game_system';

const signal = new AbortController().signal;
/** A dice system that rolls `NdM` and nothing else. */
const DICE = {
  ID: 'DiceBot',
  NAME: 'DiceBot',
  COMMAND_PATTERN: /^\S/,
  eval: (command: string) => (/^S?\d*D\d+/i.test(command) ? { text: `(${command}) ＞ 7`, secret: false } : null),
} as unknown as GameSystemClass;

describe('AgentChatTools check_chat', () => {
  let tools: AgentChatTools;
  let main: ChatTab;
  let goblin: GameCharacter;
  let stamina: DataElement;

  /**
   * Has what this device sends dispatched here as it is sent, instead of queued to go out a moment
   * later, so that nothing the setup writes is still on its way when a test starts listening, and a
   * listener hears exactly what is sent after it starts.
   */
  function sendAtOnce(): void {
    setNetworkIsolated(true);
  }

  /** The settings a room in play holds from its start, which a check reads and a bare test room makes as it is read. */
  function holdRoomSettings(): void {
    expect(Config.instance).toBeDefined();
    expect(StatusAilmentCatalog.instance).toBeDefined();
  }

  function check(args: Record<string, unknown>): Promise<AgentChatCheck> {
    return tools.handlers['check_chat'](args, { signal }) as Promise<AgentChatCheck>;
  }

  beforeEach(() => {
    sendAtOnce();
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
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        {
          provide: TRANSLATE_FN,
          useValue: (key: string, params?: Record<string, unknown>) =>
            params ? `${key} ${JSON.stringify(params)}` : key,
        },
      ],
    });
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
    vi.spyOn(DiceBot, 'loadedGameSystem').mockReturnValue(DICE);
    goblin = GameCharacter.create('ゴブリン', 1, '');
    goblin.location = { name: 'table', x: 0, y: 0 };
    goblin.update();
    stamina = DataElement.create('体力', 12, { type: 'numberResource', currentValue: 10 });
    goblin.detailDataElement!.appendChild(stamina);
    goblin.detailDataElement!.appendChild(DataElement.create('武器修正', 3, {}));
    tools = TestBed.inject(AgentChatTools);
  });

  afterEach(() => {
    setNetworkIsolated(false);
    Config.forget();
    PeerCursor.myCursor = null!;
    resetPeerContextProvider();
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('answers what the chat box finds in a line, in the seat’s language, and what its references come to', async () => {
    const text = '2d6+{武器修正} 斬る {魅力値}';

    const checked = await check({ text, as: 'ゴブリン' });

    expect(checked.ok).toBe(true);
    expect(checked.findings).toContainEqual({
      from: text.indexOf('{魅力値}'),
      to: text.indexOf('{魅力値}') + '{魅力値}'.length,
      text: '{魅力値}',
      severity: 'warning',
      code: 'ref.unknownKept',
      message: 'feature.chat.lint.ref.unknownKept {"name":"魅力値"}',
    });
    expect(checked.references).toContainEqual({
      from: text.indexOf('{武器修正}'),
      to: text.indexOf('{武器修正}') + '{武器修正}'.length,
      text: '{武器修正}',
      value: '3',
    });
  });

  it('finds what the chat box finds, through the same check, as a line or as the lines of a palette', async () => {
    const watch = vi.spyOn(TestBed.inject(ChatLintService), 'watch');
    const text = ':魔力-1\n{魅力値}';

    const asLine = await check({ text, as: 'ゴブリン' });
    const asPalette = await check({ text, as: 'ゴブリン', palette: true });

    expect(watch).toHaveBeenNthCalledWith(1, expect.objectContaining({ path: 'chatWindow', mode: 'chat' }));
    expect(watch).toHaveBeenNthCalledWith(2, expect.objectContaining({ path: 'palette', mode: 'palette' }));
    const typed = TestBed.inject(ChatLintService).watch({
      text: computed(() => text),
      sendFrom: computed(() => goblin.identifier),
      gameType: computed(() => 'DiceBot'),
      path: 'palette',
      mode: 'palette',
      tabIdentifier: computed(() => main.identifier),
    });
    expect(asPalette.findings.map((found) => found.code)).toEqual(typed.diagnostics().map((found) => found.code));
    expect(asPalette.findings.map((found) => found.code)).toContain('ref.unknownEmptied');
    expect(asLine.findings.map((found) => found.code)).toContain('res.unknownStatus');
    expect(asLine.ok).toBe(false);
  });

  it('says, rolls and changes nothing, and shows nobody the seat typing', async () => {
    holdRoomSettings();
    await delay();
    const sendLine = vi.spyOn(TestBed.inject(ChatSendService), 'send');
    const sendOut = vi.spyOn(Network.instance, 'send');
    const heard: string[] = [];
    const stopHearing = networkMessage$.subscribe((message) => {
      const about = message.data as { aliasName?: string; identifier?: string } | null;
      heard.push(`${message.eventName} ${about?.aliasName ?? ''} ${about?.identifier ?? ''}`.trim());
    });
    const rolled: string[] = [];
    const stopRolls = diceRolled$.subscribe(({ sourceMessageIdentifier }) => rolled.push(sourceMessageIdentifier));
    const added: string[] = [];
    const stopLines = TestBed.inject(ObjectChangeService).messageAdded$.subscribe(({ messageIdentifier }) =>
      added.push(messageIdentifier)
    );
    const written: string[] = [];
    const stopWrites = TestBed.inject(ObjectChangeService).writingMessage$.subscribe(({ tabIdentifier }) =>
      written.push(tabIdentifier)
    );
    try {
      const checked = await check({ text: '2d6+{武器修正} :体力-5 &毒/2 t:体力-1', as: 'ゴブリン' });
      await delay();

      expect(checked.findings).toBeDefined();
      expect(sendLine).not.toHaveBeenCalled();
      expect(sendOut).not.toHaveBeenCalled();
      expect(heard).toEqual([]);
      expect(rolled).toEqual([]);
      expect(added).toEqual([]);
      expect(written).toEqual([]);
      expect(main.chatMessages).toEqual([]);
      expect(stamina.currentValue).toBe(10);
      expect(goblin.buffs.list()).toEqual([]);
    } finally {
      stopHearing();
      stopRolls();
      stopLines();
      stopWrites();
    }
  });

  it('refuses a speaker and a tab as send_chat does, checking nothing', async () => {
    const watch = vi.spyOn(TestBed.inject(ChatLintService), 'watch');
    vi.spyOn(TestBed.inject(AgentViews), 'sheetOpen').mockReturnValue(false);

    await expect(check({ text: '{武器修正}', as: 'ゴブリン' })).rejects.toThrow(
      'This seat may not open the sheet of ゴブリン, so it does not speak as it.'
    );
    await expect(check({ text: '{武器修正}', as: 'ドラゴン' })).rejects.toThrow(
      'There is no piece named ドラゴン that this seat can see.'
    );
    PeerCursor.myCursor.role = PeerRole.Player;
    main.plCanSpeak = false;
    await expect(check({ text: 'やあ', tab: 'メイン' })).rejects.toThrow(/may not speak in the chat tab メイン/);
    expect(watch).not.toHaveBeenCalled();
  });
});
