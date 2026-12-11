import { TestBed } from '@angular/core/testing';
import { ChatClockService } from '@axe/application/chat/chat-clock.service';
import { PortraitCueService } from '@axe/application/chat/portrait-cue.service';
import { IPeerContext } from '@axe/core/network/peer-context';
import { resetPeerContextProvider, setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ChatMessage, ChatMessageContext } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { PORTRAIT_CUE_MS } from '@axe/domain/chat/portrait-cue';
import { encodeVnEmote, VN_EMOTE_DEFAULT } from '@axe/domain/visual-novel/vn-emote';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('PortraitCueService', () => {
  let cues: PortraitCueService;
  let tab: ChatTab;

  function say(name: string, pos: number, fields: Partial<ChatMessageContext> = {}): ChatMessage {
    return tab.addMessage({
      from: 'me',
      name,
      imageIdentifier: `${name}.png`,
      imagePos: pos,
      text: '行くぞ',
      timestamp: Date.now(),
      ...fields,
    });
  }

  /** Lets the store announce what changed, which it gathers up and sends after the current task. */
  async function changesAnnounced(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
  }

  const standing = () =>
    [...cues.cuesOf(tab.identifier).values()].map((cue) => `${cue.pos}:${cue.portraitEmote}:${cue.emotionMark}`);

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    vi.useFakeTimers();
    setPeerContextProvider({
      peerContext: { userId: 'me', peerId: 'me/peer' } as IPeerContext,
      peerContexts: [],
      peerIds: [],
      peerId: 'me/peer',
    });
    ChatTabList.instance.initialize();
    tab = new ChatTab();
    tab.initialize();
    ChatTabList.instance.appendChild(tab);
    vi.spyOn(TestBed.inject(ChatClockService), 'now').mockImplementation(() => Date.now());
    cues = TestBed.inject(PortraitCueService);
  });

  afterEach(() => {
    for (const chatTab of [...ChatTabList.instance.chatTabs]) chatTab.destroy();
    resetPeerContextProvider();
    vi.useRealTimers();
  });

  it('stands what a line said now asks of its portrait over its place, for as long as a cue lasts', async () => {
    say('ヒロ', 2, { vnEmote: encodeVnEmote({ ...VN_EMOTE_DEFAULT, portraitEmote: 'jump', emotionMark: 'surprise' }) });
    await changesAnnounced();
    expect(standing()).toEqual(['2:jump:surprise']);

    vi.advanceTimersByTime(PORTRAIT_CUE_MS - 1);
    expect(standing()).toEqual(['2:jump:surprise']);
    vi.advanceTimersByTime(1);
    expect(standing()).toEqual([]);
  });

  it('stands a cue for a line staged with nothing, for the hop the reader may have on', async () => {
    say('ヒロ', 2);
    await changesAnnounced();
    expect(standing()).toEqual(['2:none:none']);
  });

  it('gives a second line from the same place a cue of its own, which lasts its own time', async () => {
    say('ヒロ', 2);
    await changesAnnounced();
    const first = cues.cuesOf(tab.identifier).get(2)?.key;
    vi.advanceTimersByTime(PORTRAIT_CUE_MS - 1000);
    say('ヒロ', 2, { vnEmote: encodeVnEmote({ ...VN_EMOTE_DEFAULT, emotionMark: 'heart' }) });
    await changesAnnounced();
    expect(cues.cuesOf(tab.identifier).get(2)?.key).not.toBe(first);

    vi.advanceTimersByTime(1000);
    expect(standing()).toEqual(['2:none:heart']);
    vi.advanceTimersByTime(PORTRAIT_CUE_MS - 1000);
    expect(standing()).toEqual([]);
  });

  it('asks nothing of a line said before, as the log arriving on joining brings', async () => {
    say('ヒロ', 2, { timestamp: Date.now() - PORTRAIT_CUE_MS });
    await changesAnnounced();
    expect(standing()).toEqual([]);
  });

  it('asks nothing of a whisper, which stands no portrait', async () => {
    say('ヒロ', 2, { to: 'you' });
    await changesAnnounced();
    expect(standing()).toEqual([]);
  });

  it('keeps each tab’s cues to itself', async () => {
    const other = new ChatTab();
    other.initialize();
    ChatTabList.instance.appendChild(other);
    other.addMessage({
      from: 'me',
      name: 'ミナ',
      imageIdentifier: 'mina.png',
      imagePos: 5,
      text: 'はい',
      timestamp: Date.now(),
    });
    await changesAnnounced();
    expect(standing()).toEqual([]);
    expect([...cues.cuesOf(other.identifier).keys()]).toEqual([5]);
  });
});
