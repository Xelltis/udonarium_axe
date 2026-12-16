import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoModule } from '@jsverse/transloco';

/** One of the things there is to choose from: what it stands for, and what it is called. */
export interface RunChoiceOption<T extends string | number> {
  readonly value: T;
  /** What it is called, by its key in the translations, or as it stands. */
  readonly labelKey?: string;
  readonly label?: string;
}

let made = 0;

/** One thing chosen out of a few that are all in sight, as a row of buttons under what is being chosen. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'run-choice',
  templateUrl: './run-choice.component.html',
  imports: [TranslocoModule],
  host: { class: 'flex flex-col gap-1.5' },
})
export class RunChoiceComponent<T extends string | number> {
  /** What is being chosen, by its key in the translations. */
  readonly labelKey = input.required<string>();
  readonly options = input.required<readonly RunChoiceOption<T>[]>();
  readonly value = input.required<T>();
  readonly disabled = input(false);
  /** What the buttons are found by in a test, each with the value it stands for after it. */
  readonly testIdPrefix = input.required<string>();

  /** What has been chosen, sent as another than the one chosen already is pressed. */
  readonly chosen = output<T>();

  protected readonly labelId = `run-choice-${++made}`;

  protected choose(value: T): void {
    if (value !== this.value()) this.chosen.emit(value);
  }
}
