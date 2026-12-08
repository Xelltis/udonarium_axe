import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The switch between drawing words as typed and drawing them with formatting, with a word on how to
 * write the marks it reads while it draws them formatted. It only says what was chosen: whoever holds
 * the words keeps the choice.
 */
@Component({
  selector: 'text-format-switch',
  templateUrl: './text-format-switch.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  imports: [TranslocoModule],
})
export class TextFormatSwitchComponent {
  /** Whether the words are drawn with formatting now. */
  readonly formatted = input.required<boolean>();
  /** Whether the choice may not be changed here, as for words this seat may not write. */
  readonly disabled = input(false);
  /** Whether the word on how to write the marks is shown while the words are formatted. */
  readonly hint = input(true);
  /** What the two buttons are told apart by in tests, each followed by `-plain` or `-formatted`. */
  readonly testId = input('text-format');

  /** A button was pressed: true to draw the words with formatting, false to draw them as typed. */
  readonly formattedChange = output<boolean>();

  /** Passes the choice on, unless it is already the one made or the switch may not be changed. */
  protected choose(formatted: boolean): void {
    if (this.disabled() || formatted === this.formatted()) return;
    this.formattedChange.emit(formatted);
  }
}
