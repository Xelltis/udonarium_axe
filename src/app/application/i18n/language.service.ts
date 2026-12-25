import { DOCUMENT } from '@angular/common';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { detectInitialLang, isSupportedLang, LANG_MARKS, SupportedLang } from '@axe/application/i18n/transloco.config';
import { writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { AttachedDocuments } from '@axe/domain/ui/attached-documents';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly transloco = inject(TranslocoService);
  private readonly _currentLang = signal<SupportedLang>('ja');
  readonly currentLang = this._currentLang.asReadonly();
  /** What the language the screen is in is written as where there is no room for its name. */
  readonly mark = computed(() => LANG_MARKS[this._currentLang()]);

  constructor() {
    this.transloco.langChanges$.pipe(takeUntilDestroyed()).subscribe((lang) => {
      if (!isSupportedLang(lang)) return;
      this._currentLang.set(lang);
      this.write(AttachedDocuments.all());
    });
    AttachedDocuments.begin(inject(DOCUMENT));
    inject(DestroyRef).onDestroy(AttachedDocuments.onChange((documents) => this.write(documents)));
  }

  /**
   * Says on every page the app draws into what language it is in, the windows panels were taken out into
   * among them: a browser chooses the faces of Chinese characters by it, and so do the styles.
   */
  private write(documents: readonly Document[]): void {
    for (const { documentElement } of documents) documentElement.lang = this._currentLang();
  }

  /** Picks the starting language and waits for its translations, so the first screen is not drawn in keys. */
  async initialize(): Promise<void> {
    const initial = detectInitialLang();
    this.transloco.setActiveLang(initial);
    await firstValueFrom(this.transloco.load(initial));
    this._currentLang.set(initial);
  }

  /** Switches the interface language once its translations have loaded, and remembers it in this browser. */
  async setLang(lang: SupportedLang): Promise<void> {
    await firstValueFrom(this.transloco.load(lang));
    this.transloco.setActiveLang(lang);
    writeLocal(STORAGE_KEYS.language, lang);
  }
}
