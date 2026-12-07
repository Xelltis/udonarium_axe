import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

/**
 * A list of things beside the detail of the one chosen, as the tables, the dice tables or the
 * cut-ins of the room are set: the list is put in with `uiList` and the detail with `uiDetail`.
 *
 * Where the panel is wide enough, the two stand side by side, the list `listWidth` wide. Where it
 * is narrow (see `panelBodyFit`), as docked in a column, one of them takes the whole width: the
 * list, until `showDetail` is called as one is chosen in it, and then the detail, under a button
 * that goes back to the list. Made wide again, the two stand side by side as before. `stacked`
 * lays the list over the detail instead, as on a phone, where both are shown at once.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'ui-list-detail',
  templateUrl: './list-detail.component.html',
  host: { class: 'block h-full min-h-0' },
  imports: [NgClass, TranslocoPipe],
})
export class UiListDetailComponent {
  /** How wide the list stands beside the detail, in px. */
  readonly listWidth = input(170);
  /** Whether the list is laid over the detail rather than beside it, both shown at once. */
  readonly stacked = input(false);
  /** Whether the detail is shown in place of the list where the panel is narrow. */
  readonly detailShown = signal(false);

  /** Shows the detail in place of the list where the panel is narrow, as one is chosen in it. */
  showDetail(): void {
    this.detailShown.set(true);
  }

  /** Shows the list in place of the detail where the panel is narrow. */
  showList(): void {
    this.detailShown.set(false);
  }
}
