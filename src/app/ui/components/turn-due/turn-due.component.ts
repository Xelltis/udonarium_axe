import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TurnDueService } from '@axe/application/turn/turn-due.service';
import { TranslocoModule } from '@jsverse/transloco';

/** How much is left of the turn being taken, or how late it is; nothing where a turn has no end. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'turn-due',
  templateUrl: './turn-due.component.html',
  imports: [TranslocoModule],
  host: { class: 'empty:hidden' },
})
export class TurnDueComponent {
  protected readonly due = inject(TurnDueService);
}
