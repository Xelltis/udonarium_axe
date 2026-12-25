import { TestBed } from '@angular/core/testing';
import { BROWSER_TRANSLATOR } from '@axe/application/chat/browser-translator.token';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { ChatTranslationService } from '@axe/application/chat/chat-translation.service';
import { ChatTranslationSettingComponent } from '@axe/features/chat/chat-translation/chat-translation-setting.component';
import { PaperTranslator } from '@axe/testing/paper-translator';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatTranslationSettingComponent', () => {
  let browser: PaperTranslator;

  function open() {
    const fixture = TestBed.createComponent(ChatTranslationSettingComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    return { fixture, root, box: root.querySelector<HTMLInputElement>('[data-testid="chat-translate"]')! };
  }

  beforeEach(() => {
    localStorage.removeItem('chat-preferences');
    browser = new PaperTranslator();
    TestBed.configureTestingModule({
      imports: [ChatTranslationSettingComponent],
      providers: [...TEST_PROVIDERS, { provide: BROWSER_TRANSLATOR, useValue: browser }],
    });
  });

  afterEach(() => localStorage.removeItem('chat-preferences'));

  it('cannot be asked for in a browser that does not translate, which it says', () => {
    browser.isOffered = false;
    TestBed.inject(ChatPreferencesService).setTranslate(true);
    const { root, box } = open();

    expect([box.disabled, box.checked]).toEqual([true, false]);
    expect(root.textContent).toContain('このブラウザには翻訳の機能がありません');
  });

  it('is asked for by its box, and taken back by it', () => {
    const { box } = open();

    box.click();
    expect(TestBed.inject(ChatPreferencesService).translate()).toBe(true);
    box.click();
    expect(TestBed.inject(ChatPreferencesService).translate()).toBe(false);
  });

  it('names the languages that could not be translated', async () => {
    browser.standings.set('ko>ja', 'none');
    const { fixture, root } = open();

    await TestBed.inject(ChatTranslationService).translate({ text: '문을 엽니다', speaker: 'ann' });
    fixture.detectChanges();

    expect(root.textContent).toContain('韓国語');
  });
});
