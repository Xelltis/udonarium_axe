import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ChatTabNameService } from '@axe/application/chat/chat-tab-name.service';
import { VisibleChatTabsService } from '@axe/application/chat/visible-chat-tabs.service';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ChatLogImages, exportChatLog } from '@axe/domain/chat/chat-log-export';
import { ChatLogExporter, ChatLogTab } from '@axe/domain/chat/chat-log-exporter';
import { ChatLogScope } from '@axe/domain/chat/chat-log-rich';
import { CHAT_LOG_STYLES, ChatLogStyle, isPlainChatLogStyle } from '@axe/domain/chat/chat-log-style';
import { CHAT_LOG_STYLE_SWATCHES } from '@axe/domain/chat/chat-log-swatch';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { buildChatLogPreviewSample } from '@axe/features/chat/chat-log-preview/chat-log-preview-sample';
import { ChatLogStylePreferenceService } from '@axe/features/chat/chat-log-style-preference.service';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

export const CHAT_LOG_PREVIEW_LIMIT = 60;

interface PreparedPreview {
  readonly tabs: readonly ChatLogTab[];
  readonly images: ChatLogImages;
  readonly limited: boolean;
  readonly sample: boolean;
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-log-preview',
  templateUrl: './chat-log-preview.component.html',
  host: { class: 'block h-full' },
  imports: [TranslocoModule, SafePipe],
})
export class ChatLogPreviewComponent {
  private readonly saveDataService = inject(SaveDataService);
  private readonly visibleTabs = inject(VisibleChatTabsService);
  private readonly preference = inject(ChatLogStylePreferenceService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly tabNames = inject(ChatTabNameService);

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
      prepared.images
    );
  });

  readonly note = computed(() => {
    const prepared = this.prepared();
    if (prepared?.sample) return this.t('feature.chat.log.previewSample');
    if (prepared?.limited) return this.t('feature.chat.log.previewLimited', { count: CHAT_LOG_PREVIEW_LIMIT });
    return '';
  });

  constructor() {
    effect(() => {
      const tab = this.tab();
      const scope = this.effectiveScope();
      const omitDeleted = this.omitDeleted();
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
      await this.saveDataService.saveChatLog(this.effectiveStyle(), scope, tabs, label, {
        omitDeleted: this.omitDeleted(),
      });
    } finally {
      this.isSaving.set(false);
    }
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
    this.prepared.set({ tabs, images, limited, sample });
  }
}
