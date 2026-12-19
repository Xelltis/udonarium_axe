import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import type { HandSpot } from '@axe/features/dungeon-run/hand-press.service';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';

/** Enough room for a tip beside the pointer, in pixels, for it to keep to the table's part of the screen. */
const TIP_WIDTH_PX = 232;
const TIP_HEIGHT_PX = 124;
/** Enough room for one that asks what to do, with its buttons under what it tells. */
const ASKING_HEIGHT_PX = 168;
/** The least between a tip and the edge of that, in pixels. */
const TIP_GAP_PX = 8;

/**
 * What is told beside the pointer of a walk it points at or has put a piece down for: how far it goes, what
 * it leaves or what stops it, and what to beware of on the way. One that asks what to do holds its buttons,
 * as what is put in it.
 *
 * It stands beside a pointer, on the side of it a piece is carried towards so as to keep clear of the way
 * it came, and clear over a finger, as far as the table's part of the screen has room.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'way-tip',
  templateUrl: './way-tip.component.html',
  host: { class: 'contents' },
})
export class WayTipComponent {
  private readonly dock = inject(PanelDockService);

  readonly spot = input.required<HandSpot>();
  readonly title = input.required<string>();
  readonly lines = input<readonly string[]>([]);
  /** What to beware of on the way, told apart from the rest; empty for nothing. */
  readonly warning = input('');
  /** Whether it asks what to do, with buttons to be pressed in it. */
  readonly isAsking = input(false);
  readonly testId = input.required<string>();

  protected readonly zIndex = Z_TABLE_BANDS;

  /**
   * Where the tip stands, by the corner of it nearest the pointer: its right edge for one to the left of the
   * pointer, and its foot for one over it.
   */
  protected readonly place = computed(() => {
    const spot = this.spot();
    const height = this.isAsking() ? ASKING_HEIGHT_PX : TIP_HEIGHT_PX;
    const range = this.dock.tableRange();
    const isLeft = !spot.isFinger && spot.from !== undefined && spot.x < spot.from.x;
    const isOver = spot.isFinger || (spot.from !== undefined && spot.y < spot.from.y);
    const x = spot.isFinger ? spot.x - TIP_WIDTH_PX / 2 : isLeft ? spot.x - TIP_WIDTH_PX - 18 : spot.x + 18;
    const y = spot.isFinger ? spot.y - height - 44 : isOver ? spot.y - height - 18 : spot.y + 18;
    const left = Math.max(range.left + TIP_GAP_PX, Math.min(x, range.right - TIP_WIDTH_PX - TIP_GAP_PX));
    const top = Math.max(range.top + TIP_GAP_PX, Math.min(y, range.bottom - height - TIP_GAP_PX));
    return {
      left: isLeft ? undefined : left,
      right: isLeft ? innerWidth - (left + TIP_WIDTH_PX) : undefined,
      top: isOver ? undefined : top,
      bottom: isOver ? innerHeight - (top + height) : undefined,
    };
  });
}
