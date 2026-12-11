import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { MenuMark } from '@axe/domain/ui/menu-command';
import { CommandMarkComponent } from '@axe/ui/components/command-mark/command-mark.component';

/**
 * One button in a menu opened beside the drawer.
 *
 * It is named the way the drawer names its own items: in a bubble beside it that shows at once on
 * hover or focus, and turns to whichever side the drawer writes its names on. The browser's own
 * tooltip, which only shows after a wait, is not used. While every name is written out, its name is
 * written beside its mark as part of the button, which the bubble then leaves to it.
 */
@Component({
  selector: 'ui-fab-submenu-button',
  templateUrl: './fab-submenu-button.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  imports: [CommandMarkComponent],
})
export class UiFabSubmenuButtonComponent {
  /** The icon shown; left out when a short text is written instead. */
  readonly icon = input<string | null>(null);
  /** A few letters written in place of an icon. */
  readonly text = input<string | null>(null);
  readonly label = input.required<string>();
  /** Whether something the button shows or hides is out; left unsaid when null. */
  readonly lit = input<boolean | null>(null);
  /**
   * How the button shows what pressing it leaves standing, as every menu shows it (see `MenuMark`);
   * nothing drawn when null.
   */
  readonly mark = input<MenuMark | null>(null);
  /** Whether what the mark stands for stands now: the panel open, the switch on, the tool in hand. */
  readonly markOn = input(false);
  /** Whether something waits behind the button for whoever reads it, which a dot in its corner marks. */
  readonly notice = input(false);
  readonly disabled = input(false);
  readonly testId = input<string | null>(null);
  /** What the button is marked with for the light that shows where something is kept; unmarked when null. */
  readonly spot = input<string | null>(null);
  /** Whether its name is written out beside its mark, as it is while every name is written out. */
  readonly named = input(false);

  readonly press = output<MouseEvent>();
  /** The button was right-clicked, for whoever offers something to do with the entry it stands for. */
  readonly contextMenuRequest = output<MouseEvent>();
}
