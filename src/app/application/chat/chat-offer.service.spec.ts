import { TestBed } from '@angular/core/testing';
import { ActiveChatTabService } from '@axe/application/chat/active-chat-tab.service';
import { ChatOfferService } from '@axe/application/chat/chat-offer.service';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { MAX_CHAT_OFFER_LENGTH, readChatOffer } from '@axe/domain/chat/chat-offer';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { OUT_OF_STORY_TAG } from '@axe/domain/chat/constants';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatOfferService', () => {
  let service: ChatOfferService;
  let main: ChatTab;
  let reading: ChatTab;

  beforeEach(() => {
    beMyself('me');
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.name = 'アリス';
    PeerCursor.myCursor.role = PeerRole.Player;
    main = ChatTabList.instance.addChatTab('メイン');
    reading = ChatTabList.instance.addChatTab('雑談');
    TestBed.inject(ActiveChatTabService).set(reading.identifier);
    service = TestBed.inject(ChatOfferService);
  });

  afterEach(() => {
    main.destroy();
    reading.destroy();
  });

  it('hands a setting round the tab being read, as the reader themselves, under the words given', () => {
    const result = service.handRound('panelLayout', { name: '戦闘用', frames: [] }, '配置を配ります');

    const line = 'sent' in result ? result.sent : null;
    expect(line?.parent).toBe(reading);
    expect(line?.text).toBe('配置を配ります');
    expect(line?.name).toBe('アリス');
    expect(line?.sendFrom).toBe(PeerCursor.myCursor.identifier);
    expect(line?.tags).toContain(OUT_OF_STORY_TAG);
    expect(readChatOffer(line?.offer)).toEqual({
      ok: true,
      kind: 'panelLayout',
      body: { name: '戦闘用', frames: [] },
    });
  });

  it('hands nothing round for a guest', () => {
    PeerCursor.myCursor.role = PeerRole.Guest;

    expect(service.handRound('panelLayout', { frames: [] }, 'x')).toEqual({ refused: 'notAllowed' });
    expect(reading.chatMessages).toHaveLength(0);
  });

  it('goes to a tab the reader may speak in where they may not speak in the one being read', () => {
    reading.plCanSpeak = false;

    const result = service.handRound('hotbarPage', { page: 0, slots: [] }, 'x');

    expect('sent' in result && result.sent.parent).toBe(main);
  });

  it('sends nothing longer than a line may carry, and says so', () => {
    expect(service.handRound('hotbarPage', { text: 'x'.repeat(MAX_CHAT_OFFER_LENGTH) }, 'x')).toEqual({
      refused: 'tooLarge',
    });
    expect(reading.chatMessages).toHaveLength(0);
  });

  it('is written into a saved room and read back from it, whatever its text holds', () => {
    const result = service.handRound('panelLayout', { name: '<b>"&\'</b>', frames: [] }, 'x');
    const line = (result as { sent: ChatMessage }).sent;

    const xml = ObjectSerializer.instance.toXml(line);
    const read = ObjectSerializer.instance.parseXml(xml) as ChatMessage;

    expect(readChatOffer(read.offer)).toEqual(readChatOffer(line.offer));
  });

  it('leaves every other line without one, so that nothing else is written into a saved room', () => {
    const line = reading.addMessage({ text: 'ただの発言', from: 'me' });

    expect(ObjectSerializer.instance.toXml(line)).not.toContain('offer=');
  });
});
