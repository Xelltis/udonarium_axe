import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ChatTabReadersBandComponent } from '@axe/features/chat/chat-tab-readers-band/chat-tab-readers-band.component';
import { ChatTabReadersComponent } from '@axe/features/chat/chat-tab-setting/chat-tab-readers.component';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatTabReadersComponent', () => {
  let fixture: ComponentFixture<ChatTabReadersComponent>;
  let tab: ChatTab;
  let here: PeerCursor[];
  const root = () => fixture.nativeElement as HTMLElement;
  const find = <T extends HTMLElement>(testId: string) => root().querySelector<T>(`[data-testid="${testId}"]`);
  const rows = () => Array.from(root().querySelectorAll<HTMLElement>('[data-testid="chat-tab-reader"]'));

  function seat(name: string): PeerCursor {
    const cursor = new PeerCursor();
    cursor.initialize();
    cursor.userId = `user-${name}`;
    cursor.name = name;
    cursor.role = PeerRole.Player;
    here.push(cursor);
    return cursor;
  }

  function byChoice(): void {
    find<HTMLInputElement>('chat-tab-readers-by-choice')!.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  async function tick(name: string): Promise<void> {
    const row = rows().find((one) => one.textContent?.includes(name))!;
    row.querySelector('input')!.dispatchEvent(new Event('change'));
    TestBed.inject(ObjectChangeService).notifyChanged(tab.identifier);
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ChatTabReadersComponent, ChatTabReadersBandComponent],
      providers: [...TEST_PROVIDERS],
    });
    beMyself('master');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    here = [PeerCursor.myCursor];
    vi.spyOn(PeerCursor, 'linkedCursors').mockImplementation(() => here);
    seat('アキラ');
    seat('ミナ');
    tab = new ChatTab();
    tab.initialize();
    fixture = TestBed.createComponent(ChatTabReadersComponent);
    fixture.componentRef.setInput('tab', tab);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const cursor of here) if (cursor !== PeerCursor.myCursor) cursor.destroy();
    tab.destroy();
  });

  it('leaves the tab as it is until somebody is picked, and says so', () => {
    expect(rows()).toEqual([]);

    byChoice();

    expect(rows().map((row) => row.textContent?.trim())).toEqual(['アキラ', 'ミナ']);
    expect(tab.plCanView).toBe(true);
    expect(find('chat-tab-readers-note')?.textContent).toContain('今の役割の決まりのまま');
  });

  it('opens the tab to those picked alone, and stays on picking as the last is taken off', async () => {
    byChoice();
    await tick('アキラ');
    expect(tab.readers).toBe('user-アキラ');
    expect(tab.plCanView).toBe(false);
    expect(find('chat-tab-readers-note')?.textContent).toContain('選んだ人とGMだけ');

    await tick('アキラ');
    expect(rows()).toHaveLength(2);
    expect(find('chat-tab-readers-note')?.textContent).toContain('GMだけが読めます');
  });

  it('goes back to the roles without opening the tab to them', async () => {
    byChoice();
    await tick('アキラ');

    find<HTMLInputElement>('chat-tab-readers-by-role')!.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(rows()).toEqual([]);
    expect(tab.readers).toBe('');
    expect(tab.plCanView).toBe(false);
  });

  it('hands the place of a reader who left to one here', async () => {
    byChoice();
    await tick('アキラ');
    const akira = here.find((cursor) => cursor.name === 'アキラ')!;
    here = here.filter((cursor) => cursor !== akira);
    akira.destroy();
    fixture.componentRef.setInput('tab', tab);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(find('chat-tab-absent-reader')?.textContent).toContain('退室した人：アキラ');
    const select = find<HTMLSelectElement>('chat-tab-hand-over')!;
    select.selectedIndex = 1;
    select.dispatchEvent(new Event('change'));
    TestBed.inject(ObjectChangeService).notifyChanged(tab.identifier);
    await fixture.whenStable();

    expect(tab.readers).toBe('user-ミナ');
    expect(find('chat-tab-absent-reader')).toBeNull();
  });

  it('is said over the log of the tab, the game master among them, and over no other tab', async () => {
    const band = TestBed.createComponent(ChatTabReadersBandComponent);
    band.componentRef.setInput('tab', tab);
    band.detectChanges();
    const line = () => (band.nativeElement as HTMLElement).querySelector('[data-testid="chat-tab-readers-band"]');
    expect(line()).toBeNull();

    byChoice();
    await tick('アキラ');
    await tick('ミナ');
    band.detectChanges();

    expect(line()?.textContent).toContain('このタブを読める人：アキラ、ミナ、GM');
  });
});
