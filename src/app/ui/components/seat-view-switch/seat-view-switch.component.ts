import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { SeatViewService } from '@axe/application/tabletop/seat-view.service';
import { SEAT_VIEWS, SeatView } from '@axe/domain/tabletop/seat-view';
import { seatViewIcon } from '@axe/domain/ui/seat-view-icon';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The ways this seat may look at the table in a row, each a press away, for the bar over the table and the
 * menu of a small screen alike.
 *
 * The first goes by what the table recommends, and says what that is; it is lit while the seat goes by it,
 * and so is the way in view. A small screen has them share its whole width, tall enough for a finger.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'seat-view-switch',
  templateUrl: './seat-view-switch.component.html',
  host: { class: 'contents' },
  imports: [TextTooltipDirective, TranslocoModule],
})
export class SeatViewSwitchComponent {
  private readonly seatView = inject(SeatViewService);

  /** Whether it is drawn for a finger, across the whole width it is given. */
  readonly spread = input(false);
  /** A way was picked, or the recommendation gone by again. */
  readonly picked = output<void>();

  protected readonly views = SEAT_VIEWS;
  protected readonly seen = this.seatView.seen;
  protected readonly recommendation = this.seatView.recommendation;

  /** Whether the seat goes by the view each table recommends, a look of its own from above or not. */
  protected readonly follows = this.seatView.followsView;

  /** The mark of each way, the one along the table as the seat last looked along it. */
  protected readonly icons = computed<Readonly<Record<SeatView, string>>>(() => ({
    perspective: seatViewIcon({ view: 'perspective', isometric: this.seatView.isometricAlong() }),
    flat: seatViewIcon({ view: 'flat', isometric: false }),
    tabletop: seatViewIcon({ view: 'tabletop', isometric: false }),
  }));

  /** Looks at every table one way from now on. */
  protected choose(view: SeatView): void {
    this.seatView.choose(view);
    this.picked.emit();
  }

  /** Goes back to looking at each table by the view it recommends, as this seat did before it chose one. */
  protected follow(): void {
    this.seatView.followView();
    this.picked.emit();
  }
}
