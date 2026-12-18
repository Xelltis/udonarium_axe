import { computed, inject, Injectable } from '@angular/core';
import { CardTargetService } from '@axe/application/card/card-target.service';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { GroundBrushService } from '@axe/application/tabletop/ground-brush.service';
import { MovePlannerService } from '@axe/application/tabletop/move-planner.service';
import { PlacingService } from '@axe/application/tabletop/placing.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';

/**
 * Whether a tool this reader took up has the presses on the table: one that measures, shapes the ground,
 * puts something down, works a move out or picks whom an effect or a card is for.
 *
 * Whatever else waits for the table to be pressed, as a turn of the adventure does, leaves the table to the
 * tool for as long, and stands back from the foot of it, where the tool speaks from.
 */
@Injectable({ providedIn: 'root' })
export class TableToolInHandService {
  private readonly ruler = inject(RulerService);
  private readonly brush = inject(GroundBrushService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly placing = inject(PlacingService);
  private readonly movePlanner = inject(MovePlannerService);
  private readonly effectTargeting = inject(EffectTargetingService);
  private readonly cardTarget = inject(CardTargetService);

  readonly isInHand = computed(
    () =>
      this.ruler.inHand() ||
      (this.brush.active() && this.rolePermission.canEditShared()) ||
      this.placing.armed() !== null ||
      this.movePlanner.isPlanning() ||
      this.effectTargeting.isPicking() ||
      this.cardTarget.isPicking()
  );
}
