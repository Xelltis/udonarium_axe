import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HandQuestionsService, type QuestionChosen } from '@axe/application/adventure/hand-questions.service';
import type { RulesWords } from '@axe/application/adventure/rules-words';
import { LONGEST_QUESTION } from '@axe/domain/rules5e/telling';
import { TranslocoPipe } from '@jsverse/transloco';

/**
 * What there is to ask of a spell that answers questions: those it knows how to answer to pick from, and where it takes
 * them, a line to write others in, which whoever runs the adventure answers. It lays out nothing while no such spell
 * has been taken up.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'question-chips',
  imports: [FormsModule, TranslocoPipe],
  templateUrl: './question-chips.component.html',
  host: { class: 'inline-flex flex-wrap items-center justify-center gap-1.5 empty:hidden' },
})
export class QuestionChipsComponent {
  protected readonly questions = inject(HandQuestionsService);
  /** What the rules are told in. */
  readonly words = input.required<RulesWords>();

  protected readonly longest = LONGEST_QUESTION;
  protected readonly draft = signal('');

  protected toggle({ question }: QuestionChosen, event: Event): void {
    event.stopPropagation();
    this.questions.toggle(question);
  }

  protected write(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    if (this.questions.write(this.draft())) this.draft.set('');
  }

  protected strike(nth: number, event: Event): void {
    event.stopPropagation();
    this.questions.strike(nth);
  }
}
