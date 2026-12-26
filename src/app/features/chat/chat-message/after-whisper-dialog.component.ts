import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ModalContent, ModalService } from '@axe/application/ui/modal.service';
import type { AfterWhisperPick } from '@axe/features/chat/chat-message/after-whisper-pick';
import { UiPeerPickListComponent } from '@axe/ui/components/peer-pick-list/peer-pick-list.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The box that picks the seats a line is whispered to afterwards: a row to tick for each, and a button
 * that whispers it to those ticked. Closing the box, or Escape, whispers it to nobody.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'after-whisper-dialog',
  templateUrl: './after-whisper-dialog.component.html',
  imports: [TranslocoModule, UiPeerPickListComponent],
  host: { class: 'block text-ui-text', '(keydown.escape)': 'onEscape($event)' },
})
export class AfterWhisperDialogComponent implements ModalContent {
  private readonly modalService = inject(ModalService);

  protected readonly pick: AfterWhisperPick;
  readonly modalTitle: string;
  readonly modalFitsContent = true;
  protected readonly ticked = signal<readonly string[]>([]);

  constructor() {
    const raw = this.modalService.option as Partial<AfterWhisperPick> | undefined;
    this.pick = { title: raw?.title ?? '', peerIds: raw?.peerIds ?? [] };
    this.modalTitle = this.pick.title;
  }

  /** Answers with the seats ticked. */
  protected whisper(): void {
    this.modalService.resolve(this.ticked());
  }

  /** Closes from Escape without an answer, keeping the key from the table behind. */
  protected onEscape(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.modalService.resolve(null);
  }
}
