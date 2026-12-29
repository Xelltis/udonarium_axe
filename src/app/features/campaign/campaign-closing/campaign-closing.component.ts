import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CampaignService } from '@axe/application/campaign/campaign.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { CAMPAIGN_LENGTHS, type CampaignBook } from '@axe/domain/campaign/campaign-book';
import { type RecapDraft, type RecapWords, writeRecap } from '@axe/domain/campaign/recap-draft';
import { fromDayField, toDayField } from '@axe/features/campaign/campaign-day';
import { CAMPAIGN_FIELD, CAMPAIGN_PLAIN, CAMPAIGN_SOLID } from '@axe/features/campaign/campaign-styles';
import { TranslocoModule } from '@jsverse/transloco';

const MINUTE_MS = 60_000;

/** Closing the session at hand into a book: a recap drafted from its recording, to be written on, and one press more. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'campaign-closing',
  templateUrl: './campaign-closing.component.html',
  imports: [FormsModule, TranslocoModule],
  host: { class: 'flex flex-col gap-2.5' },
})
export class CampaignClosingComponent implements OnInit {
  readonly book = input.required<CampaignBook>();
  readonly closed = output<void>();
  readonly left = output<void>();

  private readonly campaigns = inject(CampaignService);
  private readonly permission = inject(RolePermissionService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly solid = CAMPAIGN_SOLID;
  protected readonly plain = CAMPAIGN_PLAIN;
  protected readonly field = CAMPAIGN_FIELD;
  protected readonly longest = CAMPAIGN_LENGTHS;

  protected readonly title = signal('');
  protected readonly day = signal(toDayField(Date.now()));
  protected readonly members = signal('');
  protected readonly recap = signal('');
  /** Whether the room is kept with the session: as a rule where the reader runs it, as they lay it out next time. */
  protected readonly withRoom = signal(this.permission.isGameMaster());
  /** What is being waited for; null while the reader writes. */
  protected readonly waiting = signal<'reading' | 'keeping' | null>('reading');
  protected readonly isRecorded = signal(false);
  private playedAt = Date.now();

  protected readonly mayKeep = computed(() => this.waiting() === null && fromDayField(this.day()) !== null);

  async ngOnInit(): Promise<void> {
    this.title.set(this.book().now.title);
    try {
      const { playedAt, members, recap } = await this.campaigns.atHand(this.book());
      this.playedAt = playedAt;
      this.day.set(toDayField(playedAt));
      this.members.set(members.join(this.t('feature.campaign.memberJoin')));
      this.isRecorded.set(recap !== null);
      if (recap && !this.recap()) this.recap.set(this.written(recap));
    } finally {
      this.waiting.set(null);
    }
  }

  protected async keep(): Promise<void> {
    const day = fromDayField(this.day());
    if (!this.mayKeep() || day === null) return;
    this.waiting.set('keeping');
    try {
      const problem = await this.campaigns.closeSession(
        this.book(),
        {
          title: this.title().trim(),
          playedAt: this.day() === toDayField(this.playedAt) ? this.playedAt : day,
          members: this.members()
            .split(/[、,，\n]/)
            .map((name) => name.trim().slice(0, this.longest.member))
            .filter(Boolean),
          recap: this.recap().trim(),
          memo: this.book().now.memo.trim(),
        },
        this.withRoom()
      );
      if (problem === null) this.closed.emit();
      else this.snackbar.show(this.t(`feature.campaign.problem.${problem}`), { ms: 12_000 });
    } finally {
      this.waiting.set(null);
    }
  }

  private written(recap: RecapDraft): string {
    const words: RecapWords = {
      elapsed: (ms) => {
        const minutes = Math.round(ms / MINUTE_MS);
        const hours = Math.floor(minutes / 60);
        return hours > 0
          ? this.t('feature.campaign.recap.elapsed', { hours, minutes: minutes % 60 })
          : this.t('feature.campaign.recap.elapsedMinutes', { minutes });
      },
      fought: (rounds) => this.t('feature.campaign.recap.fought', { rounds }),
      opened: this.t('feature.campaign.recap.opened'),
      closed: this.t('feature.campaign.recap.closed'),
      line: ({ name, text }) => (name ? this.t('feature.campaign.recap.line', { name, text }) : text),
    };
    return writeRecap(recap, words).slice(0, this.longest.recap);
  }
}
