import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  Injector,
  signal,
  untracked,
} from '@angular/core';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { ChatTabNameService } from '@axe/application/chat/chat-tab-name.service';
import { VisibleChatTabsService } from '@axe/application/chat/visible-chat-tabs.service';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ChatLogImages, exportChatLog } from '@axe/domain/chat/chat-log-export';
import { ChatLogExporter, ChatLogTab } from '@axe/domain/chat/chat-log-exporter';
import { ChatLogScope } from '@axe/domain/chat/chat-log-rich';
import { CHAT_LOG_STYLES, ChatLogStyle, isPlainChatLogStyle } from '@axe/domain/chat/chat-log-style';
import { CHAT_LOG_STYLE_SWATCHES } from '@axe/domain/chat/chat-log-swatch';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { buildChatLogPreviewSample } from '@axe/features/chat/chat-log-preview/chat-log-preview-sample';
import { ChatLogStylePreferenceService } from '@axe/features/chat/chat-log-style-preference.service';
import { wordsToTranslate } from '@axe/features/chat/chat-message/chat-readable-text';
import { askPanelNarrowBelow } from '@axe/ui/components/ui-panel/panel-body';
import { KeyPressDirective } from '@axe/ui/directives/key-press.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

export const CHAT_LOG_PREVIEW_LIMIT = 60;

interface PreparedPreview {
  readonly tabs: readonly ChatLogTab[];
  readonly images: ChatLogImages;
  /** The lines in the reader's own language, by identifier; empty where the log goes without them. */
  readonly translations: ReadonlyMap<string, string>;
  readonly limited: boolean;
  readonly sample: boolean;
}

/** How wide the styles and the page previewed need to stand side by side, in px; in less, the page stands under the styles. */
const SIDE_BY_SIDE_PX = 560;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-log-preview',
  templateUrl: './chat-log-preview.component.html',
  host: { class: 'block h-full' },
  imports: [KeyPressDirective, TranslocoModule, SafePipe],
})
export class ChatLogPreviewComponent {
  private readonly saveDataService = inject(SaveDataService);
  private readonly visibleTabs = inject(VisibleChatTabsService);
  private readonly preference = inject(ChatLogStylePreferenceService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly tabNames = inject(ChatTabNameService);
  private readonly injector = inject(Injector);
  private readonly permission = inject(RolePermissionService);

  /** Whether the log may be given the translations the reader is shown, as they ask for them in the chat. */
  protected readonly mayTranslate = inject(ChatPreferencesService).translate;
  /** Whether the log is written with the translation of each line under it. */
  readonly withTranslations = signal(false);
  /** How many lines have been turned for the log being saved, out of how many, while they are. */
  readonly turning = signal<{ readonly done: number; readonly all: number } | null>(null);

  readonly styles = CHAT_LOG_STYLES;
  readonly swatches = CHAT_LOG_STYLE_SWATCHES;
  readonly style = this.preference.style;
  /** Whether the log leaves out deleted lines. */
  readonly omitDeleted = this.preference.omitDeleted;
  readonly tab = signal<ChatTab | null>(null);
  readonly scope = signal<ChatLogScope>('tab');
  readonly isSaving = signal(false);
  private readonly prepared = signal<PreparedPreview | null>(null);
  private loadCount = 0;

  readonly isSystemTab = computed(() => !!this.tab()?.isSystemTab);
  readonly effectiveStyle = computed<ChatLogStyle>(() =>
    this.style() === 'coc' && this.isSystemTab() ? 'standard' : this.style()
  );
  readonly effectiveScope = computed<ChatLogScope>(() => (this.isSystemTab() ? 'tab' : this.scope()));
  /** Whether the log is previewed as the plain text it is saved as, rather than as a page. */
  readonly isPlain = computed(() => isPlainChatLogStyle(this.effectiveStyle()));

  readonly html = computed(() => {
    const prepared = this.prepared();
    if (!prepared) return '';
    return this.saveDataService.renderChatLog(
      exportChatLog,
      this.effectiveStyle(),
      this.effectiveScope(),
      prepared.tabs,
      prepared.images,
      (identifier) => prepared.translations.get(identifier)
    );
  });

  readonly note = computed(() => {
    const prepared = this.prepared();
    if (prepared?.sample) return this.t('feature.chat.log.previewSample');
    if (prepared?.limited) return this.t('feature.chat.log.previewLimited', { count: CHAT_LOG_PREVIEW_LIMIT });
    return '';
  });

  constructor() {
    askPanelNarrowBelow(() => SIDE_BY_SIDE_PX);
    effect(() => {
      const tab = this.tab();
      const scope = this.effectiveScope();
      const omitDeleted = this.omitDeleted();
      this.withTranslations();
      untracked(() => void this.load(tab, scope, omitDeleted));
    });
  }

  /** Switches the log style shown in the preview, remembering it as this player's preference. */
  choose(style: ChatLogStyle): void {
    this.preference.choose(style);
  }

  /** Sets whether the log leaves out deleted lines, remembering it as this player's preference. */
  setOmitDeleted(omit: boolean): void {
    this.preference.setOmitDeleted(omit);
  }

  /** Switches between saving the one tab and saving every tab; a system tab always saves alone. */
  chooseScope(scope: ChatLogScope): void {
    this.scope.set(scope);
  }

  /**
   * Saves the log in the style and scope being previewed.
   *
   * The whole log is written, not the trimmed preview. Does nothing while a save is already under way
   * or when there is no tab to save.
   */
  async save(): Promise<void> {
    const scope = this.effectiveScope();
    const tabs = this.sourceTabs(this.tab(), scope);
    if (tabs.length < 1 || this.isSaving()) return;
    this.isSaving.set(true);
    try {
      const label = scope === 'all' ? this.t('feature.chat.tabSetting.allTabsLogName') : this.tabNames.nameOf(tabs[0]);
      const translations = await this.translationsOf(tabs, (done, all) => this.turning.set({ done, all }));
      await this.saveDataService.saveChatLog(this.effectiveStyle(), scope, tabs, label, {
        omitDeleted: this.omitDeleted(),
        ...(translations.size > 0 ? { translationOf: (identifier: string) => translations.get(identifier) } : {}),
      });
    } finally {
      this.turning.set(null);
      this.isSaving.set(false);
    }
  }

  /** The lines of a log in the reader's own language, where the log is to have them, telling how far that has come. */
  private async translationsOf(
    tabs: readonly ChatLogTab[],
    onTurned: (done: number, all: number) => void = () => undefined
  ): Promise<ReadonlyMap<string, string>> {
    const translations = new Map<string, string>();
    if (!this.withTranslations() || !this.mayTranslate()) return translations;
    const canSeeHidden = this.permission.canSeeHidden();
    const lines = tabs
      .flatMap((tab) => tab.chatMessages)
      .filter((line) => line instanceof ChatMessage)
      .map((line) => ({ line, text: wordsToTranslate(line, canSeeHidden, this.t) }))
      .filter((one): one is { line: ChatMessage; text: string } => one.text !== null);
    const { ChatTranslationService } = await import('@axe/application/chat/chat-translation.service');
    const translator = this.injector.get(ChatTranslationService);
    for (const [at, { line, text }] of lines.entries()) {
      onTurned(at, lines.length);
      const said = await translator.translate({ text, speaker: line.from });
      if (said) translations.set(line.identifier, said);
    }
    return translations;
  }

  /**
   * The tabs a log of the scope is made from: every tab this seat may read, or the one given where
   * this seat may read it. A tab kept from the seat is never in its log.
   */
  private sourceTabs(tab: ChatTab | null, scope: ChatLogScope): readonly ChatTab[] {
    const readable = this.visibleTabs.readableNow();
    if (scope === 'all') return readable;
    return tab && readable.includes(tab) ? [tab] : [];
  }

  private async load(tab: ChatTab | null, scope: ChatLogScope, omitDeleted: boolean): Promise<void> {
    const count = ++this.loadCount;
    this.prepared.set(null);

    const source = this.sourceTabs(tab, scope);
    const shown = scope === 'all' ? ChatLogExporter.spokenTabs(source) : source;
    const spoken = omitDeleted ? ChatLogExporter.withoutDeleted(shown) : shown;
    const trimmed: ChatLogTab[] = spoken.map((each) => ({
      name: each.name,
      isSystemTab: each.isSystemTab,
      chatMessages: each.chatMessages.slice(-CHAT_LOG_PREVIEW_LIMIT),
    }));
    const sample = trimmed.every((each) => each.chatMessages.length === 0);
    const limited = !sample && spoken.some((each) => each.chatMessages.length > CHAT_LOG_PREVIEW_LIMIT);
    const tabs = sample ? [buildChatLogPreviewSample(this.t, tab ? this.tabNames.nameOf(tab) : '')] : trimmed;

    const images = await this.saveDataService.prepareChatLogImages(tabs);
    if (count !== this.loadCount) return;
    const translations = await this.translationsOf(tabs);
    if (count !== this.loadCount) return;
    this.prepared.set({ tabs, images, translations, limited, sample });
  }
}
