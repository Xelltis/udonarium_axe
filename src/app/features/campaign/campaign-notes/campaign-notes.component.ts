import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CampaignService } from '@axe/application/campaign/campaign.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { generateUuid } from '@axe/core/util/uuid';
import {
  CAMPAIGN_LENGTHS,
  CAMPAIGN_NOTE_KINDS,
  CAMPAIGN_NOTE_STATES,
  type CampaignBook,
  type CampaignNote,
  type CampaignNoteKind,
} from '@axe/domain/campaign/campaign-book';
import { CAMPAIGN_FIELD, CAMPAIGN_PLAIN } from '@axe/features/campaign/campaign-styles';
import { TranslocoModule } from '@jsverse/transloco';

/** Who was met in a campaign and the threads of it, those still open first, each with a word and how it stands. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'campaign-notes',
  templateUrl: './campaign-notes.component.html',
  imports: [FormsModule, TranslocoModule],
  host: { class: 'flex flex-col gap-4' },
})
export class CampaignNotesComponent {
  readonly book = input.required<CampaignBook>();

  protected readonly campaigns = inject(CampaignService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);
  protected readonly plain = CAMPAIGN_PLAIN;
  protected readonly field = CAMPAIGN_FIELD;
  protected readonly longest = CAMPAIGN_LENGTHS;
  protected readonly states = CAMPAIGN_NOTE_STATES;
  /** What is being written to be added, of each kind. */
  protected readonly names = signal<Readonly<Record<CampaignNoteKind, string>>>({ person: '', thread: '' });

  protected readonly groups = computed(() =>
    CAMPAIGN_NOTE_KINDS.map((kind) => {
      const notes = this.book().notes.filter((note) => note.kind === kind);
      return {
        kind,
        notes: [...notes].sort((a, b) => CAMPAIGN_NOTE_STATES.indexOf(a.state) - CAMPAIGN_NOTE_STATES.indexOf(b.state)),
      };
    })
  );

  protected name(kind: CampaignNoteKind, value: string): void {
    this.names.update((names) => ({ ...names, [kind]: value }));
  }

  protected async add(kind: CampaignNoteKind): Promise<void> {
    const name = this.names()[kind].trim();
    if (!name) return;
    this.name(kind, '');
    await this.campaigns.putNote(this.book(), {
      id: generateUuid(),
      kind,
      name,
      word: '',
      state: 'open',
      secret: false,
    });
  }

  /** Takes a note out at once, with a way to put it back while it is still said that it went. */
  protected async takeOut(note: CampaignNote): Promise<void> {
    const book = this.book();
    if (!(await this.campaigns.takeNoteOut(book, note))) return;
    this.snackbar.show(this.t('feature.campaign.tookOut', { name: note.name }), {
      action: { label: this.t('common.button.undo'), run: () => void this.campaigns.putNote(book, note) },
    });
  }

  protected change(note: CampaignNote, to: Partial<CampaignNote>): void {
    void this.campaigns.putNote(this.book(), { ...note, ...to });
  }
}
