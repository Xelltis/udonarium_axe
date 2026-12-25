import { TestBed } from '@angular/core/testing';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { localDispatch } from '@axe/core/network/network-messaging';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ChatTabReadersEventHandlerService } from '@axe/features/chat/chat-tab-readers-event-handler.service';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatTabReadersEventHandlerService', () => {
  let here: PeerCursor[];
  let reviews: number;
  let secret: ChatTab;
  let snackbar: SnackbarService;

  function seat(userId: string, name: string): PeerCursor {
    const cursor = new PeerCursor();
    cursor.initialize();
    cursor.userId = userId;
    cursor.name = name;
    cursor.role = PeerRole.Player;
    here.push(cursor);
    return cursor;
  }

  function leave(cursor: PeerCursor): void {
    here = here.filter((one) => one !== cursor);
    cursor.destroy();
  }

  async function review(): Promise<void> {
    const context = PeerCursor.myCursor.toContext();
    localDispatch('UPDATE_GAME_OBJECT', { ...context, majorVersion: context.majorVersion + ++reviews });
    await vi.advanceTimersByTimeAsync(1000);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    reviews = 0;
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    beMyself('master');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    here = [PeerCursor.myCursor];
    vi.spyOn(PeerCursor, 'linkedCursors').mockImplementation(() => here);
    secret = ChatTabList.instance.addChatTab('密談');
    secret.chooseReader('akira', 'アキラ');
    snackbar = TestBed.inject(SnackbarService);
    TestBed.inject(ChatTabReadersEventHandlerService);
  });

  afterEach(() => {
    snackbar.dismiss();
    vi.useRealTimers();
    vi.restoreAllMocks();
    for (const cursor of here) if (cursor !== PeerCursor.myCursor) cursor.destroy();
    for (const tab of [...ChatTabList.instance.chatTabs]) tab.destroy();
    ChatTabList.forget();
  });

  it('offers to let somebody back in who came in under the name of a reader who left, and does so at a press', async () => {
    seat('akira-again', 'アキラ');
    await review();

    expect(snackbar.current()?.message).toBe('アキラは「密談」を読める人でした');
    expect(secret.readers).toBe('akira');

    snackbar.runAction();
    expect(secret.readers).toBe('akira-again');
  });

  it('offers it once, and never for a name nobody chosen went by', async () => {
    seat('haru', 'ハル');
    await review();
    expect(snackbar.current()).toBeNull();

    seat('akira-again', 'アキラ');
    await review();
    expect(snackbar.current()).not.toBeNull();
    snackbar.dismiss();
    await review();
    expect(snackbar.current()).toBeNull();
  });

  it('offers nothing while the reader is here, and to nobody but the game master', async () => {
    const akira = seat('akira', 'アキラ');
    seat('other', 'アキラ');
    await review();
    expect(snackbar.current()).toBeNull();

    leave(akira);
    PeerCursor.myCursor.role = PeerRole.Player;
    await review();
    expect(snackbar.current()).toBeNull();
  });

  it('keeps the name a reader changed to, to know them by it once they have left', async () => {
    const akira = seat('akira', '夜のアキラ');
    await review();

    expect(secret.readerNameOf('akira')).toBe('夜のアキラ');
    leave(akira);
    seat('akira-again', '夜のアキラ');
    await review();
    expect(snackbar.current()?.message).toContain('夜のアキラ');
  });
});
