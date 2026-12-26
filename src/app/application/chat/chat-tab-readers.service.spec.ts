import { TestBed } from '@angular/core/testing';
import { ChatTabReadersService } from '@axe/application/chat/chat-tab-readers.service';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { SYSTEM_CHAT_TAB_IDENTIFIER } from '@axe/domain/chat/constants';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatTabReadersService', () => {
  let readers: ChatTabReadersService;
  let tab: ChatTab;
  let here: PeerCursor[];

  function seat(name: string, role: PeerRole = PeerRole.Player): PeerCursor {
    const cursor = new PeerCursor();
    cursor.initialize();
    cursor.userId = `user-${name}`;
    cursor.peerId = `peer-${name}`;
    cursor.name = name;
    cursor.role = role;
    here.push(cursor);
    return cursor;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    beMyself('master');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    here = [PeerCursor.myCursor];
    vi.spyOn(PeerCursor, 'linkedCursors').mockImplementation(() => here);
    readers = TestBed.inject(ChatTabReadersService);
    tab = new ChatTab();
    tab.initialize();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const cursor of here) if (cursor !== PeerCursor.myCursor) cursor.destroy();
    tab.destroy();
  });

  it('lists the seats in the room but the game masters, guests among them, and says who is chosen', () => {
    seat('アキラ');
    seat('ハル', PeerRole.Guest);
    seat('進行役', PeerRole.GameMaster);
    readers.toggle(tab, 'user-アキラ');

    expect(readers.seats(tab)).toEqual([
      { userId: 'user-アキラ', name: 'アキラ', isGuest: false, chosen: true },
      { userId: 'user-ハル', name: 'ハル', isGuest: true, chosen: false },
    ]);
    expect(readers.names(tab)).toEqual(['アキラ']);

    readers.toggle(tab, 'user-アキラ');
    expect(readers.names(tab)).toEqual([]);
  });

  it('keeps a reader who left under the name they went by, and hands their place to a seat here', () => {
    const akira = seat('アキラ');
    readers.toggle(tab, akira.userId);
    here = here.filter((cursor) => cursor !== akira);
    akira.destroy();
    expect(readers.absent(tab)).toEqual([{ userId: 'user-アキラ', name: 'アキラ' }]);

    const back = seat('アキラ');
    back.userId = 'user-アキラ-again';
    readers.handOver(tab, 'user-アキラ', 'user-アキラ-again');

    expect(tab.readers).toBe('user-アキラ-again');
    expect(readers.absent(tab)).toEqual([]);
  });

  it('is the game master’s alone to choose, never for the system tab, and changes nothing for anyone else', () => {
    seat('アキラ');
    const system = new ChatTab(SYSTEM_CHAT_TAB_IDENTIFIER);
    expect(readers.mayChoose(tab)).toBe(true);
    expect(readers.mayChoose(system)).toBe(false);

    PeerCursor.myCursor.role = PeerRole.Player;
    expect(readers.mayChoose(tab)).toBe(false);
    readers.toggle(tab, 'user-アキラ');
    expect(tab.readers ?? '').toBe('');
    expect(tab.plCanView).toBe(true);
  });

  it('is not offered on a room server too old to hand the tab to those chosen', () => {
    vi.spyOn(TestBed.inject(ServerFeaturesService), 'supports').mockImplementation((one) => one !== 'chatTabReaders');

    expect(readers.mayChoose(tab)).toBe(false);
  });
});
