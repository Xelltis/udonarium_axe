import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BROWSER_TRANSLATOR } from '@axe/application/chat/browser-translator.token';
import { ChatTranslationService } from '@axe/application/chat/chat-translation.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import type { SupportedLang } from '@axe/application/i18n/transloco.config';
import { PaperTranslator } from '@axe/testing/paper-translator';

describe('ChatTranslationService', () => {
  let browser: PaperTranslator;
  let service: ChatTranslationService;
  const reader = signal<SupportedLang>('ja');

  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
  const follow = (text: string, speaker = 'ann') => service.follow({ text, speaker });

  beforeEach(() => {
    reader.set('ja');
    browser = new PaperTranslator();
    TestBed.configureTestingModule({
      providers: [
        { provide: BROWSER_TRANSLATOR, useValue: browser },
        { provide: LanguageService, useValue: { currentLang: reader } },
      ],
    });
    service = TestBed.inject(ChatTranslationService);
  });

  it('turns a line into the language of the reader, and says which it was in', async () => {
    const line = follow('I open the gate');
    await settle();

    expect(line.translation()).toEqual({ kind: 'done', from: 'en', text: 'I open the gate (ja)' });
  });

  it('leaves a line the reader can read, and one it cannot tell the language of', async () => {
    browser.guesses.push(['gg', 'en', 0.4]);
    const lines = ['扉を開けます', '2d6+3', 'gg'].map((text) => follow(text));
    await settle();

    expect(lines.map(({ translation }) => translation().kind)).toEqual(['none', 'none', 'none']);
    expect(browser.turned).toEqual([]);
  });

  it('keeps the roll a line opens with as it is', async () => {
    const line = follow('1D100<=50 Spot Hidden');
    await settle();

    expect(browser.turned).toEqual(['Spot Hidden']);
    expect(line.translation()).toMatchObject({ text: '1D100<=50 Spot Hidden (ja)' });
  });

  it('tells a line two languages write alike by what its speaker said besides, even later', async () => {
    browser.guesses.push(['你', 'zh-Hant', 1]);
    const early = follow('小心前面有陷阱', 'wei');
    const other = follow('攻撃成功', 'aki');
    await settle();
    expect(early.translation().kind).toBe('none');

    follow('你打開門了嗎', 'wei');
    await settle();

    expect(early.translation()).toMatchObject({ kind: 'done', from: 'zh-Hant' });
    expect(other.translation().kind).toBe('none');
  });

  it('turns lines one at a time, the newest first, and leaves out one no longer in sight', async () => {
    let letGo = () => undefined as void;
    browser.held = new Promise((resolve) => (letGo = resolve));
    follow('first line');
    await settle();
    const gone = follow('second line');
    follow('third line');
    follow('fourth line');
    gone.stop();
    letGo();
    await settle();

    expect(browser.turned).toEqual(['first line', 'fourth line', 'third line']);
  });

  it('answers a line asked for again at once', async () => {
    follow('I open the gate').stop();
    const first = follow('I open the gate');
    await settle();
    first.stop();

    expect(follow('I open the gate').translation().kind).toBe('done');
    expect(browser.turned).toHaveLength(1);
  });

  it('has the reader press before a language is fetched, tells how far it has come, and then turns what waited', async () => {
    browser.standings.set('ko>ja', 'to-fetch');
    const [one, two] = ['문을 엽니다', '조심하세요'].map((text) => follow(text));
    await settle();
    const asked = one.translation();
    expect(asked).toMatchObject({ kind: 'press', from: 'ko' });
    expect(browser.made).toEqual([]);

    if (asked.kind === 'press') asked.fetch();
    browser.made[0].fetched(0.42);
    expect(two.translation()).toEqual({ kind: 'fetching', from: 'ko', percent: 42 });
    browser.made[0].arrive();
    await settle();

    expect([one, two].map(({ translation }) => translation().kind)).toEqual(['done', 'done']);
  });

  it('fetches a language at once where the reader has only just pressed something', async () => {
    browser.standings.set('en>ja', 'to-fetch');
    browser.isJustPressed = true;
    const line = follow('I open the gate');
    await settle();

    expect(line.translation().kind).toBe('fetching');
  });

  it('tries once more where the first words fail, and gives a line up where they fail again', async () => {
    browser.failures = 1;
    const line = follow('I open the gate');
    await settle();
    expect(line.translation().kind).toBe('done');

    browser.failures = 2;
    const lost = follow('I close the gate');
    await settle();
    expect(lost.translation().kind).toBe('none');
  });

  it('names a language this browser cannot turn', async () => {
    browser.standings.set('xx>ja', 'none');
    browser.guesses.push(['Blorp', 'xx', 1]);
    follow('Blorp blorp');
    follow('Blorp again');
    await settle();

    expect(service.untranslatable()).toEqual(['xx']);
  });

  it('turns a line anew for another language of the screen', async () => {
    follow('I open the gate');
    await settle();
    reader.set('ko');
    const line = follow('I open the gate');
    await settle();

    expect(line.translation()).toMatchObject({ text: 'I open the gate (ko)' });
  });
});
