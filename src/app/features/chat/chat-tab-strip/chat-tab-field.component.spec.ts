import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import type { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ChatTabFieldComponent } from '@axe/features/chat/chat-tab-strip/chat-tab-field.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatTabFieldComponent', () => {
  let fixture: ComponentFixture<ChatTabFieldComponent>;
  let tabs: ChatTab[];
  let picked: string[];

  const root = () => fixture.nativeElement as HTMLElement;
  const field = () => root().querySelector<HTMLSelectElement>('[data-testid="chat-input-tab"]')!;

  beforeEach(async () => {
    PeerCursor.createMyCursor();
    TestBed.configureTestingModule({ imports: [ChatTabFieldComponent], providers: [...TEST_PROVIDERS] });
    tabs = ['一枚目', '二枚目', '三枚目'].map((name) => ChatTabList.instance.addChatTab(name));
    fixture = TestBed.createComponent(ChatTabFieldComponent);
    fixture.componentRef.setInput('tabs', tabs);
    fixture.componentRef.setInput('selected', tabs[1].identifier);
    picked = [];
    fixture.componentInstance.picked.subscribe((identifier) => picked.push(identifier));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    for (const tab of tabs) tab.destroy();
    ChatTabList.forget();
  });

  it('shows the tab chosen among the others by their names, and tells of another picked', () => {
    expect([...field().options].map((option) => option.textContent!.trim())).toEqual(['一枚目', '二枚目', '三枚目']);
    expect(field().selectedIndex).toBe(1);

    field().selectedIndex = 2;
    field().dispatchEvent(new Event('change'));

    expect(picked).toEqual([tabs[2].identifier]);
  });

  it('goes to the tab beside as the wheel turns over it, and stays at either end', () => {
    const turn = (deltaY: number) => root().dispatchEvent(new WheelEvent('wheel', { deltaY, cancelable: true }));

    turn(100);
    turn(-100);
    fixture.componentRef.setInput('selected', tabs[2].identifier);
    turn(100);

    expect(picked).toEqual([tabs[2].identifier, tabs[0].identifier]);
  });

  it('opens the menu of the tab chosen on a right-click', () => {
    const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);

    field().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    expect(open.mock.calls[0][2]).toBe('二枚目');
  });
});
