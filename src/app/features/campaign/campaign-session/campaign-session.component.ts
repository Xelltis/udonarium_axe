import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CampaignService } from '@axe/application/campaign/campaign.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { CAMPAIGN_LENGTHS, type CampaignBook, type CampaignSession } from '@axe/domain/campaign/campaign-book';
import type { PieceGrowth, SheetChange } from '@axe/domain/campaign/sheet-growth';
import { CAMPAIGN_FIELD, CAMPAIGN_PLAIN, CAMPAIGN_SOLID } from '@axe/features/campaign/campaign-styles';
import { TranslocoModule } from '@jsverse/transloco';

/** As many changes of one sheet as are told before the rest are counted. */
const TOLD_CHANGES = 12;

/** A session closed: what happened, who was there, what became of the sheets, and the way on from it. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'campaign-session',
  templateUrl: './campaign-session.component.html',
  imports: [FormsModule, TranslocoModule],
})
export class CampaignSessionComponent {
  readonly book = input.required<CampaignBook>();
  readonly session = input.required<CampaignSession>();
  readonly number = input.required<number>();
  readonly growth = input.required<readonly PieceGrowth[]>();
  /** Whether it is the last one played, which stands open and is gone on from. */
  readonly isNewest = input(false);

  protected readonly campaigns = inject(CampaignService);
  private readonly confirm = inject(ConfirmService);
  private readonly snackbar = inject(SnackbarService);
  private readonly language = inject(LanguageService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly solid = CAMPAIGN_SOLID;
  protected readonly plain = CAMPAIGN_PLAIN;
  protected readonly field = CAMPAIGN_FIELD;
  protected readonly longest = CAMPAIGN_LENGTHS;
  private readonly turned = signal<boolean | null>(null);
  protected readonly isOpen = computed(() => this.turned() ?? this.isNewest());
  protected readonly isWriting = signal(false);
  protected readonly isBusy = signal(false);

  protected readonly day = computed(() =>
    new Intl.DateTimeFormat(this.language.currentLang(), {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      weekday: 'short',
    }).format(this.session().playedAt)
  );
  protected readonly changed = computed(() =>
    this.growth().map(({ name, changes }) => ({
      name,
      changes: changes.slice(0, TOLD_CHANGES).map(changeWords),
      more: Math.max(0, changes.length - TOLD_CHANGES),
    }))
  );

  protected toggle(): void {
    this.turned.set(!this.isOpen());
  }

  /**
   * Goes on from the session, once the reader has agreed to have the table replaced: asked here on a table of their
   * own, and by the loading of any room's data while in a room with others.
   */
  protected async goOn(): Promise<void> {
    const message = this.t('feature.campaign.goOnConfirm', { number: this.number() });
    const asked = { message, okLabel: this.t('feature.campaign.goOn') };
    if (!this.campaigns.isInRoom() && !(await this.confirm.ask(asked))) return;
    this.isBusy.set(true);
    try {
      if (!(await this.campaigns.goOnFrom(this.session()))) return;
      const isTold = this.session().recap.trim().length > 0;
      this.snackbar.show(this.t('feature.campaign.wentOn', { number: this.number() + 1 }), {
        ms: 20_000,
        ...(isTold ? { action: { label: this.t('feature.campaign.tell'), run: () => this.tell() } } : {}),
      });
    } finally {
      this.isBusy.set(false);
    }
  }

  protected tell(): void {
    if (!this.campaigns.tellRecap(this.session(), this.t('feature.campaign.lastTime'))) {
      this.snackbar.show(this.t('feature.campaign.notTold'));
    }
  }

  protected async letGoOfRoom(): Promise<void> {
    const message = this.t('feature.campaign.letGoConfirm', { number: this.number() });
    if (await this.confirm.ask({ message, okLabel: this.t('common.button.delete'), danger: true })) {
      await this.campaigns.letGoOfRoom(this.book(), this.session());
    }
  }

  protected async remove(): Promise<void> {
    const message = this.t('feature.campaign.removeSessionConfirm', { number: this.number() });
    if (await this.confirm.ask({ message, okLabel: this.t('common.button.delete'), danger: true })) {
      await this.campaigns.removeSession(this.book(), this.session());
    }
  }
}

function changeWords({ label, from, to }: SheetChange): string {
  if (from === null) return `${label} ${to}`;
  const by = Math.round((to - from) * 1000) / 1000;
  return `${label} ${from}→${to}（${by > 0 ? '+' : '−'}${Math.abs(by)}）`;
}
