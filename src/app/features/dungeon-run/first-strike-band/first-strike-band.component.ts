import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FirstStrikeService, type UnawareBand } from '@axe/application/adventure/first-strike.service';
import { ClearBandDirective } from '@axe/ui/directives/clear-band.directive';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The band at the foot of the table while the party sees foes that have not noticed them: what strikes each
 * band of those first, and what that is good for. It stands where the bands of a fight do, and goes as one
 * begins.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'first-strike-band',
  templateUrl: './first-strike-band.component.html',
  host: { class: 'contents' },
  imports: [ClearBandDirective, TableToolDirective, TranslocoModule],
  providers: [FirstStrikeService],
})
export class FirstStrikeBandComponent {
  private readonly first = inject(FirstStrikeService);

  protected readonly zIndex = Z_TABLE_BANDS;
  protected readonly strike = this.first.strike;

  protected press(band: UnawareBand, event: Event): void {
    event.stopPropagation();
    this.first.at(band);
  }
}
