import { inject, Injectable } from '@angular/core';
import { ModalService } from '@axe/application/ui/modal.service';

/** A question a switch puts to whoever pressed it: whose it is, what it asks, and the buttons. */
export interface SwitchQuestion {
  /** The name of the switch or of what it sits on, which the box is titled with. */
  title: string;
  prompt: string;
  /** What each button says, in the order they stand. */
  labels: string[];
}

/**
 * Puts a switch's question to whoever pressed it, in a box on their screen alone, and answers with
 * the button they chose. The box is fetched the first time a switch asks.
 */
@Injectable({ providedIn: 'root' })
export class SwitchChoiceService {
  private readonly modal = inject(ModalService);

  /**
   * Which button was chosen, counted from nought, or null where the box was closed without one, or
   * could not be opened.
   */
  async ask(question: SwitchQuestion): Promise<number | null> {
    const chosen = await this.modal.openLazy<number>(
      () =>
        import('@axe/features/tabletop/board-switch/switch-choice-dialog.component').then(
          (m) => m.SwitchChoiceDialogComponent
        ),
      question
    );
    return typeof chosen === 'number' && Number.isInteger(chosen) && chosen >= 0 && chosen < question.labels.length
      ? chosen
      : null;
  }
}
