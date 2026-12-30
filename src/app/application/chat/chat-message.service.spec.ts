import { inject, TestBed } from '@angular/core/testing';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { MyDiceService } from '@axe/application/dice/my-dice.service';
import {
  diceTableMessage$,
  lineSaid$,
  LineSaidEvent,
  resourceEditMessage$,
  sendMessage$,
} from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { IPeerContext } from '@axe/core/network/peer-context';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { setPortraitNameOf } from '@axe/domain/character/character-portrait';
import { GameCharacter } from '@axe/domain/character/game-character';
import { CHAT_COLORS } from '@axe/domain/chat/chat-decoration';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { OPEN_STAMP_RULES, withStampsAllowed, withStampUseOn } from '@axe/domain/chat/stamp-rules';
import { DEFAULT_SYSTEM_NOTICES, NOTICE_OFF, withNoticeRoute } from '@axe/domain/chat/system-notices';
import { DataElement } from '@axe/domain/data/data-element';
import { decodeDiceLook, PLAIN_DICE_LOOK } from '@axe/domain/dice/dice-3d/dice-look';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatMessageService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, ChatMessageService],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should ...', inject([ChatMessageService], (service: ChatMessageService) => {
    expect(service).toBeTruthy();
  }));

  describe('a guest on a room server speaking as whoever they last spoke as', () => {
    let service: ChatMessageService;
    let tab: ChatTab;
    const original = PeerCursor.myCursor;

    beforeEach(() => {
      beMyself('me');
      service = TestBed.inject(ChatMessageService);
      tab = ChatTabList.instance.addChatTab('テストタブ');
    });

    afterEach(() => {
      tab.destroy();
      PeerCursor.myCursor = original;
    });

    it('says no notice in a tab guests may not speak in, which the server would take back, but does where they may', () => {
      vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
      PeerCursor.myCursor = { role: PeerRole.Guest, isGameMaster: false, identifier: 'me-cursor' } as PeerCursor;
      const lines = () => tab.chatMessages.length;
      tab.guestCanSpeak = false;
      service.sendSystemMessageAsLastSpeaker('点呼：1/3', tab.identifier);
      expect(lines()).toBe(0);

      tab.guestCanSpeak = true;
      service.sendSystemMessageAsLastSpeaker('点呼：2/3', tab.identifier);
      expect(lines()).toBe(1);
    });
  });

  describe('which lines are announced as said here, for the switches listening', () => {
    let service: ChatMessageService;
    let tab: ChatTab;
    let said: LineSaidEvent[];
    let stop: () => void;
    const original = PeerCursor.myCursor;

    const texts = () => said.map(({ messageIdentifier }) => lineOf(messageIdentifier).text);
    const lineOf = (identifier: string) => ObjectStore.instance.get<ChatMessage>(identifier)!;

    beforeEach(() => {
      beMyself('me');
      service = TestBed.inject(ChatMessageService);
      tab = ChatTabList.instance.addChatTab('テストタブ');
      PeerCursor.createMyCursor();
      said = [];
      stop = lineSaid$.subscribe((event) => said.push(event));
    });

    afterEach(() => {
      stop();
      tab.destroy();
      PeerCursor.myCursor.destroy();
      PeerCursor.myCursor = original;
    });

    it('announces a line typed, one said under a name, a passage read out, and what a switch says for the room', () => {
      service.sendMessage(tab, '一', null, 'me-cursor');
      service.sendAsNamed(tab, '二', null, '扉');
      service.sendVerbatim(tab, '三', { kind: 'named', name: '語り手' });
      service.asMastersWords(() => service.sendSystemMessageToTab(tab, '四'));

      expect(texts()).toEqual(['一', '二', '三', '四']);
      expect(said.map(({ trail }) => trail)).toEqual([null, null, null, null]);
    });

    it('announces no notice of the tool, none said as the last speaker, and none that comes in from elsewhere', () => {
      service.sendSystemMessageToTab(tab, '知らせ');
      service.sendSystemMessageAsLastSpeaker('点呼：1/3', tab.identifier);
      service.sendVerbatim(tab, '地の文', { kind: 'system' });
      tab.addMessage({ from: 'other', name: '他', timestamp: 1, text: '届いた' });

      expect(texts()).toEqual([]);
    });

    it('announces with it the switches that led to it, for as long as the sending of it', () => {
      const trail = { chain: ['bell'], presser: 'hero', seat: 'me' };

      service.alongTrail(trail, () => service.sendAsNamed(tab, '鳴った', null, '鐘'));
      service.sendAsNamed(tab, '誰かいる', null, '扉');

      expect(said.map((event) => event.trail)).toEqual([trail, null]);
    });
  });

  describe('a notice of a kind the room may send somewhere of its choosing', () => {
    let service: ChatMessageService;
    let first: ChatTab;
    let battle: ChatTab;

    const route = (kind: 'round' | 'card', to: string) => {
      Config.instance.systemNotices = withNoticeRoute(Config.instance.systemNotices, kind, to);
    };

    beforeEach(() => {
      service = TestBed.inject(ChatMessageService);
      first = ChatTabList.instance.addChatTab('メイン');
      battle = ChatTabList.instance.addChatTab('戦闘');
    });

    afterEach(() => {
      Config.instance.systemNotices = DEFAULT_SYSTEM_NOTICES;
      battle.destroy();
      first.destroy();
    });

    it('goes where its kind always went while the room chose nothing: the leftmost tab, or the system one', () => {
      const list = ChatTabList.instance;
      const index = list.systemMessageTabIndex;
      list.systemMessageTabIndex = list.chatTabs.indexOf(battle);
      try {
        const leftmost = list.chatTabs[0];
        expect(leftmost).not.toBe(battle);

        const round = service.sendSystemNotice('round', 'ラウンド1開始です。');
        const card = service.sendSystemNotice('card', '配りました。');

        expect(leftmost.chatMessages).toContain(round);
        expect(list.systemMessageTab).toBe(battle);
        expect(battle.chatMessages).toContain(card);
      } finally {
        list.systemMessageTabIndex = index;
      }
    });

    it('goes to the tab the room chose for its kind, and leaves the other kinds where they went', () => {
      route('round', battle.identifier);

      const round = service.sendSystemNotice('round', 'ラウンド1開始です。');

      expect(battle.chatMessages).toContain(round);
      expect(round?.tags).toContain('system-message');
      expect(service.noticeTabOf('card')).toBe(ChatTabList.instance.systemMessageTab);
    });

    it('is written nowhere for a kind the room sends nowhere', () => {
      route('round', NOTICE_OFF);
      const before = ChatTabList.instance.chatTabs.map((tab) => tab.chatMessages.length);

      expect(service.sendSystemNotice('round', 'ラウンド1開始です。')).toBeNull();

      expect(ChatTabList.instance.chatTabs.map((tab) => tab.chatMessages.length)).toEqual(before);
    });

    it('can still be written for this seat alone where the room sends its kind nowhere', () => {
      const cursor = PeerCursor.myCursor;
      PeerCursor.myCursor = { userId: 'me', identifier: 'seat' } as PeerCursor;
      try {
        route('round', NOTICE_OFF);

        const told = service.tellSelfSystemNotice('round', 'バフを解除しました。')!;

        expect(ChatTabList.instance.chatTabs[0].chatMessages).toContain(told);
        expect([told.from, told.to, told.isSystemToPL]).toEqual(['me', 'me', true]);
        expect([told.isDisplayableTo('me'), told.isDisplayableTo('another')]).toEqual([true, false]);
      } finally {
        PeerCursor.myCursor = cursor;
      }
    });

    it('is written for nobody where this seat has no cursor to address it to', () => {
      const cursor = PeerCursor.myCursor;
      PeerCursor.myCursor = null!;
      try {
        const before = ChatTabList.instance.chatTabs.map((tab) => tab.chatMessages.length);

        expect(service.tellSelfSystemNotice('round', 'バフを解除しました。')).toBeNull();

        expect(ChatTabList.instance.chatTabs.map((tab) => tab.chatMessages.length)).toEqual(before);
      } finally {
        PeerCursor.myCursor = cursor;
      }
    });

    it('goes where its kind always went once the tab chosen for it is gone', () => {
      route('round', 'a-tab-since-deleted');

      expect(service.noticeTabOf('round')).toBe(ChatTabList.instance.chatTabs[0]);
    });

    it('is kept back as a secret where it is asked to be', () => {
      route('round', battle.identifier);

      const kept = service.sendSystemNotice('round', '罠が作動した', { secret: true, from: 'me' });

      expect(kept?.isSecret).toBe(true);
      expect(battle.chatMessages).toContain(kept);
    });
  });

  describe('a notice meant for one person', () => {
    it('is marked as housekeeping when it is asked to be', () => {
      const service = TestBed.inject(ChatMessageService);
      const tab = ChatTabList.instance.addChatTab('テストタブ');
      try {
        const message = service.sendSystemMessageOnePlayer(tab, 'お知らせ', 'nobody', undefined, true);

        expect(message.isOutOfStory).toBe(true);
      } finally {
        tab.destroy();
      }
    });

    it('belongs to the story when it is not', () => {
      const service = TestBed.inject(ChatMessageService);
      const tab = ChatTabList.instance.addChatTab('テストタブ');
      try {
        const message = service.sendSystemMessageOnePlayer(tab, 'お知らせ', 'nobody');

        expect(message.isOutOfStory).toBe(false);
      } finally {
        tab.destroy();
      }
    });
  });

  describe('sending a stamp', () => {
    function sent(stampId: string, sendTo?: string): { message: ChatMessage | null; tab: ChatTab } {
      const service = TestBed.inject(ChatMessageService);
      PeerCursor.createMyCursor();
      const tab = new ChatTab();
      tab.initialize();
      ObjectStore.instance.add(tab);
      const message = service.sendStamp(tab, stampId, '［ゾワッ］', PeerCursor.myCursor.identifier, sendTo);
      return { message, tab };
    }

    it('sends it as a line of its own, with its words standing in for it and nothing read out of them', () => {
      const dice = vi.spyOn(TestBed.inject(ObjectStore), 'get');
      const { message, tab } = sent('sfx:creepy');

      expect(message!.stamp).toBe('sfx:creepy');
      expect(message!.sentStamp).toBe('sfx:creepy');
      expect(message!.text).toBe('［ゾワッ］');
      expect(message!.tag ?? '').toBe('');
      expect(message!.attachmentImageIdentifiers).toBe('');
      expect(tab.chatMessages).toEqual([message]);
      expect(dice).not.toHaveBeenCalledWith('DiceBot');
    });

    it('carries a picture from the room with it, for whatever cannot draw the stamp', () => {
      const { message } = sent('image:stamp-picture');

      expect(message!.attachmentImageIdentifierList).toEqual(['stamp-picture']);
    });

    it('sends nothing into a tab the reader\u2019s role may not speak in', () => {
      const service = TestBed.inject(ChatMessageService);
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.role = PeerRole.Guest;
      const tab = new ChatTab();
      tab.initialize();
      tab.guestCanSpeak = false;
      ObjectStore.instance.add(tab);
      try {
        expect(service.sendStamp(tab, 'seal:ok', '［了解］', PeerCursor.myCursor.identifier)).toBeNull();
        expect(tab.chatMessages).toEqual([]);
      } finally {
        PeerCursor.myCursor.role = PeerRole.Player;
      }
    });

    it('sends a stamp with nothing said as a line of its own, and leaves one with words to the caller', () => {
      const service = TestBed.inject(ChatMessageService);
      PeerCursor.createMyCursor();
      const tab = new ChatTab();
      tab.initialize();
      ObjectStore.instance.add(tab);
      const outgoing = {
        text: '',
        gameSystem: null,
        sendFrom: PeerCursor.myCursor.identifier,
        sendTo: '',
        portraitIndex: 0,
        messColor: '#000000',
        replyTo: '',
        quoteOf: '',
        toTicker: false,
        stamp: { id: 'seal:ok', words: '［了解］' },
      };

      expect(service.sendLoneStamp(tab, { ...outgoing, text: 'いくぞ！' })).toBe(false);
      expect(tab.chatMessages).toEqual([]);
      expect(service.sendLoneStamp(tab, { ...outgoing, stamp: undefined })).toBe(false);

      expect(service.sendLoneStamp(tab, { ...outgoing, vnEmote: 'pe:jump' })).toBe(true);
      expect(tab.chatMessages.map((message) => [message.sentStamp, message.text, message.vnEmote])).toEqual([
        ['seal:ok', '［了解］', 'pe:jump'],
      ]);
    });

    it('sends nothing for a stamp the room does not let be sent, or where stamps are not sent at all', () => {
      Config.instance.stampRules = withStampsAllowed(OPEN_STAMP_RULES, 'line', ['sfx:creepy'], false);
      try {
        expect(sent('sfx:creepy').message).toBeNull();

        Config.instance.stampRules = withStampUseOn(OPEN_STAMP_RULES, 'line', false);
        expect(sent('seal:ok').message).toBeNull();
      } finally {
        Config.instance.stampRules = OPEN_STAMP_RULES;
      }
    });

    it('sends nothing for a stamp this version does not know', () => {
      const { message, tab } = sent('sfx:from-a-newer-version');

      expect(message).toBeNull();
      expect(tab.chatMessages).toEqual([]);
    });
  });

  it('names a line said as a piece whose name is hidden by the label', () => {
    const service = TestBed.inject(ChatMessageService);
    PeerCursor.createMyCursor();
    const tab = new ChatTab();
    tab.initialize();
    ObjectStore.instance.add(tab);
    const villain = GameCharacter.create('黒幕', 1, '');
    villain.hideName = true;
    try {
      const message = service.sendMessage(tab, 'ふふふ', null, villain.identifier)!;

      expect(message.name).toBe('？？？');
    } finally {
      villain.destroy();
      tab.destroy();
    }
  });

  it('marks the lines sent as a game master’s words as such, and no line sent after', () => {
    const service = TestBed.inject(ChatMessageService);
    PeerCursor.createMyCursor();
    const tab = new ChatTab();
    tab.initialize();
    ObjectStore.instance.add(tab);
    try {
      const switchLine = service.asMastersWords(() => service.sendAsNamed(tab, '解錠：目標値13', null, '宝箱'));
      const afterwards = service.sendAsNamed(tab, 'ギィ', null, '宝箱');

      expect(switchLine.mastersWords).toBe('1');
      expect(afterwards.mastersWords ?? '').toBe('');
    } finally {
      tab.destroy();
    }
  });

  describe('sending a stamp with words', () => {
    function said(text: string, stampId: string, words: string): ChatMessage {
      const service = TestBed.inject(ChatMessageService);
      PeerCursor.createMyCursor();
      const tab = new ChatTab();
      tab.initialize();
      ObjectStore.instance.add(tab);
      const stamp = { id: stampId, words };
      const none = undefined;
      return service.sendMessage(
        tab,
        text,
        null,
        PeerCursor.myCursor.identifier,
        none,
        none,
        none,
        none,
        none,
        none,
        none,
        none,
        none,
        stamp
      )!;
    }

    it('puts the stamp under the words, with the words standing in for it on a last line', () => {
      const message = said('いくぞ！', 'roll:critical', '［クリティカル!］');

      expect(message.sentStamp).toBe('roll:critical');
      expect(message.text).toBe('いくぞ！\n［クリティカル!］');
      expect(message.saidWithStamp).toBe('いくぞ！');
    });

    it('carries a picture from the room among what the words attach', () => {
      expect(said('これ', 'image:stamp-picture', '［ナイス］').attachmentImageIdentifierList).toEqual([
        'stamp-picture',
      ]);
    });

    it('sends the words alone under a stamp the room does not let be sent', () => {
      Config.instance.stampRules = withStampsAllowed(OPEN_STAMP_RULES, 'line', ['roll:critical'], false);
      try {
        const message = said('いくぞ！', 'roll:critical', '［クリティカル!］');

        expect(message.text).toBe('いくぞ！');
        expect(message.sentStamp).toBeNull();
      } finally {
        Config.instance.stampRules = OPEN_STAMP_RULES;
      }
    });

    it('sends the words alone under a stamp this version does not know', () => {
      const message = said('いくぞ！', 'sfx:from-a-newer-version', '［新しいスタンプ］');

      expect(message.text).toBe('いくぞ！');
      expect(message.sentStamp).toBeNull();
    });
  });

  describe('sending stamps put inside a line', () => {
    function said(text: string, attached?: string[]): ChatMessage {
      const service = TestBed.inject(ChatMessageService);
      PeerCursor.createMyCursor();
      const tab = new ChatTab();
      tab.initialize();
      ObjectStore.instance.add(tab);
      const none = undefined;
      return service.sendMessage(tab, text, null, PeerCursor.myCursor.identifier, none, none, none, none, attached)!;
    }

    it('sends them as they were written, a picture from the room going among the attachments once', () => {
      const message = said('了解［了解:seal:ok］［絵:image:stamp-picture］［絵:image:stamp-picture］');

      expect(message.text).toBe('了解［了解:seal:ok］［絵:image:stamp-picture］［絵:image:stamp-picture］');
      expect(message.attachmentImageIdentifierList).toEqual(['stamp-picture']);
    });

    it('writes as its name a stamp the room does not let be sent, or one this version does not know', () => {
      Config.instance.stampRules = withStampsAllowed(OPEN_STAMP_RULES, 'line', ['seal:ok'], false);
      try {
        const message = said('［了解:seal:ok］と［新顔:sfx:fromthefuture］と［ドッ:sfx:boom］');

        expect(message.text).toBe('［了解］ と ［新顔］ と［ドッ:sfx:boom］');
      } finally {
        Config.instance.stampRules = OPEN_STAMP_RULES;
      }
    });

    it('keeps the name a stamp the room does not let be sent is written as apart from the words round it', () => {
      Config.instance.stampRules = withStampsAllowed(OPEN_STAMP_RULES, 'line', ['seal:ok'], false);
      try {
        expect(said('2d6［了解:seal:ok］').text).toBe('2d6 ［了解］');
        expect(said('a ［了解:seal:ok］ b').text).toBe('a ［了解］ b');
      } finally {
        Config.instance.stampRules = OPEN_STAMP_RULES;
      }
    });

    it('keeps the name a stamp the room does not let be sent is written as from being read as a tag', () => {
      Config.instance.stampRules = withStampsAllowed(OPEN_STAMP_RULES, 'line', ['image:a', 'image:b'], false);
      try {
        const message = said('［赤:image:a］ 文 ［/:image:b］');

        expect(message.text).toBe('\\［赤］ 文 \\［/］');
      } finally {
        Config.instance.stampRules = OPEN_STAMP_RULES;
      }
    });

    describe('in a line rewritten after it was said', () => {
      it('writes a stamp the room does not let be sent as its name, as a line said anew', () => {
        const message = said('まずは');
        Config.instance.stampRules = withStampsAllowed(OPEN_STAMP_RULES, 'line', ['sfx:boom'], false);
        try {
          TestBed.inject(ChatMessageService).editMessage(message, 'まずは［ドッ:sfx:boom］', '', 2000);

          expect(message.text).toBe('まずは ［ドッ］');
        } finally {
          Config.instance.stampRules = OPEN_STAMP_RULES;
        }
      });

      it('carries the pictures of the stamps it now holds, and lets go those it holds no more', () => {
        const service = TestBed.inject(ChatMessageService);
        const message = said('これ［絵:image:stamp-picture］');
        message.attachmentImageIdentifiers = JSON.stringify(['stamp-picture', 'attached-by-hand']);

        service.editMessage(message, 'これ［別:image:other-picture］', '', 2000);

        expect(message.attachmentImageIdentifierList).toEqual(['attached-by-hand', 'other-picture']);
        service.editMessage(message, 'これ', '', 3000);
        expect(message.attachmentImageIdentifierList).toEqual(['attached-by-hand']);
      });

      it('keeps a picture attached by hand that a stamp in the line shows too, once the stamp is taken out', () => {
        const service = TestBed.inject(ChatMessageService);
        const message = said('見て［絵:image:stamp-picture］', ['stamp-picture']);

        service.editMessage(message, '見て', '', 2000);

        expect(message.attachmentImageIdentifierList).toEqual(['stamp-picture']);
      });

      it('reads a line from a version that kept no record of its stamps’ pictures by the stamps in its text', () => {
        const service = TestBed.inject(ChatMessageService);
        const message = said('これ［絵:image:stamp-picture］');
        message.attachmentImageIdentifiers = JSON.stringify(['stamp-picture', 'attached-by-hand']);
        message.removeAttribute('stampAttachments');

        service.editMessage(message, 'これ', '', 2000);

        expect(message.attachmentImageIdentifierList).toEqual(['attached-by-hand']);
      });

      it('trusts the record of its stamps’ pictures only for those still attached, as an older version edits a line', () => {
        const service = TestBed.inject(ChatMessageService);
        const message = said('これ［絵:image:stamp-picture］');
        message.attachmentImageIdentifiers = JSON.stringify(['picture-an-older-version-put-in']);

        service.editMessage(message, 'これ', '', 2000);

        expect(message.attachmentImageIdentifierList).toEqual(['picture-an-older-version-put-in']);
      });

      it('keeps the picture of the stamp under the line, used inside it too, when it is taken out of the line', () => {
        const service = TestBed.inject(ChatMessageService);
        const message = said('これ［絵:image:stamp-picture］');
        message.stamp = 'image:stamp-picture';

        service.editMessage(message, 'これ', '', 2000);

        expect(message.attachmentImageIdentifierList).toEqual(['stamp-picture']);
      });

      it('rewrites what was said with a stamp under the line, keeping the words standing in for the stamp', () => {
        const message = said('hello');
        message.text = 'hello\n［了解］';
        message.stamp = 'seal:ok';

        TestBed.inject(ChatMessageService).editMessage(message, 'hello world', '', 2000);

        expect(message.text).toBe('hello world\n［了解］');
        expect(message.saidWithStamp).toBe('hello world');
      });

      it('lets go the picture of a stamp the room has stopped since, which goes out as its name', () => {
        const service = TestBed.inject(ChatMessageService);
        const message = said('これ［絵:image:stamp-picture］');
        Config.instance.stampRules = withStampsAllowed(OPEN_STAMP_RULES, 'line', ['image:stamp-picture'], false);
        try {
          service.editMessage(message, 'これだ［絵:image:stamp-picture］', '', 2000);

          expect(message.text).toBe('これだ ［絵］');
          expect(message.attachmentImageIdentifierList).toEqual([]);
        } finally {
          Config.instance.stampRules = OPEN_STAMP_RULES;
        }
      });
    });
  });

  describe('the bubble’s colour written in a line', () => {
    let service: ChatMessageService;
    let chatTab: ChatTab;
    const given = { light: '#111111', dark: '#222222' };
    const bubblesOf = (message: ChatMessage) => [message.messBubbleLight, message.messBubbleDark];

    beforeEach(() => {
      service = TestBed.inject(ChatMessageService);
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      chatTab = new ChatTab();
      chatTab.initialize();
      ObjectStore.instance.add(chatTab);
    });

    afterEach(() => {
      chatTab.destroy();
      PeerCursor.myCursor = null!;
    });

    function said(text: string, context?: string): ChatMessage {
      const none = undefined;
      const contexts = context === undefined ? none : [{ text: context, object: null }];
      const me = PeerCursor.myCursor.identifier;
      return service.sendMessage(chatTab, text, null, me, none, 0, '', contexts, none, none, none, given)!;
    }

    it('is taken out of the words and gives the line its bubble on either page, in place of the one given', () => {
      const message = said('[吹き出し:桃]こんにちは');

      expect(message.text).toBe('こんにちは');
      expect(bubblesOf(message)).toEqual([CHAT_COLORS.pink, CHAT_COLORS.pink]);
      expect(bubblesOf(said('こんにちは'))).toEqual([given.light, given.dark]);
    });

    it('is taken out of every copy of the line aimed at a target, as out of the line', () => {
      const copies: string[] = [];
      const off = sendMessage$.subscribe((event) => copies.push(event.messageTarget?.text ?? ''));
      try {
        said('[吹き出し:桃]2d6', '[吹き出し:桃]2d6');
      } finally {
        off();
      }

      expect(copies).toEqual(['2d6']);
    });

    it('leaves a colour the chat does not know as the words, and one written as words without its backslash', () => {
      const unknown = said('[吹き出し:むらさきいろ]やあ');
      const escaped = said('\\[吹き出し:桃]は色');

      expect([unknown.text, escaped.text]).toEqual(['[吹き出し:むらさきいろ]やあ', '[吹き出し:桃]は色']);
      expect(bubblesOf(unknown)).toEqual([given.light, given.dark]);
      expect(bubblesOf(escaped)).toEqual([given.light, given.dark]);
    });

    it('gives its bubble to a line said under a name of its own', () => {
      const message = service.sendAsNamed(chatTab, '[bubble:#fc8]扉が開く', null, '扉');

      expect(message.text).toBe('扉が開く');
      expect(bubblesOf(message)).toEqual(['#ffcc88', '#ffcc88']);
    });

    it('gives its bubble to prepared words said as a piece, in place of the piece’s own', () => {
      const hero = GameCharacter.create('ヒロ', 1, '');
      hero.chatBubbleLight = ['#ffeeee', '', ''];
      hero.chatBubbleDark = ['#330000', '', ''];

      const message = service.sendVerbatim(chatTab, '[吹き出し:青]行くぞ', { kind: 'character', character: hero })!;

      expect(message.text).toBe('行くぞ');
      expect(bubblesOf(message)).toEqual([CHAT_COLORS.blue, CHAT_COLORS.blue]);
      hero.destroy();
    });

    it('gives a line written again the bubble written in it, and leaves the one it had where none is', () => {
      const message = said('まずは');

      service.editMessage(message, 'まずは[吹き出し:緑]', '', 2000);
      expect([message.text, ...bubblesOf(message)]).toEqual(['まずは', CHAT_COLORS.green, CHAT_COLORS.green]);

      service.editMessage(message, 'やはり', '', 3000);
      expect([message.text, ...bubblesOf(message)]).toEqual(['やはり', CHAT_COLORS.green, CHAT_COLORS.green]);
    });

    it('writes the line in the colour given for the writing, however the line is said', () => {
      const hero = GameCharacter.create('ヒロ', 1, '');
      hero.chatColorCode = ['#ff0000', '', ''];
      const written = '[吹き出し:#335/白]行くぞ';
      const again = said('まずは');
      service.editMessage(again, written, '', 2000);

      for (const message of [
        said(written),
        service.sendAsNamed(chatTab, written, null, '扉', '#ff0000'),
        service.sendVerbatim(chatTab, written, { kind: 'character', character: hero })!,
        again,
      ]) {
        expect([message.text, message.messColor, ...bubblesOf(message)]).toEqual([
          '行くぞ',
          CHAT_COLORS.white,
          '#333355',
          '#333355',
        ]);
      }
      hero.destroy();
    });

    it('leaves the line the colour it is said in where none is given for the writing', () => {
      const message = service.sendAsNamed(chatTab, '[吹き出し:#335]扉が開く', null, '扉', '#ff0000');

      expect(message.messColor).toBe('#ff0000');
    });
  });

  describe('what a line records about who spoke it', () => {
    it('writes down the role the speaker was wearing at the time', () => {
      const service = TestBed.inject(ChatMessageService);
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      const chatTab = new ChatTab();
      chatTab.initialize();
      ObjectStore.instance.add(chatTab);

      const message = service.sendMessage(chatTab, 'では、判定を', null, PeerCursor.myCursor.identifier)!;

      expect(message.senderRole).toBe(PeerRole.GameMaster);
    });

    it('keeps a whisper to someone not here at the moment addressed to them, not to everybody', () => {
      const service = TestBed.inject(ChatMessageService);
      PeerCursor.createMyCursor();
      const chatTab = new ChatTab();
      chatTab.initialize();
      ObjectStore.instance.add(chatTab);

      const message = service.sendMessage(chatTab, 'ないしょ', null, PeerCursor.myCursor.identifier, 'cursor-away')!;

      expect(message.to).toBe('cursor-away');
    });

    it('sends one whisper to all the seats chosen, named after them all, a stamp as a line of words', () => {
      const service = TestBed.inject(ChatMessageService);
      PeerCursor.createMyCursor();
      const chatTab = new ChatTab();
      chatTab.initialize();
      ObjectStore.instance.add(chatTab);
      const seats = ['アキラ', 'ミナ'].map((name) => {
        const cursor = new PeerCursor(`seat-${name}`);
        cursor.initialize();
        cursor.userId = `user-${name}`;
        cursor.name = name;
        return cursor;
      });
      const me = PeerCursor.myCursor.identifier;
      const to = seats.map((cursor) => cursor.identifier).join(' ');

      const said = service.sendMessage(chatTab, 'ないしょ', null, me, to)!;
      const stamped = service.sendStamp(chatTab, 'roll:critical', '［大成功］', me, to)!;

      for (const message of [said, stamped]) {
        expect(message.sendTo).toEqual(['user-アキラ', 'user-ミナ']);
        expect(message.name.endsWith(' > アキラ、ミナ')).toBe(true);
        expect(message.isDisplayableTo('user-ハル')).toBe(false);
      }
      for (const cursor of seats) ObjectStore.instance.remove(cursor);
    });

    it('sends a whisper to a cursor that went to the user it stood for, named as the cursor they came back on', () => {
      const service = TestBed.inject(ChatMessageService);
      PeerCursor.createMyCursor();
      const chatTab = new ChatTab();
      chatTab.initialize();
      ObjectStore.instance.add(chatTab);
      const before = new PeerCursor('bob-before');
      before.initialize();
      before.userId = 'user-bob';
      ObjectStore.instance.remove(before);

      const away = service.sendMessage(chatTab, 'ないしょ', null, PeerCursor.myCursor.identifier, 'bob-before')!;
      const after = new PeerCursor('bob-after');
      after.initialize();
      after.userId = 'user-bob';
      after.name = 'ボブ';
      const back = service.sendMessage(chatTab, 'ないしょ', null, PeerCursor.myCursor.identifier, 'bob-before')!;

      expect([away.to, back.to]).toEqual(['user-bob', 'user-bob']);
      expect(back.name.endsWith(' > ボブ')).toBe(true);
      ObjectStore.instance.remove(after);
    });
  });

  describe('the effects a line said as a piece keeps a copy of', () => {
    const BURNING = 'color:tint/orange glow:orange motion:tremble';
    let service: ChatMessageService;
    let chatTab: ChatTab;
    let hero: GameCharacter;

    beforeEach(() => {
      service = TestBed.inject(ChatMessageService);
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      chatTab = new ChatTab();
      chatTab.initialize();
      ObjectStore.instance.add(chatTab);
      hero = GameCharacter.create('ヒロ', 1, '');
      hero.pictureEffects = BURNING;
    });

    afterEach(() => {
      hero.destroy();
      chatTab.destroy();
      PeerCursor.myCursor = null!;
    });

    it('is kept by every line the service says as the piece', () => {
      const lines = [
        service.sendMessage(chatTab, '行くぞ', null, hero.identifier)!,
        service.sendStamp(chatTab, 'seal:ok', '［了解］', hero.identifier)!,
        service.sendVerbatim(chatTab, '覚悟しろ', { kind: 'character', character: hero })!,
      ];

      expect(lines.map((line) => line.pictureEffects)).toEqual([BURNING, BURNING, BURNING]);
    });

    it('is kept by no line said as the seat itself, under a name of its own, or as the room', () => {
      const lines = [
        service.sendMessage(chatTab, 'では', null, PeerCursor.myCursor.identifier)!,
        service.sendAsNamed(chatTab, 'ギィ', null, '扉'),
        service.sendVerbatim(chatTab, '夜が来た', { kind: 'system' })!,
        service.sendSystemMessageToTab(chatTab, 'お知らせ'),
      ];

      expect(lines.map((line) => line.pictureEffects ?? '')).toEqual(['', '', '', '']);
    });
  });

  describe('how the speaker’s dice look', () => {
    function said(role?: PeerRole): ChatMessage {
      const service = TestBed.inject(ChatMessageService);
      PeerCursor.createMyCursor();
      if (role) PeerCursor.myCursor.role = role;
      const chatTab = new ChatTab();
      chatTab.initialize();
      ObjectStore.instance.add(chatTab);
      return service.sendMessage(chatTab, '2d6', null, PeerCursor.myCursor.identifier)!;
    }

    afterEach(() => localStorage.removeItem('my-dice'));

    it('carries the look this seat chose, for the dice bot’s answer to throw the dice in', () => {
      TestBed.inject(MyDiceService).set({ ...PLAIN_DICE_LOOK, material: 'marble', body: '#1e6b52', ink: '' });

      expect(decodeDiceLook(said().diceLook)).toEqual({
        ...PLAIN_DICE_LOOK,
        material: 'marble',
        body: '#1e6b52',
        ink: '',
      });
    });

    it('carries nothing for the plain look', () => {
      expect(said().diceLook ?? '').toBe('');
      expect(said().diceImageIdentifier ?? '').toBe('');
    });

    it('carries the picture on the dice apart from the look, and sees that the room has it', () => {
      const dice = TestBed.inject(MyDiceService);
      const shared = vi.spyOn(dice, 'ensureShared').mockResolvedValue();
      dice.set({ ...PLAIN_DICE_LOOK, picture: 'ab'.repeat(32), pictureFit: 'faces' });

      const line = said();

      expect(line.diceImageIdentifier).toBe('ab'.repeat(32));
      expect(decodeDiceLook(line.diceLook, line.diceImageIdentifier).pictureFit).toBe('faces');
      expect(shared).toHaveBeenCalled();
    });

    it('carries no picture from a guest, who may not add to the room’s images', () => {
      const dice = TestBed.inject(MyDiceService);
      const shared = vi.spyOn(dice, 'ensureShared').mockResolvedValue();
      dice.set({ ...PLAIN_DICE_LOOK, material: 'metal', picture: 'ab'.repeat(32), body: '#1e6b52' });

      const line = said(PeerRole.Guest);

      expect(line.diceImageIdentifier ?? '').toBe('');
      expect(decodeDiceLook(line.diceLook)).toMatchObject({ material: 'metal', body: '#1e6b52' });
      expect(shared).not.toHaveBeenCalled();
    });
  });

  describe('a line spoken under a name of its own', () => {
    afterEach(() => {
      PeerCursor.myCursor = null!;
    });

    it('carries that name and no speaker, and leaves who the reader last spoke as alone', () => {
      const service = TestBed.inject(ChatMessageService);
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({ userId: 'door-opener' } as IPeerContext);
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.lastControlCharacterName = '勇者';
      const chatTab = new ChatTab();
      chatTab.initialize();
      ObjectStore.instance.add(chatTab);

      const message = service.sendAsNamed(chatTab, '古い扉がきしむ', null, '古い扉');

      expect(message.name).toBe('古い扉');
      expect(message.sendFrom).toBe('');
      expect(message.text).toBe('古い扉がきしむ');
      expect(message.from).toBe('door-opener');
      expect(message.isSystem).toBe(false);
      expect(PeerCursor.myCursor.lastControlCharacterName).toBe('勇者');
    });

    it('sends the stamps of a line under a name of its own as a line said anew goes out', () => {
      const service = TestBed.inject(ChatMessageService);
      const chatTab = new ChatTab();
      chatTab.initialize();
      ObjectStore.instance.add(chatTab);
      Config.instance.stampRules = withStampsAllowed(OPEN_STAMP_RULES, 'line', ['seal:ok'], false);
      try {
        const message = service.sendAsNamed(chatTab, '開いた［了解:seal:ok］［絵:image:door-picture］', null, '扉');

        expect(message.text).toBe('開いた ［了解］ ［絵:image:door-picture］');
        expect(message.attachmentImageIdentifierList).toEqual(['door-picture']);
      } finally {
        Config.instance.stampRules = OPEN_STAMP_RULES;
      }
    });
  });

  describe('a line holding the number to beat', () => {
    let service: ChatMessageService;
    let chatTab: ChatTab;
    let hero: GameCharacter;

    beforeEach(() => {
      service = TestBed.inject(ChatMessageService);
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      chatTab = new ChatTab();
      chatTab.initialize();
      ObjectStore.instance.add(chatTab);
      hero = GameCharacter.create('ヒロ', 1, '');
      chatTab.addMessage({ from: 'gm', sendFrom: 'enemy', name: 'ゴブリン', text: '2d6+5', timestamp: 1000 });
      chatTab.addMessage({
        from: 'System-BCDice',
        originFrom: 'gm',
        name: '<BCDice：ゴブリン>',
        text: 'DiceBot : (2D6+5) → 9[4,5]+5 → 14 [ヒロ]',
        tag: 'system',
        timestamp: 1001,
      });
    });

    afterEach(() => {
      PeerCursor.myCursor = null!;
    });

    it('fills it in with the roll aimed at the speaker, in the line and in what is rolled', () => {
      const rolled: string[] = [];
      const off = sendMessage$.subscribe((event) => rolled.push(event.messageTarget?.text ?? ''));

      const message = service.sendMessage(chatTab, '2d6+7>={目標値} 抵抗', null, hero.identifier, undefined, 0, '', [
        { text: '2d6+7>={目標値} 抵抗', object: null },
      ])!;
      off();

      expect(message.text).toBe('2d6+7>=14 抵抗');
      expect(rolled).toEqual(['2d6+7>=14 抵抗']);
      expect(message.answersTargetNumber).toBe('1');
    });

    it('fills it in with the number the reader picked instead, in every copy aimed at a target', () => {
      const rolled: string[] = [];
      const off = sendMessage$.subscribe((event) => rolled.push(event.messageTarget?.text ?? ''));

      const message = service.sendMessage(
        chatTab,
        '2d6+7>={目標値} 抵抗',
        null,
        hero.identifier,
        undefined,
        0,
        '',
        [{ text: '2d6+7>={目標値} 抵抗', object: null }],
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        11
      )!;
      off();

      expect(message.text).toBe('2d6+7>=11 抵抗');
      expect(rolled).toEqual(['2d6+7>=11 抵抗']);
      expect(message.answersTargetNumber).toBe('1');
    });

    it('keeps who a line aimed at them all at once was aimed at, and nothing for a line aimed at each in turn', () => {
      const other = GameCharacter.create('ミナ', 1, '');

      const atOnce = service.sendMessage(chatTab, '2d6+8 [ヒロ、ミナ]', null, hero.identifier, undefined, 0, '', [
        { text: '2d6+8', object: hero, together: ['ヒロ', 'ミナ'] },
        { text: '2d6+8', object: other, together: ['ヒロ', 'ミナ'] },
      ])!;
      const inTurn = service.sendMessage(
        chatTab,
        '2d6+8 [ヒロ]\n2d6+8 [ミナ]',
        null,
        hero.identifier,
        undefined,
        0,
        '',
        [
          { text: '2d6+8', object: hero },
          { text: '2d6+8', object: other },
        ]
      )!;

      expect(JSON.parse(atOnce.aimedTogether)).toEqual([hero.identifier, other.identifier]);
      expect(inTurn.aimedTogether ?? '').toBe('');
    });

    it('fills it in for a line said under a name of its own, from a roll by somebody else', () => {
      chatTab.addMessage({ from: 'gm', sendFrom: 'enemy', name: 'ゴブリン', text: '2d6+8', timestamp: 1100 });
      chatTab.addMessage({
        from: 'System-BCDice',
        originFrom: 'gm',
        name: '<BCDice：ゴブリン>',
        text: 'DiceBot : (2D6+8) → 7[3,4]+8 → 15',
        tag: 'system',
        timestamp: 1101,
      });

      const said = service.sendAsNamed(chatTab, '2d6>={目標値} 扉の抵抗', null, '扉');
      expect(said.text).toBe('2d6>=15 扉の抵抗');
      expect(said.answersTargetNumber).toBe('1');
    });

    it('leaves it as typed where nothing has been rolled to beat', () => {
      const other = GameCharacter.create('ミナ', 1, '');
      chatTab.addMessage({
        from: 'System-BCDice',
        originFrom: 'me',
        name: '<BCDice：ミナ>',
        text: 'DiceBot : (2D6) → 7',
        tag: 'system',
        timestamp: 1100,
      });
      chatTab.addMessage({ from: 'me', sendFrom: other.identifier, name: 'ミナ', text: '2d6', timestamp: 1099 });

      const said = service.sendMessage(chatTab, '2d6>={目標値}', null, other.identifier)!;
      expect(said.text).toBe('2d6>={目標値}');
      expect(said.answersTargetNumber).toBe('');
      expect(service.sendMessage(chatTab, '2d6+7 攻撃', null, hero.identifier)!.answersTargetNumber).toBe('');
    });
  });

  describe('a line holding the count of pieces it goes to', () => {
    let service: ChatMessageService;
    let chatTab: ChatTab;
    let speaker: GameCharacter;
    let pieces: GameCharacter[];

    beforeEach(() => {
      service = TestBed.inject(ChatMessageService);
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      chatTab = new ChatTab();
      chatTab.initialize();
      ObjectStore.instance.add(chatTab);
      speaker = GameCharacter.create('術者', 1, '');
      pieces = ['ゴブリンA', 'ゴブリンB', 'ゴブリンC'].map((name) => GameCharacter.create(name, 1, ''));
    });

    afterEach(() => {
      for (const piece of [speaker, ...pieces]) piece.destroy();
      chatTab.destroy();
      PeerCursor.myCursor = null!;
    });

    function heard(say: () => ChatMessage): { message: ChatMessage; rolled: string[] } {
      const rolled: string[] = [];
      const off = sendMessage$.subscribe((event) => {
        const target = event.messageTarget;
        rolled.push(target?.text ?? '', ...(target?.alike ?? []).map((alike) => alike.text));
      });
      try {
        return { message: say(), rolled };
      } finally {
        off();
      }
    }

    it('fills it with nought in a line aimed at nobody, or said with no copies at all', () => {
      const aimedAtNobody = heard(() =>
        service.sendMessage(chatTab, ':MP-{対象数}*2', null, speaker.identifier, undefined, 0, '', [
          { text: ':MP-{対象数}*2', object: null },
        ])!
      );
      expect(aimedAtNobody.message.text).toBe(':MP-0*2');
      expect(aimedAtNobody.rolled).toEqual([':MP-0*2']);

      expect(service.sendMessage(chatTab, '2d6+{対象数}', null, speaker.identifier)!.text).toBe('2d6+0');
      expect(service.sendAsNamed(chatTab, '2d6+{対象数} 扉', null, '扉').text).toBe('2d6+0 扉');
    });

    it('fills it with every piece a line aimed at them one at a time goes to, in the line and every copy', () => {
      const [first, second] = pieces;
      const { message, rolled } = heard(() =>
        service.sendMessage(
          chatTab,
          '2d6+{対象数} :MP-{対象数} [ゴブリンA]\n2d6+{対象数} [ゴブリンB]',
          null,
          speaker.identifier,
          undefined,
          0,
          '',
          [
            { text: '2d6+{対象数} :MP-{対象数}', object: first },
            { text: '2d6+{対象数}', object: second },
          ]
        )!
      );

      expect(message.text).toBe('2d6+2 :MP-2 [ゴブリンA]\n2d6+2 [ゴブリンB]');
      expect(rolled).toEqual(['2d6+2 :MP-2', '2d6+2']);
    });

    it('fills it alike in every line a line aimed at them all at once comes to, with how many they are all told', () => {
      const together = pieces.map((piece) => piece.name);
      const { message, rolled } = heard(() =>
        service.sendMessage(
          chatTab,
          '2d6+{対象数}+t{防護} [ゴブリンA、ゴブリンB、ゴブリンC]',
          null,
          speaker.identifier,
          undefined,
          0,
          '',
          pieces.map((piece, index) => ({ text: `2d6+{対象数}+${index}`, object: piece, together }))
        )!
      );

      expect(message.text).toBe('2d6+3+t{防護} [ゴブリンA、ゴブリンB、ゴブリンC]');
      expect(rolled).toEqual(['2d6+3+0', '2d6+3+0', '2d6+3+1', '2d6+3+2']);
    });

    it('fills it after the number to beat, leaving that as it would be', () => {
      chatTab.addMessage({
        from: 'System-BCDice',
        originFrom: 'gm',
        name: '<BCDice：ゴブリンA>',
        text: 'DiceBot : (2D6+5) → 9[4,5]+5 → 14',
        tag: 'system',
        timestamp: 1001,
      });

      const said = service.sendMessage(chatTab, '2d6+{対象数}>={目標値}', null, speaker.identifier, undefined, 0, '', [
        { text: '2d6+{対象数}>={目標値}', object: pieces[0] },
      ])!;

      expect(said.text).toBe('2d6+1>=14');
      expect(said.answersTargetNumber).toBe('1');
    });
  });

  describe('prepared words said as they were written', () => {
    let service: ChatMessageService;
    let chatTab: ChatTab;

    beforeEach(() => {
      service = TestBed.inject(ChatMessageService);
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      chatTab = new ChatTab();
      chatTab.initialize();
      ObjectStore.instance.add(chatTab);
    });

    afterEach(() => {
      PeerCursor.myCursor = null!;
    });

    it('rolls nothing in them and reads no command out of them, however long they are', () => {
      const rolled: string[] = [];
      const offRoll = diceTableMessage$.subscribe((event) => rolled.push(event.messageIdentifier));
      const offSend = sendMessage$.subscribe((event) => rolled.push(event.messageIdentifier));
      const long = `S1d100 ${'あ'.repeat(5000)}`;

      const message = service.sendVerbatim(chatTab, long, { kind: 'named', name: '語り手' })!;
      offRoll();
      offSend();

      expect(message.text).toBe(long);
      expect(message.name).toBe('語り手');
      expect(message.tag ?? '').toBe('');
      expect(rolled).toEqual([]);
    });

    it('says them as a piece, with its portrait, or as the room', () => {
      const hero = GameCharacter.create('ヒロ', 1, '');

      const asHero = service.sendVerbatim(chatTab, '行くぞ', { kind: 'character', character: hero })!;
      const asRoom = service.sendVerbatim(chatTab, '夜が来た', { kind: 'system' })!;

      expect([asHero.name, asHero.sendFrom]).toEqual(['ヒロ', hero.identifier]);
      expect(asRoom.isSystemMessage).toBe(true);
    });

    it('says them as a piece in the colour it speaks in, with the bubble of that', () => {
      const hero = GameCharacter.create('ヒロ', 1, '');
      hero.chatColorCode = ['#aa0000', '#00aa00', '#0000aa'];
      hero.chatBubbleLight = ['#ffeeee', '#eeffee', ''];
      hero.chatColorSlot = 1;

      const said = service.sendVerbatim(chatTab, '行くぞ', { kind: 'character', character: hero })!;

      expect([said.messColor, said.messBubbleLight]).toEqual(['#00aa00', '#eeffee']);
    });

    it('says them as a piece in its first colour and bubbles, unless given a colour', () => {
      const hero = GameCharacter.create('ヒロ', 1, '');
      hero.chatColorCode = ['#aa0000', '#00aa00', '#0000aa'];
      hero.chatBubbleLight = ['#ffeeee', '', ''];
      hero.chatBubbleDark = ['#330000', '', ''];

      const own = service.sendVerbatim(chatTab, '行くぞ', { kind: 'character', character: hero })!;
      const given = service.sendVerbatim(
        chatTab,
        '行くぞ',
        { kind: 'character', character: hero },
        { color: '#123456' }
      )!;

      expect([own.messColor, own.messBubbleLight, own.messBubbleDark]).toEqual(['#aa0000', '#ffeeee', '#330000']);
      expect(given.messColor).toBe('#123456');
    });

    it('whispers them to the players named, by their cursors', () => {
      const other = new PeerCursor();
      other.userId = 'pl-user';
      other.name = 'ミナ';
      other.initialize();

      const message = service.sendVerbatim(
        chatTab,
        '秘密の手紙',
        { kind: 'named', name: '手紙' },
        { to: [other.identifier] }
      )!;

      expect(message.to).toBe('pl-user');
      expect(message.name).toBe('手紙 > ミナ');
    });

    it('says nothing where the reader may not speak, unless as the room', () => {
      PeerCursor.myCursor.role = PeerRole.Player;
      chatTab.plCanSpeak = false;

      expect(service.sendVerbatim(chatTab, '…', { kind: 'named', name: '語り手' })).toBeNull();
      expect(service.sendVerbatim(chatTab, '…', { kind: 'system' })).not.toBeNull();
    });

    it('sends the stamps in them as a line said anew goes out', () => {
      Config.instance.stampRules = withStampsAllowed(OPEN_STAMP_RULES, 'line', ['seal:ok'], false);
      try {
        const message = service.sendVerbatim(chatTab, '［絵:image:handout］', { kind: 'named', name: '資料' })!;

        expect(message.attachmentImageIdentifierList).toEqual(['handout']);
      } finally {
        Config.instance.stampRules = OPEN_STAMP_RULES;
      }
    });
  });

  describe('the portrait command at the end of a line', () => {
    let service: ChatMessageService;
    let character: GameCharacter;
    let chatTab: ChatTab;

    beforeEach(() => {
      service = TestBed.inject(ChatMessageService);
      const imageStorage = TestBed.inject(ImageStorage);
      for (const identifier of ['img-0', 'img-1', 'img-2']) imageStorage.add(identifier);

      character = GameCharacter.create('ヒロ', 1, '');
      const image = character.imageDataElement!;
      image.children[0].value = 'img-0';
      image.appendChild(DataElement.create('imageIdentifier', 'img-1', { type: 'image' }, ''));
      image.appendChild(DataElement.create('imageIdentifier', 'img-2', { type: 'image' }, ''));
      setPortraitNameOf(image.children[0], '通常');
      setPortraitNameOf(image.children[1], '笑顔');
      setPortraitNameOf(image.children[2], '怒り2');

      PeerCursor.createMyCursor();
      chatTab = new ChatTab();
      chatTab.initialize();
      ObjectStore.instance.add(chatTab);
    });

    function speak(text: string) {
      return service.sendMessage(chatTab, text, null, character.identifier)!;
    }

    it('takes the command off a line sent with a stamp before the stamp\u2019s words go under it', () => {
      const none = undefined;
      const stamp = { id: 'feel:smile', words: '［にこにこ］' };
      const message = service.sendMessage(
        chatTab,
        'やった @笑顔',
        null,
        character.identifier,
        none,
        none,
        none,
        none,
        none,
        none,
        none,
        none,
        none,
        stamp
      )!;

      expect(message.text).toBe('やった \n［にこにこ］');
      expect(message.imageIdentifier).toBe('img-1');
    });

    it('switches to the portrait the name picks out and takes the command off the line', () => {
      const message = speak('こんにちは @笑顔');

      expect(message.imageIdentifier).toBe('img-1');
      expect(message.text).toBe('こんにちは ');
      expect(character.selectedPortraitIndex).toBe(1);
    });

    it('settles for the first name that starts the same way', () => {
      expect(speak('こんにちは @怒').imageIdentifier).toBe('img-2');
    });

    it('reads a name that ends in digits as a name, not a number', () => {
      expect(speak('こんにちは @怒り2').imageIdentifier).toBe('img-2');
      expect(character.selectedPortraitIndex).toBe(2);
    });

    it('remembers the portrait a number chose', () => {
      speak('こんにちは @2');

      expect(character.selectedPortraitIndex).toBe(1);
    });

    it('minds neither case nor width', () => {
      expect(speak('こんにちは ＠笑顔').imageIdentifier).toBe('img-1');
      expect(speak('こんにちは ＠２').imageIdentifier).toBe('img-1');
      expect(speak('こんにちは ＠ＨＩＤＥ').imageIdentifier).toBe('');
    });

    it('counts the number from the first portrait, not from zero', () => {
      expect(speak('こんにちは @1').imageIdentifier).toBe('img-0');
      expect(speak('こんにちは @3').imageIdentifier).toBe('img-2');
    });

    it('leaves a number no portrait sits at in the line it was typed on', () => {
      expect(speak('こんにちは @0').text).toBe('こんにちは @0');
      expect(speak('こんにちは @4').text).toBe('こんにちは @4');
    });

    it('hides on command', () => {
      expect(speak('こんにちは @hide').imageIdentifier).toBe('');
    });

    it('leaves a name nobody answers to in the line it was typed on', () => {
      const message = speak('こんにちは @存在しない');

      expect(message.text).toBe('こんにちは @存在しない');
      expect(character.selectedPortraitIndex).toBe(0);
    });

    it('remembers the portrait the command chose, not the one it started from', () => {
      speak('こんにちは @笑顔');

      expect(PeerCursor.myCursor.lastControlImageIdentifier).toBe('img-1');
      expect(PeerCursor.myCursor.lastControlImageIndex).toBe(1);
    });

    it('leaves the cursor as it was when the same piece speaks again with the same portrait', () => {
      speak('こんにちは @笑顔');
      const update = vi.spyOn(PeerCursor.myCursor, 'update');

      speak('もう一度 @笑顔');

      expect(update).not.toHaveBeenCalled();
      expect(PeerCursor.myCursor.lastControlSendFrom).toBe(character.identifier);
      expect(PeerCursor.myCursor.lastControlImageIndex).toBe(1);

      speak('こんにちは @怒り');

      expect(update).toHaveBeenCalled();
      expect(PeerCursor.myCursor.lastControlImageIndex).toBe(2);
    });
    describe('spoken by a guest on a room server, which writes no piece', () => {
      let resourceEdits: string[];
      let stopListening: () => void;

      beforeEach(() => {
        PeerCursor.myCursor.role = PeerRole.Guest;
        vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
        resourceEdits = [];
        stopListening = resourceEditMessage$.subscribe((event) => resourceEdits.push(event.messageIdentifier));
      });

      afterEach(() => stopListening());

      it('shows the portrait on the line but leaves the piece showing its own', () => {
        const message = speak('こんにちは @笑顔');

        expect(message.imageIdentifier).toBe('img-1');
        expect(character.selectedPortraitIndex).toBe(0);
      });

      it('stands the portrait in none of the tab’s slots, which the server would put back', () => {
        vi.spyOn(service as unknown as { findImagePos(id: string): number }, 'findImagePos').mockReturnValue(1);
        const slots = [...chatTab.imageIdentifier];

        speak('こんにちは @笑顔');

        expect(chatTab.imageIdentifier).toEqual(slots);
      });

      it('stands no portrait in the tab’s slots for a stamp either', () => {
        vi.spyOn(service as unknown as { findImagePos(id: string): number }, 'findImagePos').mockReturnValue(1);
        chatTab.guestCanSpeak = true;
        const slots = [...chatTab.imageIdentifier];

        service.sendStamp(chatTab, 'seal:ok', '［了解］', character.identifier);

        expect(chatTab.imageIdentifier).toEqual(slots);
      });

      it('stands no portrait in a tab’s slots for a line copied there either', () => {
        const other = new ChatTab();
        other.initialize();
        ObjectStore.instance.add(other);
        const said = chatTab.addMessage({
          from: 'me',
          name: 'ヒロ',
          text: 'こんにちは',
          timestamp: 1000,
          imageIdentifier: 'img-1',
          imagePos: 1,
        });
        const slots = [...other.imageIdentifier];

        service.copyMessageToTab(said, other);

        expect(other.imageIdentifier).toEqual(slots);
        other.destroy();
      });

      it('reads no resource edit out of the line', () => {
        speak(':HP-3');
        expect(resourceEdits).toEqual([]);
      });

      it.each(['&*-', '&*バフ-', '&*デバフ-', 't&*-', 't&*debuff-', '&&*-', '&&*バフ-', 's&*-'])(
        'reads no clearing of buffs out of the line %s, on a room server or among peers',
        (line) => {
          speak(line);
          vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue(null);
          speak(line);
          expect(resourceEdits).toEqual([]);

          PeerCursor.myCursor.role = PeerRole.Player;
          const again = speak(line);
          expect(resourceEdits).toEqual([again.identifier]);
        }
      );

      it.each([
        ':*=既定',
        ':HP=default',
        ':HP^=既定',
        't:*=既定',
        '&リセット-',
        't&reset-',
        '&&リセット-',
        's&リセット-',
      ])(
        'reads no putting back of values out of the line %s, on a room server or among peers (acceptance 15)',
        (line) => {
          speak(line);
          vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue(null);
          speak(line);
          expect(resourceEdits).toEqual([]);

          PeerCursor.myCursor.role = PeerRole.Player;
          const again = speak(line);
          expect(resourceEdits).toEqual([again.identifier]);
        }
      );

      it('changes no piece among peers either, where a guest may change none by its sheet', () => {
        vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue(null);

        const message = speak(':HP-3 @笑顔');

        expect(resourceEdits).toEqual([]);
        expect(message.imageIdentifier).toBe('img-1');
        expect(character.selectedPortraitIndex).toBe(0);

        PeerCursor.myCursor.role = PeerRole.Player;
        const again = speak(':HP-3 @笑顔');
        expect(resourceEdits).toEqual([again.identifier]);
        expect(character.selectedPortraitIndex).toBe(1);
      });
    });
  });
});
