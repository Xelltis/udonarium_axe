import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * What a list says while it holds nothing: a mark, the sentence, a word on how it comes to hold
 * something, and the buttons that start it off, which are whatever is put inside.
 *
 * Every panel that can stand empty says so through this, so that an empty panel reads the same
 * wherever it is and always offers the next thing to do where the seat may do it. The host is the
 * box itself: a panel gives it the room it is to fill with a class of its own.
 */
@Component({
  selector: 'ui-empty-state',
  templateUrl: './empty-state.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'text-ui-dim flex flex-col items-center justify-center gap-2 px-4 text-center',
    '[class.py-6]': '!dense()',
    '[class.py-3]': 'dense()',
  },
})
export class UiEmptyStateComponent {
  /** The mark drawn over the sentence; left out when null, and in a dense one. */
  readonly icon = input<string | null>(null);
  /** The sentence that says the list is empty. */
  readonly message = input.required<string>();
  /** A word on how the list comes to hold something; left out when empty. */
  readonly hint = input('');
  /** Drawn close and without its mark, for a list that is a small part of its panel. */
  readonly dense = input(false);
}
