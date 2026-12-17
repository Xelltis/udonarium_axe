import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FightCallService } from '@axe/application/adventure/fight-call.service';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The start of a fight, told of across the middle of the table for as long as `FightCallService` calls
 * it, over whatever is open there, and letting every press through.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'fight-call',
  templateUrl: './fight-call.component.html',
  imports: [TranslocoModule],
  host: {
    class:
      'table-inset-x table-inset-y pointer-events-none absolute flex items-center justify-center overflow-hidden select-none',
    '[style.z-index]': 'layer',
    'data-testid': 'fight-call',
  },
})
export class FightCallComponent {
  protected readonly layer = Z_TABLE_BANDS;
  protected readonly isAmbush = inject(FightCallService).ambush;
}
