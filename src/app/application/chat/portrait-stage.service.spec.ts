import { TestBed } from '@angular/core/testing';
import { ChatClockService } from '@axe/application/chat/chat-clock.service';
import { PortraitStageService, STAGE_BALLOON_LEAVE_MS } from '@axe/application/chat/portrait-stage.service';
import { SPEECH_BUBBLE_WAIT_MS } from '@axe/application/chat/speech-bubble.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { IPeerContext } from '@axe/core/network/peer-context';
import { resetPeerContextProvider, setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ChatMessage, ChatMessageContext } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { STAGED_LINE_MS } from '@axe/domain/chat/staged-line';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('PortraitStageService', () => {
  let stage: PortraitStageService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    stage = TestBed.inject(PortraitStageService);
  });

  it('stands nothing until a docked chat stands its portraits', () => {
    expect(stage.staged()).toBe(false);
    expect(stage.tabs()).toEqual([]);
  });

  it('stands each tab once, in the order the chats were docked, and moves a chat to the tab it shows now', () => {
    const left = {};
    const top = {};
    stage.stand(left, { tab: 'main', hovered: false });
    stage.stand(top, { tab: 'sub', hovered: false });
    stage.stand({}, { tab: 'main', hovered: false });
    expect(stage.tabs()).toEqual(['main', 'sub']);
    stage.stand(top, { tab: 'main', hovered: false });
    expect(stage.tabs()).toEqual(['main']);
  });

  it('tells whether the pointer is over a docked chat showing the tab', () => {
    const left = {};
    stage.stand(left, { tab: 'main', hovered: false });
    stage.stand({}, { tab: 'sub', hovered: true });
    expect(stage.hovered('main')).toBe(false);
    expect(stage.hovered('sub')).toBe(true);
    stage.stand(left, { tab: 'main', hovered: true });
    expect(stage.hovered('main')).toBe(true);
  });

  it('takes a chat’s portraits off as it floats again or goes, and leaves the rest', () => {
    const left = {};
    const top = {};
    stage.stand(left, { tab: 'main', hovered: false });
    stage.stand(top, { tab: 'sub', hovered: false });
    stage.leave(left);
    expect(stage.tabs()).toEqual(['sub']);
    stage.leave(left);
    stage.leave(top);
    expect(stage.staged()).toBe(false);
  });

  it('stands no tab a chat floating on the page shows, until that chat is docked or goes', () => {
    const floating = {};
    stage.stand({}, { tab: 'main', hovered: false });
    stage.stand({}, { tab: 'sub', hovered: false });
    stage.standInWindow(floating, 'main');
    expect(stage.tabs()).toEqual(['sub']);

    stage.stand(floating, { tab: 'main', hovered: false });
    expect(stage.tabs()).toEqual(['main', 'sub']);

    stage.standInWindow(floating, 'sub');
    expect(stage.tabs()).toEqual(['main']);
    stage.leave(floating);
    expect(stage.tabs()).toEqual(['main', 'sub']);
  });

  it('stands nothing while the only tab docked is shown in a floating chat as well', () => {
    stage.stand({}, { tab: 'main', hovered: false });
    stage.standInWindow({}, 'main');

    expect(stage.staged()).toBe(false);
  });

  it('tells nothing new where a chat stands as it stood', () => {
    const chat = {};
    stage.stand(chat, { tab: 'main', hovered: false });
    const tabs = stage.tabs();
    stage.stand(chat, { tab: 'main', hovered: false });
    expect(stage.tabs()).toBe(tabs);
  });

  describe('the balloons over the places', () => {
    let tab: ChatTab;
    const docked = {};

    function say(name: string, pos: number, text: string, fields: Partial<ChatMessageContext> = {}): ChatMessage {
      return tab.addMessage({
        from: 'me',
        name,
        imageIdentifier: `${name}.png`,
        imagePos: pos,
        text,
        timestamp: Date.now(),
        ...fields,
      });
    }

    function answer(to: ChatMessage, text: string, fields: Partial<ChatMessageContext> = {}): ChatMessage {
      return tab.addMessage({
        from: 'System-BCDice',
        originFrom: 'me',
        tag: 'system',
        name: `<BCDice：${to.name}>`,
        text,
        timestamp: to.timestamp + 1,
        imageIdentifier: '',
        ...fields,
      });
    }

    /** Lets the store announce what changed, which it gathers up and sends after the current task. */
    async function changesAnnounced(): Promise<void> {
      await Promise.resolve();
      await Promise.resolve();
    }

    const shown = () => stage.balloonsOf(tab.identifier).map((balloon) => `${balloon.pos}:${balloon.text}`);

    beforeEach(() => {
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
      stage.stand(docked, { tab: tab.identifier, hovered: false });
    });

    afterEach(() => {
      stage.leave(docked);
      for (const chatTab of [...ChatTabList.instance.chatTabs]) chatTab.destroy();
      resetPeerContextProvider();
      vi.useRealTimers();
    });

    it('brings what a character says up over its place after a moment, and takes it down after its time', () => {
      say('ヒロ', 2, '剣を抜く。「かかってこい！」');
      expect(shown()).toEqual([]);

      vi.advanceTimersByTime(SPEECH_BUBBLE_WAIT_MS);
      expect(stage.balloonsOf(tab.identifier)).toEqual([
        expect.objectContaining({ pos: 2, name: 'ヒロ', text: 'かかってこい！', shape: 'shout', leaving: false }),
      ]);

      vi.advanceTimersByTime(STAGED_LINE_MS - SPEECH_BUBBLE_WAIT_MS - STAGE_BALLOON_LEAVE_MS);
      expect(stage.balloonsOf(tab.identifier)[0].leaving).toBe(true);
      vi.advanceTimersByTime(STAGE_BALLOON_LEAVE_MS);
      expect(shown()).toEqual([]);
    });

    it('shows the answer to a roll call, kept as keys, in the words of whoever sees it', () => {
      const t = TestBed.inject(TRANSLATE_FN);
      const said = `${t('feature.vote.rollCallPrefix')}${t('feature.vote.voteResult', { choice: '準備完了', voted: 1, total: 3 })}`;
      say(
        'ヒロ',
        2,
        encodeI18nList(
          [
            encodeI18nMessage('feature.vote.rollCallPrefix'),
            encodeI18nMessage('feature.vote.voteResult', { choice: '準備完了', voted: 1, total: 3 }),
          ],
          ''
        )
      );
      vi.advanceTimersByTime(SPEECH_BUBBLE_WAIT_MS);
      expect(shown()).toEqual([`2:${said}`]);
    });

    it('keeps one balloon for each speaker, its latest line, and puts the one said last at the end', () => {
      say('ヒロ', 2, 'ひとつめ');
      vi.advanceTimersByTime(SPEECH_BUBBLE_WAIT_MS);
      say('ミナ', 7, 'はい');
      vi.advanceTimersByTime(SPEECH_BUBBLE_WAIT_MS);
      say('ヒロ', 4, 'ふたつめ');
      vi.advanceTimersByTime(SPEECH_BUBBLE_WAIT_MS);

      expect(shown()).toEqual(['7:はい', '4:ふたつめ']);
    });

    it('brings up the result of a roll over the place of the line that rolled it, in its stead', () => {
      const roll = say('ヒロ', 2, '2d6 攻撃');
      answer(roll, '(2D6) ＞ 7[3,4] ＞ 7');
      expect(shown()).toEqual(['2:(2D6) ＞ 7[3,4] ＞ 7']);

      vi.advanceTimersByTime(SPEECH_BUBBLE_WAIT_MS);
      expect(shown()).toEqual(['2:(2D6) ＞ 7[3,4] ＞ 7']);
    });

    it('brings nothing up for a secret roll, nor for a line the tool answers as a resource change', () => {
      const secret = say('ヒロ', 2, 's2d6');
      answer(secret, '(2D6) ＞ 7', { tag: 'system secret' });
      vi.advanceTimersByTime(SPEECH_BUBBLE_WAIT_MS);
      expect(shown()).toEqual([]);

      const change = say('ヒロ', 2, ':HP-3', { timestamp: Date.now() + 50 });
      tab.addMessage({
        from: 'System',
        originFrom: 'me',
        tag: 'system',
        name: 'ヒロ',
        text: 'HP 10 → 7',
        timestamp: change.timestamp + 2,
      });
      vi.advanceTimersByTime(SPEECH_BUBBLE_WAIT_MS);
      expect(shown()).toEqual([]);
    });

    it('brings nothing up for a whisper, a line from before, nor while no chat is docked', () => {
      say('ヒロ', 2, 'ひみつ', { to: 'you' });
      say('ヒロ', 2, 'むかしむかし', { timestamp: Date.now() - STAGED_LINE_MS });
      vi.advanceTimersByTime(SPEECH_BUBBLE_WAIT_MS);
      expect(shown()).toEqual([]);

      stage.leave(docked);
      say('ヒロ', 2, '誰もいない');
      vi.advanceTimersByTime(SPEECH_BUBBLE_WAIT_MS);
      expect(shown()).toEqual([]);
    });

    it('takes the balloons down as the last docked chat floats again', () => {
      say('ヒロ', 2, 'こんにちは');
      vi.advanceTimersByTime(SPEECH_BUBBLE_WAIT_MS);
      expect(shown()).toEqual(['2:こんにちは']);

      stage.leave(docked);
      expect(shown()).toEqual([]);
    });

    it('draws a balloon in the colour its line asked for, and in the new one where the line is given another', async () => {
      const colours = () => stage.balloonsOf(tab.identifier).map((one) => [one.messBubbleLight, one.messBubbleDark]);
      const line = say('ヒロ', 2, 'やあ', { messBubbleLight: '#ffeeee', messBubbleDark: '#330000' });
      vi.advanceTimersByTime(SPEECH_BUBBLE_WAIT_MS);
      expect(colours()).toEqual([['#ffeeee', '#330000']]);

      line.messBubbleDark = '#003300';
      await changesAnnounced();
      expect(colours()).toEqual([['#ffeeee', '#003300']]);

      line.messBubbleLight = '#eeffee';
      await changesAnnounced();
      expect(colours()).toEqual([['#eeffee', '#003300']]);
    });

    it('takes a balloon down when its line is deleted, and shows the new words of an edited one', async () => {
      const line = say('ヒロ', 2, 'こんにちは');
      vi.advanceTimersByTime(SPEECH_BUBBLE_WAIT_MS);

      line.edit('こんばんは', '', Date.now());
      await changesAnnounced();
      expect(shown()).toEqual(['2:こんばんは']);

      line.pseudoDelete(Date.now());
      await changesAnnounced();
      expect(shown()).toEqual([]);
    });
  });
});
