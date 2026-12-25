import { ComponentFixture, TestBed } from '@angular/core/testing';
import { type ChatPickRow } from '@axe/features/chat/chat-input/chat-pick-list';
import { ChatPickListComponent } from '@axe/features/chat/chat-input/chat-pick-list.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatPickListComponent', () => {
  let fixture: ComponentFixture<ChatPickListComponent>;
  const rows: ChatPickRow[] = [
    { id: '', name: '全員', icon: 'groups' },
    { id: 'bob', name: 'ボブ', icon: 'lock' },
    { id: 'carol', name: 'キャロル', note: '（あなた）', icon: 'lock' },
  ];
  const root = () => fixture.nativeElement as HTMLElement;
  const list = () => root().querySelector('[role="listbox"]') as HTMLElement;
  const key = (target: HTMLElement, name: string) => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name }));
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ChatPickListComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(ChatPickListComponent);
    fixture.componentRef.setInput('rows', rows);
    fixture.componentRef.setInput('chosen', 'bob');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
  });

  it('starts on the row chosen, and moves through the rows with the arrows, Home and End', () => {
    const active = () => root().querySelector('[data-active]')?.textContent?.trim();
    expect(active()).toContain('ボブ');
    expect(root().querySelector('[aria-selected="true"]')?.id).toBe(list().getAttribute('aria-activedescendant'));

    key(list(), 'ArrowDown');
    expect(active()).toContain('キャロル');
    key(list(), 'ArrowDown');
    expect(active()).toContain('キャロル');
    key(list(), 'Home');
    expect(active()).toContain('全員');
    key(list(), 'End');
    expect(active()).toContain('キャロル');
  });

  it('picks the row the keys stand on with Enter, and a row pressed', () => {
    const picked: string[] = [];
    fixture.componentInstance.picked.subscribe((id) => picked.push(id));

    key(list(), 'ArrowUp');
    key(list(), 'Enter');
    root().querySelectorAll<HTMLElement>('[role="option"]')[2].click();

    expect(picked).toEqual(['', 'carol']);
  });

  it('ticks a row by its box or with Space, picking nothing, and says which are ticked', () => {
    fixture.componentRef.setInput('rows', [
      { id: '', name: '全員' },
      { id: 'bob', name: 'ボブ', ticked: true },
      { id: 'carol', name: 'キャロル', ticked: false },
    ]);
    fixture.detectChanges();
    const picked: string[] = [];
    const ticked: string[] = [];
    fixture.componentInstance.picked.subscribe((id) => picked.push(id));
    fixture.componentInstance.ticked.subscribe((id) => ticked.push(id));
    const boxes = () => root().querySelectorAll<HTMLElement>('[data-testid="chat-pick-list-tick"]');

    expect(boxes()).toHaveLength(2);
    expect(list().getAttribute('aria-multiselectable')).toBe('true');
    expect(
      Array.from(root().querySelectorAll('[role="option"]')).map((row) => row.getAttribute('aria-selected'))
    ).toEqual(['false', 'true', 'false']);

    boxes()[1].click();
    key(list(), 'Home');
    key(list(), ' ');
    key(list(), 'ArrowDown');
    key(list(), ' ');

    expect(ticked).toEqual(['carol', 'bob']);
    expect(picked).toEqual([]);
  });

  it('draws nothing while it stands shut', () => {
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();

    expect(root().querySelector('[role="listbox"]')).toBeNull();
  });
});
