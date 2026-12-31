import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { EngagementZoneService } from '@axe/application/tabletop/engagement-zone.service';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { zonesOnStorey } from '@axe/domain/tabletop/zone/zone-state';
import {
  zoneFloorMarksOf,
  type ZoneOverlayModel,
  zoneOverlayModelOf,
} from '@axe/features/tabletop/table-zone-overlay/zone-overlay-model';
import { layFloorMarks } from '@axe/ui/tabletop/floor-marks';
import { Z_OFFSET_RANGE_PX } from '@axe/ui/tabletop/z-offset';

/**
 * Draws the engagement zones on the floor of the table, over the ground's rise and fall, or on the floor of the storey
 * each is on, of those this seat is shown: each zone's
 * circle or square, its count against its limit for the master, a warmer colour while it holds more
 * than its limit and a dashed edge while it is declared but not yet in force, and a ring about every
 * piece standing in a zone without being in it. A zone of none but pieces the reader does not see,
 * and a piece the reader does not see, are not drawn. What is drawn is listed on the page as well,
 * unseen, a zone to an item with its count.
 */
@Component({
  selector: 'table-zone-overlay',
  templateUrl: './table-zone-overlay.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
})
export class TableZoneOverlayComponent {
  private readonly zones = inject(EngagementZoneService);
  private readonly tabletopService = inject(TabletopService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly vision = inject(VisionService);
  private readonly objectStore = inject(ObjectStore);
  private readonly storeys = inject(StoreyViewService);

  protected readonly ringPx = computed(() => this.tabletopService.currentTableFields().gridSize * 0.55);

  /** What is drawn on each storey this seat is shown, from the ground up. */
  private readonly onStoreys = computed(() => {
    const state = this.zones.state();
    const seesAll = this.rolePermission.canSeeHidden();
    const isSeen = (id: string) => {
      const piece = this.objectStore.get<GameCharacter>(id);
      return piece instanceof GameCharacter && this.vision.isTokenInView(piece);
    };
    return this.storeys
      .numbers()
      .filter((storey) => storey <= this.storeys.shown())
      .map((storey) => ({ storey, model: zoneOverlayModelOf(zonesOnStorey(state, storey), seesAll, isSeen) }));
  });

  /** All of it, for the page to list. */
  protected readonly model = computed<ZoneOverlayModel>(() => ({
    zones: this.onStoreys().flatMap(({ model }) => model.zones),
    inside: this.onStoreys().flatMap(({ model }) => model.inside),
  }));

  constructor() {
    layFloorMarks('zones', () =>
      this.onStoreys().map(({ storey, model }) => ({
        heightPx: Z_OFFSET_RANGE_PX + this.storeys.floorPxOf(storey),
        marks: zoneFloorMarksOf(model, this.ringPx()),
      }))
    );
  }
}
