import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { newSwitchAction, SwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import {
  MAX_SWITCH_WORDS,
  newSwitchWord,
  noSwitchHeard,
  SwitchHeard,
  SwitchWord,
} from '@axe/domain/tabletop/board-switch/switch-heard';
import { SwitchHeardFieldsComponent } from '@axe/features/tabletop/board-switch/switch-heard-fields.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchHeardFieldsComponent', () => {
  let fixture: ComponentFixture<SwitchHeardFieldsComponent>;
  let written: SwitchHeard;
  let secret: ChatTab;

  function word(text: string, change: Partial<SwitchWord> = {}): SwitchWord {
    return { ...newSwitchWord(text), ...change };
  }

  function say(text: string): SwitchAction {
    return { ...newSwitchAction('say'), text };
  }

  function show(change: Partial<SwitchHeard>): void {
    written = { ...noSwitchHeard(), ...change };
    fixture.componentRef.setInput('heard', written);
    fixture.detectChanges();
  }

  function all<T extends HTMLElement>(testId: string): T[] {
    return [...fixture.nativeElement.querySelectorAll(`[data-testid="${testId}"]`)] as T[];
  }

  function pick(select: HTMLSelectElement, value: string): void {
    select.value = value;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  function type(field: HTMLInputElement | HTMLTextAreaElement, text: string): void {
    field.value = text;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  /** Pastes a text into a field, answering whether the field is left to take it as any other. */
  function paste(field: HTMLElement, text: string): boolean {
    const event = new Event('paste', { cancelable: true, bubbles: true });
    Object.assign(event, { clipboardData: { getData: () => text } });
    const taken = field.dispatchEvent(event);
    fixture.detectChanges();
    return taken;
  }

  const texts = () => written.words.map((each) => each.text);

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchHeardFieldsComponent], providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor().role = PeerRole.GameMaster;
    ChatTabList.instance.addChatTab('メイン');
    secret = ChatTabList.instance.addChatTab('GM卓');
    secret.plCanView = false;
    fixture = TestBed.createComponent(SwitchHeardFieldsComponent);
    fixture.componentRef.setInput('spare', 60);
    fixture.componentInstance.heardChange.subscribe((heard) => show(heard));
    show({});
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
  });

  it('writes whose lines it listens to and in which tab, of those the players may read', () => {
    const [tabs] = all<HTMLSelectElement>('switch-heard-tab');
    expect([...tabs.options].map((option) => option.textContent?.trim())).toEqual([expect.any(String), 'メイン']);

    pick(tabs, tabs.options[1].value);
    pick(all<HTMLSelectElement>('switch-heard-from')[0], 'dice');

    expect(written).toMatchObject({ from: 'dice', tab: ChatTabList.instance.chatTabs[0].identifier });
  });

  it('keeps the tab it was set to on show once the players may not read it', () => {
    show({ tab: secret.identifier });

    const [tabs] = all<HTMLSelectElement>('switch-heard-tab');
    expect(tabs.selectedOptions[0].value).toBe(secret.identifier);
    expect(tabs.selectedOptions[0].textContent).toContain('GM卓');
  });

  it('writes a word as it is typed, spaces at its start and all, and how it is compared', () => {
    show({ words: [word('')] });
    expect(all('switch-heard-blank')).toHaveLength(1);

    type(all<HTMLInputElement>('switch-heard-text')[0], ' → 防弾盾');
    pick(all<HTMLSelectElement>('switch-heard-match')[0], 'end');

    expect(written.words).toEqual([word(' → 防弾盾', { match: 'end' })]);
    expect(all('switch-heard-blank')).toHaveLength(0);
  });

  it('adds a word at a time until there are as many as there may be', () => {
    show({ words: Array.from({ length: MAX_SWITCH_WORDS - 1 }, (_, at) => word(`${at}`)) });
    const [add] = all<HTMLButtonElement>('switch-heard-add');

    add.click();
    fixture.detectChanges();

    expect(written.words).toHaveLength(MAX_SWITCH_WORDS);
    expect(add.disabled).toBe(true);
  });

  it('puts in a word for each line pasted, and leaves a text of one line to the field', () => {
    show({ words: [word('')] });
    const [field] = all<HTMLInputElement>('switch-heard-text');

    expect(paste(field, '防弾盾\n')).toBe(true);
    expect(texts()).toEqual(['']);
    expect(paste(field, ' → 防弾盾\r\n → 閃光手榴弾\r\n')).toBe(false);

    expect(texts()).toEqual([' → 防弾盾', ' → 閃光手榴弾']);
  });

  it('moves and removes words, the one left open staying open where it goes', () => {
    show({ words: [word('一'), word('二', { actions: [say('二の札')] }), word('三')] });
    all<HTMLButtonElement>('switch-heard-own')[1].click();
    fixture.detectChanges();
    const open = () => all('switch-heard-own').map((button) => button.getAttribute('aria-expanded'));

    all<HTMLButtonElement>('switch-heard-up')[1].click();
    expect(texts()).toEqual(['二', '一', '三']);
    expect(open()).toEqual(['true', 'false', 'false']);

    all<HTMLButtonElement>('switch-heard-down')[0].click();
    all<HTMLButtonElement>('switch-heard-remove')[0].click();
    expect(texts()).toEqual(['二', '三']);
    expect(open()).toEqual(['true', 'false']);

    all<HTMLButtonElement>('switch-heard-remove')[0].click();
    expect(open()).toEqual(['false']);
  });

  it('writes what is done for a word alone, saying what is done while there is nothing', () => {
    show({ words: [word('一'), word('二')] });
    all<HTMLButtonElement>('switch-heard-own')[1].click();
    fixture.detectChanges();
    expect(all('switch-heard-usual')).toHaveLength(1);

    all<HTMLButtonElement>('switch-action-add')[0].click();
    fixture.detectChanges();
    all<HTMLButtonElement>('switch-action-add-say')[0].click();
    fixture.detectChanges();

    expect(written.words.map((each) => each.actions.length)).toEqual([0, 1]);
    expect(all('switch-heard-usual')).toHaveLength(0);
  });

  it('says of a word written like one above it that it is the same', () => {
    show({ words: [word('盾'), word('剣'), word('盾')] });

    const marked = all('switch-heard-word').map((row) => row.querySelector('[data-testid="switch-heard-repeats"]'));
    expect(marked.map(Boolean)).toEqual([false, false, true]);
  });

  it('marks the words a text tried would be heard as, by the comparing the room’s lines go through', () => {
    const heardChange = vi.fn();
    fixture.componentInstance.heardChange.subscribe(heardChange);
    show({ words: [word('決定表(＊) → 防弾盾'), word(' → 防弾盾', { match: 'end' }), word('剣')] });
    const [box] = all<HTMLTextAreaElement>('switch-heard-try');
    const fits = () => all('switch-heard-word').map((row) => row.getAttribute('data-fits'));

    expect(all('switch-heard-verdict')).toHaveLength(0);
    type(box, 'ランク２アイテム決定表(44) → 防弾盾');
    expect(fits()).toEqual(['true', 'true', 'false']);
    expect(all('switch-heard-fits')).toHaveLength(2);
    type(box, 'ランク２アイテム決定表(44)\n → 上級防弾盾');
    expect(fits()).toEqual(['false', 'false', 'false']);
    expect(all('switch-heard-verdict')).toHaveLength(1);
    expect(heardChange).not.toHaveBeenCalled();
  });
});
