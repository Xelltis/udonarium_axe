import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ChatTabReadersService } from '@axe/application/chat/chat-tab-readers.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { joinList } from '@axe/core/util/join-list';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * A line over the log of a tab whose readers were chosen one by one, saying who they are, the game
 * master among them, so that whoever writes there knows who will read it. Nothing is drawn over any
 * other tab.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-tab-readers-band',
  templateUrl: './chat-tab-readers-band.component.html',
  imports: [TranslocoModule],
  host: { class: 'contents' },
})
export class ChatTabReadersBandComponent {
  private readonly readers = inject(ChatTabReadersService);
  private readonly language = inject(LanguageService);
  private readonly t = inject(TRANSLATE_FN);

  /** The tab being read, if any. */
  readonly tab = input<ChatTab | null | undefined>(null);

  /** Everyone who reads the tab as one phrase, or empty for a tab left to the roles. */
  protected readonly names = computed(() => {
    const lang = this.language.currentLang();
    const tab = this.tab();
    const names = tab ? this.readers.names(tab) : [];
    return names.length > 0 ? joinList([...names, this.t('feature.chat.tabReaders.master')], lang) : '';
  });
}
