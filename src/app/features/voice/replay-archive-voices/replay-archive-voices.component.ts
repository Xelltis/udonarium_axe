import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ReplayArchiveVoicesService } from '@axe/application/replay/replay-archive-voices';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * Drawn under the choices of the recordings' list for writing a recording out: whether its archive
 * takes the voices of its call, with how large they come to.
 */
@Component({
  selector: 'replay-archive-voices',
  templateUrl: './replay-archive-voices.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
  host: { class: 'contents' },
})
export class ReplayArchiveVoicesComponent {
  protected readonly included = inject(ReplayArchiveVoicesService).included;

  protected toggle(): void {
    this.included.update((included) => !included);
  }
}
