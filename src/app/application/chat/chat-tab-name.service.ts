import { inject, Injectable } from '@angular/core';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';

/** A chat tab as far as its name goes: what the room calls it, and whether it is the system tab. */
export interface NamedChatTab {
  readonly name: string;
  readonly isSystemTab?: boolean;
}

/**
 * The names chat tabs are shown under.
 *
 * The system tab is the tool's rather than the room's. Every seat keeps it under one fixed name,
 * which nobody may change and by which room data saved while it still travelled is told apart, so
 * that name is never shown: wherever a tab's name reaches a reader, on the screen or in a log they
 * save, the system tab is named in the reader's language. Every other tab goes by the name the room
 * gave it.
 */
@Injectable({ providedIn: 'root' })
export class ChatTabNameService {
  private readonly t = inject(TRANSLATE_FN);
  private readonly language = inject(LanguageService);

  /** The name a tab is shown under. Read in a template, a computed or an effect, it follows a change of language. */
  nameOf(tab: NamedChatTab): string {
    this.language.currentLang();
    return tab.isSystemTab ? this.t('feature.chat.tab.systemName') : tab.name;
  }
}
