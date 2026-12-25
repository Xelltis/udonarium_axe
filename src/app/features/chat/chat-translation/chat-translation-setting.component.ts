import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { ChatTranslationService } from '@axe/application/chat/chat-translation.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * Whether lines in other languages are shown in the reader's own, among the settings of the chat: its box, what
 * that means, that this browser cannot, and the languages met that it could not turn.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-translation-setting',
  templateUrl: './chat-translation-setting.component.html',
  imports: [TranslocoModule],
  host: { class: 'block' },
})
export class ChatTranslationSettingComponent {
  private readonly preferences = inject(ChatPreferencesService);
  private readonly translations = inject(ChatTranslationService);
  private readonly language = inject(LanguageService);

  protected readonly asked = this.preferences.translate;
  /** Whether this browser translates at all. */
  protected readonly mayTranslate = this.translations.isOffered;
  /** The languages met that this browser cannot turn, by name; empty where there are none. */
  protected readonly untranslatable = computed(() => {
    const names = new Intl.DisplayNames([this.language.currentLang()], { type: 'language' });
    return this.translations
      .untranslatable()
      .map((tongue) => names.of(tongue) ?? tongue)
      .join('・');
  });

  /** Has lines in another language shown in this reader's own under them, or not. */
  protected ask(translated: boolean): void {
    this.preferences.setTranslate(translated);
  }
}
