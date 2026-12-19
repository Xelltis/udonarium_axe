import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * A whole number between two bounds, shown between a button that takes one off it and one that adds one,
 * and typed in where somebody would rather. What is typed is brought within the bounds once it is done.
 */
@Component({
  selector: 'ui-number-stepper',
  templateUrl: './number-stepper.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
  host: { class: 'flex items-center gap-1.5' },
})
export class UiNumberStepperComponent {
  /** The number shown and written. */
  readonly value = model.required<number>();
  readonly min = input.required<number>();
  readonly max = input.required<number>();
  /** What is counted, as it is said, for the buttons and the field to be named by. */
  readonly what = input.required<string>();
  readonly disabled = input(false);
  /** What the parts are found by in a test: with `-fewer`, `-more` and `-number` after it. */
  readonly testIdPrefix = input<string | null>(null);

  protected step(by: 1 | -1): void {
    this.write(this.value() + by);
  }

  /** Takes what was typed once it is done, and shows the number it came to, whatever it was. */
  protected typed(field: HTMLInputElement): void {
    const typed = field.value.trim() === '' ? Number.NaN : Math.round(Number(field.value));
    if (Number.isFinite(typed)) this.write(typed);
    field.value = String(this.value());
  }

  protected testId(part: string): string | null {
    const prefix = this.testIdPrefix();
    return prefix === null ? null : `${prefix}-${part}`;
  }

  private write(next: number): void {
    const kept = Math.min(this.max(), Math.max(this.min(), next));
    if (kept !== this.value()) this.value.set(kept);
  }
}
