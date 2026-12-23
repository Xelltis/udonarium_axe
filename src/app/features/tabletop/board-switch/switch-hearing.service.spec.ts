import { TestBed } from '@angular/core/testing';
import { ActiveChatTabService } from '@axe/application/chat/active-chat-tab.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { emitDiceRolled, emitMessageAdded, lineToHear$, LineToHearEvent } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { setNetworkIsolated } from '@axe/core/network/network-isolation';
import { ObjectStore } from '@axe/core/sync/object-store';
import { lazyLoadsSettled } from '@axe/core/util/lazy-loads';
import { Card } from '@axe/domain/card/card';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage, ChatMessageContext } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import {
  defaultSwitchDefinition,
  newSwitchAction,
  SwitchAction,
  SwitchDefinition,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import { newSwitchWord, noSwitchHeard, SwitchHeard, SwitchWord } from '@axe/domain/tabletop/board-switch/switch-heard';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { SwitchHeardEventHandlerService } from '@axe/features/tabletop/board-switch/switch-heard-event-handler.service';
import { MAX_LINES_WAITING, SwitchHearingService } from '@axe/features/tabletop/board-switch/switch-hearing.service';
import { SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';
import { SwitchTimerService } from '@axe/features/tabletop/board-switch/switch-timer.service';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const GRID = 50;

describe('SwitchHearingService', () => {
  let table: GameTable;
  let tab: ChatTab;
  let chat: ChatMessageService;
  /** The things out of sight a copy was set out of, by name. */
  let shown: string[];
  let asked: { line: LineToHearEvent; master: string }[];

  function say(text: string, delayMs = 0): SwitchAction {
    return { kind: 'say', text, delayMs, extra: {} };
  }

  function word(text: string, change: Partial<SwitchWord> = {}): SwitchWord {
    return { ...newSwitchWord(text), ...change };
  }

  function heardBy(words: SwitchWord[], change: Partial<SwitchHeard> = {}): SwitchHeard {
    return { ...noSwitchHeard(), words, ...change };
  }

  /** A card lying on the table with a switch that listens for words under it. */
  function cardHearing(name: string, words: SwitchWord[], change: Partial<SwitchDefinition> = {}): BoardSwitch {
    const card = Card.create(name, 'front', 'back');
    card.location = { name: 'table', x: 2 * GRID, y: 2 * GRID } as never;
    const made = new BoardSwitch();
    made.initialize();
    made.write({ ...defaultSwitchDefinition(), when: ['heard'], heard: heardBy(words), ...change });
    card.appendChild(made);
    return made;
  }

  /** A card the master keeps out of sight that shows a copy of itself on the board for a word. */
  function hiddenCard(name: string, heard: SwitchWord): Card {
    const card = Card.create(name, 'front', 'back');
    card.location = { name: 'table', x: 2 * GRID, y: 2 * GRID } as never;
    const made = new BoardSwitch();
    made.initialize();
    made.write({
      ...defaultSwitchDefinition(),
      when: ['heard'],
      heard: heardBy([heard]),
      actions: [{ ...newSwitchAction('reveal'), copy: true, target: { identifier: card.identifier, name } }],
    });
    card.appendChild(made);
    TestBed.inject(ConcealmentService).conceal(card);
    return card;
  }

  function lines(): string[] {
    return tab.chatMessages.map((line) => line.text);
  }

  /** Lets what was said be heard, and what it sets off be done. */
  async function settled(): Promise<void> {
    await lazyLoadsSettled();
    for (let round = 0; round < 12; round++) await new Promise((done) => setTimeout(done, 0));
  }

  /** Types a line at this seat, as the chat box sends it. */
  function type(text: string, sendFrom = PeerCursor.myCursor.identifier, to?: string): ChatMessage {
    return chat.sendMessage(tab, text, null, sendFrom, to)!;
  }

  /** Has the dice bot answer a line typed at this seat, as it does here or on a room server. */
  function answered(rolled: ChatMessage, text: string, change: ChatMessageContext = {}): ChatMessage {
    const answer = tab.addMessage({
      from: 'System-BCDice',
      originFrom: rolled.from,
      name: 'dice',
      timestamp: rolled.timestamp + 1,
      tag: 'DiceBot system',
      text,
      ...change,
    });
    emitDiceRolled({ sourceMessageIdentifier: rolled.identifier, resultMessageIdentifier: answer.identifier });
    return answer;
  }

  function seat(userId: string, role: PeerRole): PeerCursor {
    const cursor = new PeerCursor();
    cursor.userId = userId;
    cursor.name = userId;
    cursor.role = role;
    cursor.initialize();
    cursor.peerId = `${userId}-peer`;
    return cursor;
  }

  /** Puts this seat in a room kept by a server, along with the seats given. */
  function onServer(...others: PeerCursor[]): void {
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([PeerCursor.myCursor, ...others]);
    vi.spyOn(PeerCursor, 'findByPeerId').mockImplementation(
      (peerId) => [PeerCursor.myCursor, ...others].find((cursor) => cursor.peerId === peerId) ?? null
    );
    vi.spyOn(PeerCursor, 'findByUserId').mockImplementation(
      (userId) => [PeerCursor.myCursor, ...others].find((cursor) => cursor.userId === userId) ?? null
    );
  }

  /** Sits as somebody, playing or as the master. */
  function sitAs(userId: string, role: PeerRole): void {
    beMyself(userId);
    const cursor = PeerCursor.createMyCursor();
    cursor.userId = userId;
    cursor.name = userId;
    cursor.role = role;
    cursor.peerId = `${userId}-peer`;
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    sitAs('me', PeerRole.Player);
    table = new GameTable();
    table.width = 12;
    table.height = 12;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    tab = ChatTabList.instance.addChatTab('メイン');
    TestBed.inject(ActiveChatTabService).set(tab.identifier);
    chat = TestBed.inject(ChatMessageService);
    await TestBed.inject(SwitchPressService).fetchRunAhead();
    vi.spyOn(DiceBot, 'loadGameSystemAsync').mockResolvedValue(null as never);
    shown = [];
    vi.spyOn(TestBed.inject(ConcealmentService), 'copyOut').mockImplementation((thing) => {
      shown.push(thing.name);
      return thing;
    });
    asked = [];
    vi.spyOn(Network.instance, 'send').mockImplementation((message, to) => {
      const { eventName, data } = message as { eventName: string; data: LineToHearEvent };
      if (eventName === 'LINE_TO_HEAR') asked.push({ line: data, master: to ?? '' });
    });
    TestBed.inject(SwitchHeardEventHandlerService);
  });

  afterEach(async () => {
    await settled();
    vi.useRealTimers();
    vi.restoreAllMocks();
    setNetworkIsolated(false);
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
  });

  it('sets out one copy of a card out of sight for the row of an item table a player rolled, and for that row alone', async () => {
    hiddenCard('防弾盾', word(' → 防弾盾', { match: 'end' }));

    answered(type('ITEM'), 'アイテム表(1D100) → 57 → 上級防弾盾');
    await settled();
    expect(shown).toEqual([]);

    answered(type('ITEM'), 'アイテム表(1D100) → 42 → 防弾盾');
    await settled();
    expect(shown).toEqual(['防弾盾']);
  });

  it('does for each of twenty words what that word does, so one switch gives out twenty cards', async () => {
    const words = Array.from({ length: 20 }, (_, at) => word(`→ 品${at};`, { actions: [say(`札${at}`)] }));
    cardHearing('箱', words);

    answered(type('ITEM'), '表 → 品7;');
    answered(type('ITEM'), '表 → 品19;');
    await settled();

    expect(lines().filter((line) => line.startsWith('札'))).toEqual(['札7', '札19']);
  });

  it('answers a line at the seat that said it alone, and none that comes in from the room', async () => {
    cardHearing('扉', [word('開け', { actions: [say('ギィ')] })]);

    const come = tab.addMessage({ from: 'other', name: '他', timestamp: 1, text: '開け', senderRole: PeerRole.Player });
    emitMessageAdded({ tabIdentifier: tab.identifier, messageIdentifier: come.identifier });
    await settled();
    expect(lines()).toEqual(['開け']);

    type('開け');
    await settled();
    expect(lines()).toEqual(['開け', '開け', 'ギィ']);
  });

  it('hears nothing said to some alone, no secret roll nor its opening, no rewriting, and nothing while a recording plays', async () => {
    cardHearing('扉', [word('開け', { actions: [say('ギィ')] })]);
    seat('ally', PeerRole.Player);

    type('開け', PeerCursor.myCursor.identifier, 'ally');
    const secret = answered(type('閉じろ'), '開け', { tag: 'DiceBot system secret' });
    const written = type('閉じろ');
    await settled();
    secret.tag = 'DiceBot system';
    chat.editMessage(written, '開け', '', 2);
    await settled();
    expect(lines()).not.toContain('ギィ');

    setNetworkIsolated(true);
    type('開け');
    await settled();
    setNetworkIsolated(false);
    expect(lines()).not.toContain('ギィ');
  });

  it('goes off as the piece that said the line, or that rolled what it answers, else as whoever sits there', async () => {
    const hero = GameCharacter.create('勇者', 1, '');
    TestBed.inject(ChatSpeakerService).set('');
    cardHearing('扉', [word('開け', { actions: [say('はい')] })]);

    answered(type('1d6', hero.identifier), '→ 開け');
    await settled();
    type('開け');
    await settled();

    const replies = tab.chatMessages.filter((line) => line.text === 'はい');
    expect(replies.map((line) => line.sendFrom)).toEqual([hero.identifier, PeerCursor.myCursor.identifier]);
  });

  it('answers three lines said one after another three times over, in turn, though the switch was still going', async () => {
    cardHearing('鐘', [word('鳴れ', { actions: [say('ゴ'), say('ン', 1)] })]);

    type('鳴れ');
    type('鳴れ');
    type('鳴れ');
    await vi.waitFor(() => expect(lines().filter((line) => line === 'ン')).toHaveLength(3));

    expect(lines().slice(3)).toEqual(['ゴ', 'ン', 'ゴ', 'ン', 'ゴ', 'ン']);
  });

  it('answers a line said while it is still doing what it was pressed for once that is done', async () => {
    const bell = cardHearing('鐘', [word('鳴れ', { actions: [say('ゴーン')] })], {
      when: ['press', 'heard'],
      actions: [say('カチ'), say('カチン', 20)],
    });

    const pressed = TestBed.inject(SwitchPressService).press(bell);
    await vi.waitFor(() => expect(lines()).toEqual(['カチ']));
    type('鳴れ');
    await settled();
    expect(await pressed).toBe('pressed');
    await vi.waitFor(() => expect(lines()).toContain('ゴーン'));

    expect(lines()).toEqual(['カチ', '鳴れ', 'カチン', 'ゴーン']);
  });

  it('keeps so many lines waiting and no more, passing over the rest', async () => {
    cardHearing('鐘', [word('鳴れ', { actions: [say('ゴーン')] })]);

    for (let each = 0; each < MAX_LINES_WAITING + 5; each++) type('鳴れ');
    await settled();
    await settled();

    expect(lines().filter((line) => line === 'ゴーン')).toHaveLength(MAX_LINES_WAITING + 1);
  });

  it('lets one switch set off another with what it says, neither of two answering each other for ever', async () => {
    cardHearing('山', [word('ヤッホー', { actions: [say('オーイ')] })]);
    cardHearing('谷', [word('オーイ', { actions: [say('ヤッホー')] })]);

    type('ヤッホー');
    await settled();

    expect(lines()).toEqual(['ヤッホー', 'オーイ', 'ヤッホー']);
  });

  it('goes on five deep at most from the line said, in dice as in words', async () => {
    for (let each = 0; each < 8; each++) {
      cardHearing(`駒${each}`, [word(`<${each}>`, { actions: [say(`<${each + 1}>`)] })]);
    }

    type('<0>');
    await settled();

    expect(lines()).toEqual(['<0>', '<1>', '<2>', '<3>', '<4>', '<5>']);
  });

  it('counts the answer to a roll a switch made among what the switch did', async () => {
    cardHearing('賽', [word('振れ', { actions: [say('振った')] }), word('出目', { actions: [say('もう一度')] })]);

    type('振れ');
    await settled();
    answered(
      tab.chatMessages.find((line) => line.text === '振った')!,
      '出目 → 3'
    );
    await settled();

    expect(lines()).not.toContain('もう一度');
  });

  it('takes what a countdown says once it runs out for the doing of the line that started it', async () => {
    const count = { ...newSwitchAction('timer'), title: '鐘', seconds: 5, actions: [say('鳴れ')] };
    cardHearing('鐘', [word('鳴れ', { actions: [say('カチ'), count] })]);

    type('鳴れ');
    await settled();
    const [alarm] = TestBed.inject(SwitchTimerService).timers();
    await TestBed.inject(SwitchPressService).runOut(alarm);
    await settled();

    expect(lines()).toEqual(['鳴れ', 'カチ', '鳴れ']);
  });

  it('hears only on the table being looked at, and not on a face of a thing', async () => {
    const words = [word('開け', { actions: [say('ギィ')] })];
    cardHearing('扉', words).face = 'top';
    const elsewhere = new GameTable();
    elsewhere.initialize();
    const block = Terrain.create('遠くの扉', 1, 1, 1, '', '');
    block.appendChild(cardHearing('札', words));
    elsewhere.appendChild(block);

    type('開け');
    await settled();

    expect(lines()).not.toContain('ギィ');
  });

  it('answers in the tab the line was said in where the switch names none', async () => {
    const other = ChatTabList.instance.addChatTab('別');
    cardHearing('扉', [word('開け', { actions: [say('ギィ')] })]);

    chat.sendMessage(other, '開け', null, PeerCursor.myCursor.identifier);
    await settled();

    expect(other.chatMessages.map((line) => line.text)).toEqual(['開け', 'ギィ']);
    expect(lines()).toEqual([]);
  });

  describe('in a room kept by a server', () => {
    it('has one master’s seat hear for the things this seat does not know of, and hears for the rest itself', async () => {
      cardHearing('扉', [word('防弾盾', { actions: [say('ギィ')] })]);
      onServer(seat('gm-b', PeerRole.GameMaster), seat('gm-a', PeerRole.GameMaster));
      hiddenCard('防弾盾', word('防弾盾'));

      const rolled = type('ITEM');
      const answer = answered(rolled, '→ 防弾盾');
      await settled();

      expect(shown).toEqual([]);
      expect(lines()).toContain('ギィ');
      expect(asked.filter(({ line }) => line.line === answer.identifier)).toEqual([
        {
          line: { line: answer.identifier, rolled: rolled.identifier, trail: { chain: [], presser: '', seat: '' } },
          master: 'gm-a-peer',
        },
      ]);
    });

    it('asks nobody where no master is there, or where nothing is kept from this seat', async () => {
      const master = seat('gm-a', PeerRole.GameMaster);
      onServer(master);
      type('防弾盾');
      await settled();
      expect(asked).toEqual([]);

      vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([PeerCursor.myCursor]);
      hiddenCard('防弾盾', word('防弾盾'));
      type('防弾盾');
      await settled();
      expect(asked).toEqual([]);
    });

    describe('at the master’s seat', () => {
      let player: PeerCursor;

      beforeEach(() => {
        PeerCursor.myCursor.destroy();
        sitAs('gm', PeerRole.GameMaster);
        player = seat('pl', PeerRole.Player);
        onServer(player);
      });

      function playerSaid(text: string, change: ChatMessageContext = {}): ChatMessage {
        return tab.addMessage({
          from: 'pl',
          name: 'pl',
          timestamp: Date.now(),
          text,
          senderRole: PeerRole.Player,
          sendFrom: player.identifier,
          ...change,
        });
      }

      function askToHear(line: string, from = player.peerId, rolled = ''): void {
        lineToHear$.emit({ line, rolled, trail: { chain: [], presser: '', seat: '' }, from });
      }

      it('has what the player does not know of hear the line once, and leaves the rest to the player', async () => {
        cardHearing('扉', [word('防弾盾', { actions: [say('ギィ')] })]);
        hiddenCard('防弾盾', word('防弾盾'));
        const line = playerSaid('防弾盾');

        askToHear(line.identifier);
        askToHear(line.identifier);
        await settled();

        expect(shown).toEqual(['防弾盾']);
        expect(lines()).toEqual(['防弾盾']);
      });

      it('speaks for the player, whose line it is, rather than as the master', async () => {
        const card = hiddenCard('防弾盾', word('防弾盾'));
        const held = card.children.find((child) => child instanceof BoardSwitch) as BoardSwitch;
        held.write({ ...held.def, actions: [say('見つけた')] });
        const hero = GameCharacter.create('勇者', 1, '');

        askToHear(playerSaid('防弾盾', { sendFrom: hero.identifier }).identifier);
        await settled();
        askToHear(playerSaid('防弾盾').identifier);
        await settled();

        const [asHero, asPlayer] = tab.chatMessages.filter((line) => line.text === '見つけた');
        expect(asHero.name).toBe('勇者');
        expect(asPlayer.name).toBe('pl');
      });

      it('waits for a line that has not come in yet, and hears nothing for one that is not the player’s', async () => {
        hiddenCard('防弾盾', word('防弾盾'));
        const mine = tab.addMessage({ from: 'other', name: '他', timestamp: 1, text: '防弾盾' });
        askToHear(mine.identifier);
        askToHear('late-line');
        askToHear('no-such-seat', 'nobody-peer');
        await settled();
        expect(shown).toEqual([]);

        const late = new ChatMessage('late-line');
        for (const [name, value] of Object.entries({ from: 'pl', name: 'pl', timestamp: '2' })) {
          late.setAttribute(name, value);
        }
        late.value = '防弾盾';
        late.initialize();
        tab.appendChild(late);
        emitMessageAdded({ tabIdentifier: tab.identifier, messageIdentifier: 'late-line' });
        await settled();
        expect(shown).toEqual(['防弾盾']);
      });
    });
  });

  it('hears for nobody at a player’s seat, whoever asks', async () => {
    const service = TestBed.inject(SwitchHearingService);
    hiddenCard('防弾盾', word('防弾盾'));
    const other = seat('pl', PeerRole.Player);
    onServer(other);
    const line = tab.addMessage({ from: 'pl', name: 'pl', timestamp: 1, text: '防弾盾' });

    await service.hearFor({
      line: line.identifier,
      rolled: '',
      trail: { chain: [], presser: '', seat: '' },
      from: other.peerId,
    });
    await settled();

    expect(shown).toEqual([]);
  });
});
