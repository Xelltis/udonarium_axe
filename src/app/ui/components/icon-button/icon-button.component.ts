import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { MenuMark } from '@axe/domain/ui/menu-command';
import { CommandMarkComponent } from '@axe/ui/components/command-mark/command-mark.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The attribute the button puts on the name it writes beside its icon. A bar that has room for only
 * some of its names finds them by it.
 */
export const BUTTON_NAME_MARK = 'data-button-name';

@Component({
  selector: 'ui-icon-button',
  templateUrl: './icon-button.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  imports: [CommandMarkComponent, TranslocoModule],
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
  /** Whether the name stands under the mark, in a cell of a grid the button fills, as in a toolbar down a column. */
  readonly tile = input(false);
  /** What the button is marked with for the light that shows where something is kept; unmarked when null. */
  readonly spot = input<string | null>(null);
  /**
   * How the button shows what pressing it leaves standing, as every menu shows it (see `MenuMark`);
   * nothing drawn when null.
   */
  readonly mark = input<MenuMark | null>(null);
  /** Whether what the mark stands for stands now: the panel open, the switch on, the tool in hand. */
  readonly markOn = input(false);
  /** Whether something waits behind the button for whoever reads it, which a dot in its corner marks. */
  readonly notice = input(false);

  /** Whether the button stands for a tool in hand, named in use beside its name (its mark frames it). */
  protected readonly held = computed(() => this.mark() === 'tool' && this.markOn());

  readonly press = output<MouseEvent>();

  protected onPress(event: MouseEvent): void {
    if (this.disabled()) return;
    this.press.emit(event);
  }
}
