import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CampaignService } from '@axe/application/campaign/campaign.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { readZipEntries } from '@axe/core/storage/zip-archive';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';
import { CAMPAIGN_LENGTHS, type CampaignBook } from '@axe/domain/campaign/campaign-book';
import { growthBetween } from '@axe/domain/campaign/sheet-growth';
import { CampaignClosingComponent } from '@axe/features/campaign/campaign-closing/campaign-closing.component';
import { CampaignInboxService } from '@axe/features/campaign/campaign-inbox.service';
import { CampaignNotesComponent } from '@axe/features/campaign/campaign-notes/campaign-notes.component';
import { CampaignSessionComponent } from '@axe/features/campaign/campaign-session/campaign-session.component';
import { CAMPAIGN_FIELD, CAMPAIGN_PLAIN, CAMPAIGN_SOLID } from '@axe/features/campaign/campaign-styles';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * This browser's notebook of campaigns: the books it keeps, and in one the session at hand, those closed before it, the
 * newest first, and who and what was met on the way.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'campaign-panel',
  templateUrl: './campaign-panel.component.html',
  imports: [CampaignClosingComponent, CampaignNotesComponent, CampaignSessionComponent, FormsModule, TranslocoModule],
  host: { class: '@container flex h-full flex-col overflow-hidden' },
})
export class CampaignPanelComponent {
  protected readonly campaigns = inject(CampaignService);
  private readonly inbox = inject(CampaignInboxService);
  private readonly confirm = inject(ConfirmService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly solid = CAMPAIGN_SOLID;
  protected readonly plain = CAMPAIGN_PLAIN;
  protected readonly field = CAMPAIGN_FIELD;
  protected readonly longest = CAMPAIGN_LENGTHS;
  protected readonly name = signal('');
  protected readonly isClosing = signal(false);
  protected readonly isBusy = signal(false);
  protected readonly parts = ['sessions', 'notes'] as const;
  protected readonly part = signal<'sessions' | 'notes'>('sessions');

  protected readonly book = this.campaigns.book;
  /** The sessions closed, the newest first, each with its number and what its sheets had become since the one before. */
  protected readonly told = computed(() => {
    const sessions = this.book()?.sessions ?? [];
    return sessions
      .map((session, at) => ({
        session,
        number: at + 1,
        growth: at > 0 ? growthBetween(sessions[at - 1].sheets, session.sheets) : [],
      }))
      .reverse();
  });

  constructor() {
    void this.campaigns.load();
    effect(() => {
      const entries = this.inbox.dropped();
      if (!entries) return;
      untracked(() => {
        this.inbox.dropped.set(null);
        void this.takeIn(entries);
      });
    });
  }

  protected async create(): Promise<void> {
    if (await this.campaigns.create(this.name())) this.name.set('');
  }

  protected close(): void {
    this.isClosing.set(false);
    this.part.set('sessions');
    this.campaigns.close();
  }

  protected async remove(book: CampaignBook): Promise<void> {
    const message = this.t('feature.campaign.removeConfirm', { name: book.name });
    if (await this.confirm.ask({ message, okLabel: this.t('common.button.delete'), danger: true })) {
      await this.campaigns.remove(book);
    }
  }

  protected closed(): void {
    this.isClosing.set(false);
    this.snackbar.show(this.t('feature.campaign.closed'));
  }

  protected async choose(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      await this.takeIn(await readZipEntries(file));
    } catch {
      this.snackbar.show(this.t('feature.campaign.notRead'));
    }
  }

  protected async writeOut(book: CampaignBook, isForOthers: boolean): Promise<void> {
    this.isBusy.set(true);
    try {
      await this.campaigns.writeOut(book, isForOthers);
    } finally {
      this.isBusy.set(false);
    }
  }

  private async takeIn(entries: readonly ZipEntry[]): Promise<void> {
    this.isBusy.set(true);
    try {
      const name = await this.campaigns.readIn(entries);
      this.snackbar.show(name ? this.t('feature.campaign.read', { name }) : this.t('feature.campaign.notRead'));
    } finally {
      this.isBusy.set(false);
    }
  }
}
