import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ModalContent, ModalService } from '@axe/application/ui/modal.service';
import { Network } from '@axe/core/network/network';
import { TranslocoModule } from '@jsverse/transloco';

/** What the question of having somebody leave came to: whether they are kept from coming back. */
export interface ExpelAnswer {
  readonly bar: boolean;
}

/**
 * The box that asks the game master whether somebody is to leave the room, and whether to keep them out of
 * it. It opens on leaving them be, as Escape and closing the box do. Among peers it says how far keeping
 * somebody out goes there.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'expel-dialog',
  templateUrl: './expel-dialog.component.html',
  imports: [TranslocoModule],
  host: { class: 'block text-ui-text', '(keydown.escape)': 'onEscape($event)' },
})
export class ExpelDialogComponent implements ModalContent {
  private readonly modalService = inject(ModalService);
  private readonly cancelButton = viewChild.required<ElementRef<HTMLButtonElement>>('cancelButton');
  private readonly option = this.modalService.option as { title?: string; name?: string } | undefined;

  readonly modalTitle = this.option?.title ?? '';
  readonly modalFitsContent = true;
  protected readonly name = this.option?.name ?? '';
  protected readonly hintKey = `feature.lobby.expel.${Network.authorityPeerId ? 'barHintServer' : 'barHintPeers'}`;
  protected readonly bar = signal(true);

  constructor() {
    afterNextRender(() => this.cancelButton().nativeElement.focus());
  }

  protected tick(event: Event): void {
    this.bar.set((event.target as HTMLInputElement).checked);
  }

  protected answer(answer: ExpelAnswer | null): void {
    this.modalService.resolve(answer);
  }

  /** Leaves them be from Escape, keeping the key from the table behind. */
  protected onEscape(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.answer(null);
  }
}
