import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'ui-icon-button',
  templateUrl: './icon-button.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
})
export class UiIconButtonComponent {
  readonly icon = input.required<string>();
  readonly label = input.required<string>();
  readonly active = input(false);
  readonly dim = input(false);
  readonly faded = input(false);
  readonly disabled = input(false);
  readonly testId = input<string | null>(null);
  /** A few words written beside the mark, for a bar that names its buttons; the mark alone when null. */
  readonly text = input<string | null>(null);
  /** What the button is marked with for the light that shows where something is kept; unmarked when null. */
  readonly spot = input<string | null>(null);

  readonly press = output<MouseEvent>();

  protected onPress(event: MouseEvent): void {
    if (this.disabled()) return;
    this.press.emit(event);
  }
}
