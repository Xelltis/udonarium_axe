import { computed, inject, Injectable } from '@angular/core';
import { TableEyeService } from '@axe/application/tabletop/table-eye.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { PLAIN_TOP_DOWN_LOOK, sameTopDownLook } from '@axe/domain/tabletop/top-down-look';

/**
 * The one place that says how a table looked at from straight above is shown to this seat now, which is
 * plainly whenever it is not looked at so.
 *
 * Looking straight down is the seat's view lying flat with no eye standing among the pieces and no
 * camera following one, as `TableEyeService` tells, which the first-person and third-person views
 * set; reading that rather than the views themselves keeps them out of what draws the table.
 */
@Injectable({ providedIn: 'root' })
export class TopDownLookService {
  private readonly tabletop = inject(TabletopService);
  private readonly eyes = inject(TableEyeService);

  /** Whether a piece's eyes are seen through, or a piece followed, in place of the seat's way of looking. */
  readonly throughPiece = computed(() => this.eyes.eye() !== null || this.eyes.followed() !== null);

  /** Whether this seat looks at the table from straight above now, with no eye among the pieces nor following one. */
  readonly lookingStraightDown = computed(() => this.tabletop.mode2d() && !this.throughPiece());

  /** The look in effect now: the seat's while it looks straight down, and the plain one otherwise. */
  readonly look = computed(() => (this.lookingStraightDown() ? this.tabletop.seenView().look : PLAIN_TOP_DOWN_LOOK), {
    equal: sameTopDownLook,
  });

  /** Whether the table is held with its north at the top of the screen now. */
  readonly northUp = computed(() => this.look().northUp);
  /** Whether the pieces are drawn without their pedestals and shadows now. */
  readonly bare = computed(() => this.look().bare);
  /** Whether the pieces' names and bars hang under them now. */
  readonly labelsBelow = computed(() => this.look().labelsBelow);
}
