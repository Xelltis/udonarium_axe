import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CardTargetService, TargetArrow } from '@axe/application/card/card-target.service';
import { arrowMarksOf } from '@axe/ui/tabletop/arrow-marks';
import { floorMarkLayersOf, type FloorPoint, layFloorMarks } from '@axe/ui/tabletop/floor-marks';

const ARROW_COLOR = 'rgba(255, 86, 86, 0.85)';
const ARROW_LIFT = 4;

/**
 * Draws an arrow from each piece to its target on the floor, at the height of the higher of the two,
 * over the ground's rise and fall. What is drawn is listed on the page as well, unseen.
 */
@Component({
  selector: 'table-target-overlay',
  templateUrl: './table-target-overlay.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
})
export class TableTargetOverlayComponent {
  private readonly cardTargetService = inject(CardTargetService);

  readonly arrows = computed<TargetArrow[]>(() => this.cardTargetService.arrows());

  constructor() {
    layFloorMarks('target-arrows', () =>
      floorMarkLayersOf(
        this.arrows().map((arrow) => ({ heightPx: arrow.z + ARROW_LIFT, marks: arrowMarksOf(arrow, ARROW_COLOR) }))
      )
    );
  }

  /** Where an arrow ends, at its target. */
  protected tipOf(arrow: TargetArrow): FloorPoint {
    const turn = (arrow.angle * Math.PI) / 180;
    return { x: arrow.x + Math.cos(turn) * arrow.length, y: arrow.y + Math.sin(turn) * arrow.length };
  }
}
