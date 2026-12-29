import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { AwayService } from '@axe/application/ui/away.service';
import { AwayNoticePreferenceService } from '@axe/application/ui/away-notice-preference.service';
import { type BrowserNotice, BrowserNoticeService } from '@axe/application/ui/browser-notice.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import { UnseenTitleService } from '@axe/application/ui/unseen-title.service';
import { emitAlarmPop, emitAlarmTimeUp } from '@axe/core/event/domain-events';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { GameCharacter } from '@axe/domain/character/game-character';
import type { ChatMessageContext } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { turnStartMark, TurnState } from '@axe/domain/tabletop/turn-state';
import { AwayNoticeEventHandlerService } from '@axe/features/away-notice/away-notice-event-handler.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('AwayNoticeEventHandlerService', () => {
  const away = signal(true);
  let shown: BrowserNotice[];
  let counted: number;
  let tab: ChatTab;
  let mine: GameCharacter;

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEYS.awayNotice);
    away.set(true);
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: AwayService, useValue: { away } }],
    });
    beMyself('me');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.name = 'アキラの人';
    PeerCursor.myCursor.role = PeerRole.Player;
    shown = [];
    counted = 0;
    vi.spyOn(TestBed.inject(BrowserNoticeService), 'show').mockImplementation((notice) => void shown.push(notice));
    vi.spyOn(TestBed.inject(UnseenTitleService), 'note').mockImplementation(() => void counted++);
    TestBed.inject(AwayNoticePreferenceService).setBrowser(true);
    TestBed.inject(AwayNoticeEventHandlerService);
    tab = new ChatTab();
    tab.initialize();
    tab.name = 'メイン';
    mine = GameCharacter.create('アキラ', 1, '');
    mine.owner = 'me';
  });

  afterEach(() => {
    TurnState.instance.turnStart = '';
    mine.destroy();
    tab.destroy();
    vi.restoreAllMocks();
    localStorage.removeItem(STORAGE_KEYS.awayNotice);
  });

  function said(fields: Partial<ChatMessageContext>): void {
    tab.addMessage({ from: 'noah', name: 'ノア', text: 'やあ', tag: '', timestamp: Date.now(), ...fields });
  }

  it('counts every line that came in the title, and shows a notice for none of them unless asked to', () => {
    said({});
    said({ text: 'もう一つ' });
    expect(counted).toBe(2);
    expect(shown).toEqual([]);

    TestBed.inject(AwayNoticePreferenceService).setKind('lines', true);
    said({ text: '三つ目' });
    expect(shown.map(({ title, body }) => [title, body])).toEqual([['ノア（メイン）', '三つ目']]);
  });

  it('tells the game master, and nobody else, that a turn is past its deadline', async () => {
    const snack = vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => {});
    const beLate = (at: number) => {
      const { identifier } = mine;
      const turnStart = turnStartMark(identifier, at);
      Object.assign(TurnState.instance, {
        phase: 'acting',
        round: 1,
        turnHours: 1,
        currentIdentifier: identifier,
        turnStart,
      });
      TestBed.inject(ObjectChangeService).notifyChanged('TurnState');
      TestBed.tick();
    };
    beLate(Date.now() - 2 * 60 * 60 * 1000);
    expect([shown, snack.mock.calls]).toEqual([[], []]);

    PeerCursor.myCursor.role = PeerRole.GameMaster;
    beLate(Date.now());
    beLate(Date.now() - 2 * 60 * 60 * 1000);
    expect(shown.map(({ about }) => about)).toEqual([`late ${TurnState.instance.turnStart}`]);
    away.set(false);
    beLate(Date.now());
    beLate(Date.now() - 3 * 60 * 60 * 1000);
    expect([shown.length, snack.mock.calls.length]).toEqual([1, 1]);
    Object.assign(TurnState.instance, { phase: 'idle', round: 0, turnHours: 0, currentIdentifier: '' });
  });

  it('tells of a whisper to the reader without its words, and says nothing at all of one to others', () => {
    said({ to: 'mina', name: 'ノア > ミナ', text: '合図は月' });
    expect([counted, shown]).toEqual([0, []]);

    said({ to: 'me mina', name: 'ノア > アキラ、ミナ', text: '合図は月' });
    expect(shown.map(({ title, body }) => [title, body])).toEqual([['ノアから秘話', '開くと読めます']]);
  });

  it('tells of a line that calls the reader or their character by name', () => {
    said({ text: 'アキラ、どうする？' });

    expect(shown.map(({ title, body }) => [title, body])).toEqual([['ノア（メイン）', 'アキラ、どうする？']]);
  });

  it('says nothing of the reader’s own lines, a dice bot’s answers, a tab they may not read, or lines of long ago', () => {
    TestBed.inject(AwayNoticePreferenceService).setKind('lines', true);
    said({ from: 'me' });
    said({ from: 'System-BCDice', originFrom: 'noah', tag: 'system', text: '2D6 → 7' });
    said({ timestamp: Date.now() - 60_000 });
    tab.plCanView = false;
    said({});

    expect([counted, shown]).toEqual([0, []]);
  });

  it('says nothing while the reader is looking', () => {
    away.set(false);
    said({ text: 'アキラ！' });
    emitAlarmPop({ title: '休憩', time: 10 });

    expect([counted, shown]).toEqual([0, []]);
  });

  it('opens the chat on the line as its notice is pressed', () => {
    const show = vi.spyOn(TestBed.inject(RoomPanelService), 'show').mockImplementation(() => undefined);
    said({ text: 'アキラ！' });

    shown[0].press!();

    const line = tab.chatMessages[tab.chatMessages.length - 1];
    expect(TestBed.inject(UiSignalService).chatOpenRequest()?.messageIdentifier).toBe(line.identifier);
    expect(show).toHaveBeenCalledWith('chatWindow');
  });

  it('tells of the turn of the reader’s own character, and of nobody else’s', async () => {
    const other = GameCharacter.create('ミナ', 1, '');
    other.owner = 'mina';
    TurnState.instance.round = 3;
    for (const piece of [other, mine]) {
      TurnState.instance.turnStart = turnStartMark(piece.identifier, Date.now());
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    other.destroy();

    expect(shown.map(({ title, body }) => [title, body])).toEqual([
      ['手番です', 'アキラの手番が来ました（ラウンド3）'],
    ]);
  });

  it('tells of an alarm once however it goes off, by one notice about the same', () => {
    emitAlarmTimeUp({ seconds: 10, target: '全員', title: '休憩' });
    emitAlarmPop({ title: '休憩', time: 10 });

    expect(new Set(shown.map(({ about }) => about)).size).toBe(1);
    expect(shown[0].title).toBe('アラーム：休憩');
  });
});
