import { TestBed } from '@angular/core/testing';
import { installVoiceWords, VOICE_WORDS } from '@axe/features/voice/voice-words';
import { APP_LANGUAGES } from '@axe/testing/app-words';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { type Translation, type TranslocoEvents, TranslocoService } from '@jsverse/transloco';
import { Subject } from 'rxjs';

/** Every key of a dictionary with the parameters its words take, as `key{a,b}`. */
function shapeOf(dictionary: Translation, prefix = ''): string[] {
  return Object.entries(dictionary).flatMap(([name, value]) => {
    const key = prefix ? `${prefix}.${name}` : name;
    if (value !== null && typeof value === 'object') return shapeOf(value as Translation, key);
    const params = [...String(value).matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1]).sort();
    return [`${key}{${params.join(',')}}`];
  });
}

describe("the voice call's words", () => {
  it('has the same keys, taking the same parameters, in every language', () => {
    const ja = shapeOf(VOICE_WORDS['ja']).sort();

    expect(shapeOf(VOICE_WORDS['en']).sort()).toEqual(ja);
    expect(shapeOf(VOICE_WORDS['ko']).sort()).toEqual(ja);
  });

  it('leaves no words empty', () => {
    for (const lang of APP_LANGUAGES) {
      const empty = shapeOf(VOICE_WORDS[lang]).filter((key) => {
        const path = key.replace(/\{.*\}$/, '').split('.');
        const value = path.reduce<unknown>((at, name) => (at as Translation)[name], VOICE_WORDS[lang]);
        return String(value).trim() === '';
      });
      expect(empty).toEqual([]);
    }
  });

  it("puts the words under voice. into the app's dictionary of each language loaded", () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    const transloco = TestBed.inject(TranslocoService);
    transloco.setActiveLang('ja');

    const stop = installVoiceWords(transloco);

    expect(transloco.translate('voice.title')).toBe('通話');
    expect(transloco.translate('voice.badge.inCall', { count: 3 })).toBe('通話中 3人');
    expect(transloco.translate('voice.title', {}, 'en')).toBe('Voice');
    stop();
  });

  it('puts them into a language as it is loaded later, and leaves one not loaded alone', () => {
    const events = new Subject<TranslocoEvents>();
    const loaded = new Map<string, Translation>([['ja', {}]]);
    const setTranslation = vi.fn();
    const transloco = {
      getTranslation: () => loaded,
      setTranslation,
      events$: events,
    } as unknown as TranslocoService;

    const stop = installVoiceWords(transloco);
    expect(setTranslation.mock.calls.map((call) => call[1])).toEqual(['ja']);

    events.next({ type: 'translationLoadSuccess', wasFailure: false, payload: { scope: null, langName: 'en' } });
    events.next({ type: 'translationLoadSuccess', wasFailure: false, payload: { scope: 'other', langName: 'ko' } });
    events.next({ type: 'translationLoadSuccess', wasFailure: false, payload: { scope: null, langName: 'fr' } });
    expect(setTranslation.mock.calls.map((call) => call[1])).toEqual(['ja', 'en']);
    expect(setTranslation.mock.calls[1]).toEqual([
      { voice: VOICE_WORDS['en'] },
      'en',
      { merge: true, emitChange: true },
    ]);

    stop();
    events.next({ type: 'translationLoadSuccess', wasFailure: false, payload: { scope: null, langName: 'ko' } });
    expect(setTranslation).toHaveBeenCalledTimes(2);
  });
});
