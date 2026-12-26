import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, inject, viewChildren } from '@angular/core';
import { ModalContent, ModalService } from '@axe/application/ui/modal.service';
import type { SwitchQuestion } from '@axe/features/tabletop/board-switch/switch-choice.service';

/**
 * The box a switch's question stands in on the presser's screen: what it asks, and a button for each
 * answer, the first of them filled in as the one the master put first. Choosing a button answers with
 * where it stands; closing the box, or Escape, answers nothing.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'switch-choice-dialog',
  templateUrl: './switch-choice-dialog.component.html',
  host: { class: 'block text-ui-text', '(keydown.escape)': 'onEscape($event)' },
})
export class SwitchChoiceDialogComponent implements ModalContent {
  private readonly modalService = inject(ModalService);
  private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('choice');

  protected readonly question: SwitchQuestion;
  readonly modalTitle: string;
  readonly modalFitsContent = true;

  constructor() {
    const raw = this.modalService.option as Partial<SwitchQuestion> | undefined;
    this.question = { title: raw?.title ?? '', prompt: raw?.prompt ?? '', labels: raw?.labels ?? [] };
    this.modalTitle = this.question.title;
    afterNextRender(() => this.buttons()[0]?.nativeElement.focus());
  }

  /** Answers with the button chosen, by where it stands. */
  protected choose(index: number): void {
    this.modalService.resolve(index);
  }

  /** Closes from Escape without an answer, keeping the key from the table behind. */
  protected onEscape(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.modalService.resolve(null);
  }
}
