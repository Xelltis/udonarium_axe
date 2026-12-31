import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FreeMovePlanService } from '@axe/application/tabletop/free-move-plan.service';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import {
  freePathFloorMarksOf,
  freePathOverlayModelOf,
} from '@axe/features/tabletop/table-free-path-overlay/free-path-overlay-model';
import { layFloorMarks } from '@axe/ui/tabletop/floor-marks';
import { Z_OFFSET_RANGE_PX } from '@axe/ui/tabletop/z-offset';

/**
 * Draws a move on a table with no grid as it is worked out, on the floor over the ground's rise and
 * fall: the settled legs, the leg running ahead of the pointer, and how far the move still reaches
 * from the last corner; and, thinner, the ways the rest of the room are drawing for pieces this reader
 * can see. What is drawn is listed on the page as well, unseen.
 */
@Component({
  selector: 'table-free-path-overlay',
  templateUrl: './table-free-path-overlay.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
})
export class TableFreePathOverlayComponent {
  private readonly freePlan = inject(FreeMovePlanService);
  private readonly tabletopService = inject(TabletopService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly vision = inject(VisionService);
  private readonly storeys = inject(StoreyViewService);

  /** The ways the other peers are drawing on the table in view, for pieces this reader can see, each with the storey it goes on. */
  private readonly sent = computed<{ readonly way: string; readonly storey: number }[]>(() => {
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    const table = this.tabletopService.currentTableFields();
    const mine = PeerCursor.myCursor?.identifier;
    const ways: { way: string; storey: number }[] = [];
    for (const cursor of this.objectStore.getObjects<PeerCursor>(PeerCursor)) {
      if (cursor.identifier === mine) continue;
      if (!cursor.movingCharacterIdentifier || cursor.movingTableIdentifier !== table.identifier) continue;
      this.objectChange.versionOf(cursor.identifier)();
      if (!cursor.movingPoints) continue;
      const piece = this.objectStore.get<GameCharacter>(cursor.movingCharacterIdentifier);
      if (!(piece instanceof GameCharacter) || !this.vision.isTokenInView(piece)) continue;
      ways.push({ way: cursor.movingPoints, storey: this.storeys.storeyOf(piece) });
    }
    return ways;
  });

  protected readonly model = computed(() =>
    freePathOverlayModelOf(
      this.freePlan.plan(),
      this.sent().map(({ way }) => way)
    )
  );

  /** The storey the move worked out here is made on. */
  private readonly ownStorey = computed(() => {
    const piece = this.objectStore.get(this.freePlan.plan()?.characterIdentifier ?? '');
    return piece instanceof GameCharacter ? this.storeys.storeyOf(piece) : 1;
  });

  constructor() {
    layFloorMarks('free-paths', () => {
      const [plan, own, sent] = [this.freePlan.plan(), this.ownStorey(), this.sent()];
      return [...new Set([own, ...sent.map(({ storey }) => storey)])].map((storey) => {
        const ways = sent.filter((one) => one.storey === storey).map(({ way }) => way);
        const model = freePathOverlayModelOf(storey === own ? plan : null, ways);
        return { ...this.storeys.floorOf(storey, Z_OFFSET_RANGE_PX), marks: freePathFloorMarksOf(model) };
      });
    });
  }
}
