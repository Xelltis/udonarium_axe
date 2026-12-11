import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { MenuMark } from '@axe/domain/ui/menu-command';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * What a button of a menu draws over itself to show what pressing it leaves standing, the same on
 * the toolbars, the menu and the hotbar (see `MenuMark`): a short bar under its mark while the panel
 * it opens stands, a tag saying ON or OFF on a switch whichever it stands at, and a frame round a
 * tool while it is in hand, the box it frames lit behind what it holds. Each is a shape of its own,
 * so that the kind and the state are told apart without the colour. The box it stands in is the one
 * it is drawn in, the mark of a button or the button itself, so is to be positioned and isolated
 * (`relative isolate`), which keeps the lit box behind what the box holds and in front of what
 * stands behind the box. Besides any of them, a dot in the corner where something waits behind the
 * button for whoever reads it.
 */
@Component({
  selector: 'ui-command-mark',
  templateUrl: './command-mark.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  imports: [TranslocoModule],
})
export class CommandMarkComponent {
  readonly mark = input.required<MenuMark>();
  /** Whether what the mark stands for stands now: the panel open, the switch on, the tool in hand. */
  readonly on = input(false);
  /** Whether something waits behind the button for whoever reads it. */
  readonly notice = input(false);
}
