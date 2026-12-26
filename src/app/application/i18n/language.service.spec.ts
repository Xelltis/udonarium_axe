import { DOCUMENT } from '@angular/common';
import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LanguageService } from '@axe/application/i18n/language.service';
import { detectInitialLang, LANG_MARKS, SUPPORTED_LANGS } from '@axe/application/i18n/transloco.config';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { AttachedDocuments } from '@axe/domain/ui/attached-documents';
import { TranslocoService } from '@jsverse/transloco';
import { beforeEach, describe, expect, it } from 'vitest';

describe('LanguageService', () => {
  let service: LanguageService;
  let html: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    localStorage.removeItem(STORAGE_KEYS.language);
    html = TestBed.inject(DOCUMENT).documentElement;
    html.removeAttribute('lang');
    service = TestBed.inject(LanguageService);
  });

  it('marks the document with the language it starts in', async () => {
    localStorage.setItem(STORAGE_KEYS.language, 'en');

    await service.initialize();

    expect(html.lang).toBe('en');
    expect(service.currentLang()).toBe('en');
  });

  it('follows the language the user switches to', async () => {
    localStorage.setItem(STORAGE_KEYS.language, 'ja');
    await service.initialize();

    await service.setLang('en');
    expect(html.lang).toBe('en');

    await service.setLang('ja');
    expect(html.lang).toBe('ja');
  });

  it('goes to every language offered, and starts in the one chosen last', async () => {
    for (const lang of SUPPORTED_LANGS) {
      await service.setLang(lang);

      expect(service.currentLang()).toBe(lang);
      expect(service.mark()).toBe(LANG_MARKS[lang]);
      expect(detectInitialLang()).toBe(lang);
    }
  });

  it('marks a window a panel was taken out into, as it opens and as the language changes', async () => {
    await service.setLang('zh-Hant');
    const page = document.implementation.createHTMLDocument('a window of its own');

    AttachedDocuments.attach(page);
    expect(page.documentElement.lang).toBe('zh-Hant');

    await service.setLang('ja');
    expect(page.documentElement.lang).toBe('ja');
    AttachedDocuments.detach(page);
  });

  it('serves Korean to a Korean browser', async () => {
    await service.setLang('ko');

    expect(service.currentLang()).toBe('ko');
    expect(html.lang).toBe('ko');
  });

  it('stops marking the document once it is destroyed', async () => {
    localStorage.setItem(STORAGE_KEYS.language, 'ja');
    await service.initialize();
    const transloco = TestBed.inject(TranslocoService);
    const own = createEnvironmentInjector([LanguageService], TestBed.inject(EnvironmentInjector));
    const destroyed = own.get(LanguageService);
    await destroyed.setLang('en');
    expect(destroyed.currentLang()).toBe('en');

    own.destroy();
    transloco.setActiveLang('ko');

    expect(destroyed.currentLang()).toBe('en');
    expect(service.currentLang()).toBe('ko');
    expect(html.lang).toBe('ko');
  });
});
