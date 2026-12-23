import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { PickShelf } from '@axe/application/adventure/pick-names';

/** One thing to choose from a list in a band at the foot of the table: what it is told by, and all there is of it. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'pick-select',
  templateUrl: './pick-select.component.html',
  host: { class: 'contents' },
  imports: [FormsModule],
})
export class PickSelectComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  readonly shelves = input.required<readonly PickShelf[]>();
  /** What the list is found by in a test. */
  readonly testId = input.required<string>();

  readonly picked = output<string>();
}
