import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { MenuEntryView } from '@axe/features/menu/menu-command.service';
import type { ToolbarRow } from '@axe/features/menu/toolbar-row';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The switches of what is drawn over the pieces, side by side in one cell of a toolbar, each lit while
 * it is on. A bar that names its tools names them as one, or each by itself where a column has the room.
 */
@Component({
  selector: 'toolbar-switches',
  templateUrl: './toolbar-switches.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TextTooltipDirective, TranslocoModule],
})
export class ToolbarSwitchesComponent {
  readonly row = input.required<ToolbarRow>();
  readonly entries = input.required<readonly MenuEntryView[]>();
}
