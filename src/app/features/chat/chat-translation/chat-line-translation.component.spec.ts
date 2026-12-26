import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { BROWSER_TRANSLATOR } from '@axe/application/chat/browser-translator.token';
import { ChatLineTranslationComponent } from '@axe/features/chat/chat-translation/chat-line-translation.component';
import { PaperTranslator } from '@axe/testing/paper-translator';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** A log of one line, scrolled as a chat window's is. */
@Component({
  template: `
    <div class="log" style="overflow-y: auto">
      <chat-line-translation speaker="ann" [text]="text()" />
    </div>
  `,
  imports: [ChatLineTranslationComponent],
})
class LogOfOneLine {
  readonly text = signal('I open the gate');
}

describe('ChatLineTranslationComponent', () => {
  let browser: PaperTranslator;
  let fixture: ComponentFixture<LogOfOneLine>;
  let look: (isInSight: boolean) => void;

  const root = () => fixture.nativeElement as HTMLElement;
  const by = (testId: string) => root().querySelector<HTMLElement>(`[data-testid="${testId}"]`);

  async function settle(): Promise<void> {
    for (let turn = 0; turn < 4; turn++) {
      await new Promise((resolve) => setTimeout(resolve, 2));
      fixture.detectChanges();
    }
  }

  beforeEach(() => {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(seen: (entries: { isIntersecting: boolean }[]) => void) {
          look = (isIntersecting) => seen([{ isIntersecting }]);
        }
        observe(): void {}
        disconnect(): void {}
      }
    );
    browser = new PaperTranslator();
    TestBed.configureTestingModule({
      imports: [LogOfOneLine],
      providers: [...TEST_PROVIDERS, { provide: BROWSER_TRANSLATOR, useValue: browser }],
    });
    fixture = TestBed.createComponent(LogOfOneLine);
    fixture.detectChanges();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('translates a line once it comes into sight, and no sooner', async () => {
    await settle();
    expect(browser.turned).toEqual([]);

    look(true);
    await settle();
    expect(by('chat-line-translation')!.textContent).toContain('I open the gate (ja)');
    expect(by('chat-line-translation')!.title).toBe('英語からの訳');
  });

  it('follows the line as it is written again, and shows nothing under one the reader can read', async () => {
    look(true);
    await settle();
    fixture.componentInstance.text.set('I shut the gate');
    await settle();
    expect(by('chat-line-translation')!.textContent).toContain('I shut the gate (ja)');

    fixture.componentInstance.text.set('扉を閉めます');
    await settle();
    expect(by('chat-line-translation')).toBeNull();
  });

  it('asks for a press before the browser fetches a language, and tells how far that has come', async () => {
    browser.standings.set('en>ja', 'to-fetch');
    look(true);
    await settle();
    expect(by('chat-line-translation-fetch')!.textContent).toContain('英語の訳を出す');

    by('chat-line-translation-fetch')!.click();
    browser.made[0].fetched(0.5);
    fixture.detectChanges();
    expect(by('chat-line-translation-fetching')!.textContent).toContain('50%');
    browser.made[0].arrive();
    await settle();
    expect(by('chat-line-translation')).not.toBeNull();
  });

  describe('as it grows', () => {
    /** Gives the log and the line sizes, as nothing is laid out here, and shows the translation. */
    async function growIn(log: { scrollTop: number; lineTop: number }): Promise<number> {
      const element = root().querySelector<HTMLElement>('.log')!;
      const line = root().querySelector<HTMLElement>('chat-line-translation')!;
      element.scrollTop = log.scrollTop;
      Object.defineProperties(element, { scrollHeight: { value: 1020 }, clientHeight: { value: 200 } });
      Object.defineProperty(line, 'offsetHeight', { get: () => (by('chat-line-translation') ? 20 : 0) });
      element.getBoundingClientRect = () => ({ top: 100 }) as DOMRect;
      line.getBoundingClientRect = () => ({ top: log.lineTop }) as DOMRect;
      look(true);
      await settle();
      return element.scrollTop;
    }

    it('keeps a log at its foot there', async () => {
      expect(await growIn({ scrollTop: 800, lineTop: 280 })).toBe(1020);
    });

    it('leaves a log read further up where it is for a line in sight', async () => {
      expect(await growIn({ scrollTop: 300, lineTop: 180 })).toBe(300);
    });

    it('moves it by as much for a line that begins above what is in sight', async () => {
      expect(await growIn({ scrollTop: 300, lineTop: 90 })).toBe(320);
    });
  });
});
