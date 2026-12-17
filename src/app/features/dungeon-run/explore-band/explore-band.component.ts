import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { AtHandService, type UnawareBand } from '@axe/application/adventure/at-hand.service';
import { zoneOfFloor } from '@axe/domain/adventure/adventure-zone';
import { ClearBandDirective } from '@axe/ui/directives/clear-band.directive';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The band at the foot of the table for what the party may do where they stand while no fight is on: what
 * strikes foes who have not noticed them, and what that is good for, and the stairs they have come to. It
 * stands where the bands of a fight do, and goes as one begins.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'explore-band',
  templateUrl: './explore-band.component.html',
  host: { class: 'contents' },
  imports: [ClearBandDirective, TableToolDirective, TranslocoModule],
  providers: [AtHandService],
})
export class ExploreBandComponent {
  private readonly atHand = inject(AtHandService);

  protected readonly zIndex = Z_TABLE_BANDS;
  protected readonly strike = this.atHand.strike;
  protected readonly below = computed(() => {
    const floor = this.atHand.below();
    return floor === null ? null : { floor, zone: zoneOfFloor(floor).id };
  });

  protected press(band: UnawareBand, event: Event): void {
    event.stopPropagation();
    this.atHand.at(band);
  }

  protected goDown(event: Event): void {
    event.stopPropagation();
    this.atHand.goDown();
  }
}
