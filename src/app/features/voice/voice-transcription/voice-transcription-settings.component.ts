import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ChatTabEditService } from '@axe/application/chat/chat-tab-edit.service';
import { ChatTabNameService } from '@axe/application/chat/chat-tab-name.service';
import { VisibleChatTabsService } from '@axe/application/chat/visible-chat-tabs.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { VoiceTranscriptionService } from '@axe/application/voice/voice-transcription.service';
import { DEFAULT_TRANSCRIPTION_LANGUAGE } from '@axe/core/network/server/server-protocol';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';

/** The value of the tab choice that makes a new tab for the transcription, under the name the reader's language gives it. */
export const NEW_TRANSCRIPTION_TAB = '#new';

/** The languages the game master may have the speech heard in, as ISO 639-1 codes. */
export const TRANSCRIPTION_LANGUAGES = ['ja', 'en', 'ko', 'zh', 'es', 'fr', 'de'] as const;

/**
 * The game master's settings for the room's transcription, where the room server carries one: turning
 * it on or off, the tab its lines go in, and the language the speech is heard in. The tab chosen at
 * first is the one it went in before, or else one under the name the reader's language gives a voice
 * call's tab, which is made as transcription is turned on where there is none. Changed while it is on,
 * the tab and the language are asked for at once.
 */
@Component({
  selector: 'voice-transcription-settings',
  templateUrl: './voice-transcription-settings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
  host: { class: 'contents' },
})
export class VoiceTranscriptionSettingsComponent {
  private readonly transcription = inject(VoiceTranscriptionService);
  private readonly visibleTabs = inject(VisibleChatTabsService);
  private readonly tabEdit = inject(ChatTabEditService);
  private readonly permission = inject(RolePermissionService);
  private readonly transloco = inject(TranslocoService);
  private readonly lang = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });
  protected readonly tabNames = inject(ChatTabNameService);

  protected readonly NEW_TAB = NEW_TRANSCRIPTION_TAB;
  protected readonly state = this.transcription.state;
  /** Whether the settings are drawn: for the game master, where the room server carries a transcription. */
  protected readonly shown = computed(() => this.state() !== null && this.permission.isGameMaster());
  protected readonly tabs = computed(() => this.visibleTabs.tabs().filter((tab) => !tab.isSystemTab));
  /** The name a tab made for the transcription takes, in the reader's language. */
  protected readonly newTabName = computed(() => {
    this.lang();
    return this.transloco.translate('voice.transcription.defaultTab');
  });
  /** Whether a tab under the voice call's name may be made, there being none of that name yet. */
  protected readonly offersNewTab = computed(() => !this.tabs().some((tab) => tab.name === this.newTabName()));
  private readonly chosenTab = signal('');
  private readonly chosenLanguage = signal('');
  /** The tab the lines go in, or are to go in: chosen here, the room's, or one under the voice call's name. */
  protected readonly tab = computed(() => {
    const tabs = this.tabs();
    const listed = (identifier: string) => tabs.some((tab) => tab.identifier === identifier);
    const chosen = this.chosenTab();
    if (chosen === NEW_TRANSCRIPTION_TAB || listed(chosen)) return chosen;
    const current = this.state()?.tab ?? '';
    if (listed(current)) return current;
    return tabs.find((tab) => tab.name === this.newTabName())?.identifier ?? NEW_TRANSCRIPTION_TAB;
  });
  protected readonly language = computed(
    () => this.chosenLanguage() || this.state()?.language || DEFAULT_TRANSCRIPTION_LANGUAGE
  );
  /** The languages offered, each named in the reader's language, the room's own kept where it is not among them. */
  protected readonly languages = computed(() => {
    const names = new Intl.DisplayNames([this.lang()], { type: 'language' });
    const codes: string[] = [...TRANSCRIPTION_LANGUAGES];
    if (!codes.includes(this.language())) codes.push(this.language());
    return codes.map((code) => ({ code, name: names.of(code) ?? code }));
  });
  /** Whether a tab just made is on its way to the room server, transcription being asked for after it. */
  protected readonly making = signal(false);

  protected toggle(): void {
    void this.ask(this.state()?.on !== true);
  }

  protected chooseTab(event: Event): void {
    this.chosenTab.set((event.target as HTMLSelectElement).value);
    if (this.state()?.on) void this.ask(true);
  }

  protected chooseLanguage(event: Event): void {
    this.chosenLanguage.set((event.target as HTMLSelectElement).value);
    if (this.state()?.on) void this.ask(true);
  }

  private async ask(on: boolean): Promise<void> {
    if (!on) {
      this.transcription.request(false);
      return;
    }
    const tab = this.tab();
    if (tab !== NEW_TRANSCRIPTION_TAB) {
      this.transcription.request(true, tab, this.language());
      return;
    }
    const made = this.tabEdit.create(this.newTabName());
    if (!made) return;
    this.chosenTab.set(made.identifier);
    this.making.set(true);
    try {
      await this.transcription.requestAfterSends(true, made.identifier, this.language());
    } finally {
      this.making.set(false);
    }
  }
}
