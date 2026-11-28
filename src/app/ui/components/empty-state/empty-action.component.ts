import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * One next thing to do from an empty list: a button with a mark and its name written out.
 *
 * The first of them is filled, as the thing most people came to do; the rest are outlined.
 */
@Component({
  selector: 'ui-empty-action',
  templateUrl: './empty-action.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
})
export class UiEmptyActionComponent {
  readonly icon = input.required<string>();
  readonly label = input.required<string>();
  /** Filled rather than outlined, for the one thing most people came to do. */
  readonly primary = input(false);
  readonly disabled = input(false);
  readonly testId = input<string | null>(null);

  readonly press = output<MouseEvent>();
}
