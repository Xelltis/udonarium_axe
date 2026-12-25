import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked } from '@angular/core';
import { DocumentsService } from '@axe/application/documents/documents.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { LOAD_FAILURE_NOTICE } from '@axe/application/ui/overlay-components';
import { PanelService } from '@axe/application/ui/panel.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import type { DocumentEntry } from '@axe/core/storage/document-store';
import { isPdfFile } from '@axe/core/storage/pdf-file';
import { formatSnapshotByteSize } from '@axe/core/util/snapshot-format';
import { DocumentReaderComponent } from '@axe/features/documents/document-reader.component';
import { DocumentsInboxService } from '@axe/features/documents/documents-inbox.service';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The PDF documents this browser reads: the list of them, to add to and take away from, or the one open. What
 * is here is for this reader alone, but for a page they show to everyone.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'documents-panel',
  templateUrl: './documents-panel.component.html',
  imports: [DocumentReaderComponent, TranslocoModule, UiEmptyStateComponent],
  host: {
    class: 'flex h-full flex-col overflow-hidden',
    '(dragover)': 'onDragOver($event)',
    '(drop)': 'onDrop($event)',
  },
})
export class DocumentsPanelComponent {
  protected readonly documents = inject(DocumentsService);
  private readonly panel = inject(PanelService);
  private readonly confirm = inject(ConfirmService);
  private readonly snackbar = inject(SnackbarService);
  private readonly inbox = inject(DocumentsInboxService);
  private readonly loadFailureNotice = inject(LOAD_FAILURE_NOTICE);
  private readonly t = inject(TRANSLATE_FN);

  /** The document that asks for a password before it opens, and whether one given was wrong. */
  protected readonly locked = signal<{ readonly entry: DocumentEntry; readonly wrong: boolean } | null>(null);
  /** The document being opened, which is told in the list. */
  protected readonly opening = signal<string | null>(null);

  constructor() {
    const read = this.documents.load();
    effect(() => {
      const name = this.documents.current()?.name;
      const title = this.t('feature.documents.title');
      untracked(() => (this.panel.title = name ? `${title} - ${name}` : title));
    });
    effect(() => {
      const files = this.inbox.dropped();
      if (files.length < 1) return;
      untracked(() => {
        this.inbox.dropped.set([]);
        void read.then(() => this.take(files));
      });
    });
  }

  protected noteOf(entry: DocumentEntry): string {
    const size = formatSnapshotByteSize(entry.size);
    return entry.pages > 0 ? this.t('feature.documents.note', { page: entry.page, pages: entry.pages, size }) : size;
  }

  protected pick(input: HTMLInputElement): void {
    const files = [...(input.files ?? [])];
    input.value = '';
    void this.take(files);
  }

  protected onDragOver(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    event.stopPropagation();
  }

  protected onDrop(event: DragEvent): void {
    const files = [...(event.dataTransfer?.files ?? [])];
    if (!files.some(isPdfFile)) return;
    event.preventDefault();
    event.stopPropagation();
    void this.take(files);
  }

  /** Takes PDF files in, and opens the last of them. */
  private async take(files: readonly File[]): Promise<void> {
    const taken: DocumentEntry[] = [];
    for (const file of files.filter(isPdfFile)) taken.push(await this.documents.add(file));
    const last = taken.at(-1);
    if (!last) {
      if (files.length > 0) this.snackbar.show(this.t('feature.documents.notPdf'));
      return;
    }
    if (this.documents.isUnkept(last)) this.snackbar.show(this.t('feature.documents.unkept'));
    await this.open(last);
  }

  /** Tries the password written, and empties its field for another. */
  protected answer(entry: DocumentEntry, field: HTMLInputElement): void {
    const password = field.value;
    field.value = '';
    void this.open(entry, password);
  }

  protected async open(entry: DocumentEntry, password?: string): Promise<void> {
    this.opening.set(entry.id);
    const outcome = await this.documents.open(entry, password);
    this.opening.set(null);
    this.locked.set(outcome === 'password' ? { entry, wrong: password !== undefined } : null);
    if (outcome === 'unfetched') this.loadFailureNotice();
    if (outcome === 'unreadable' || outcome === 'gone') {
      this.snackbar.show(this.t(`feature.documents.${outcome}`, { name: entry.name }));
    }
  }

  protected async remove(entry: DocumentEntry): Promise<void> {
    const sure = await this.confirm.ask({
      title: this.t('feature.documents.removeTitle'),
      message: this.t('feature.documents.removeAsk', { name: entry.name }),
      okLabel: this.t('common.button.delete'),
      danger: true,
    });
    if (sure) await this.documents.remove(entry);
  }
}
