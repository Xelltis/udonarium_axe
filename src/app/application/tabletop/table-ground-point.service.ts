import { inject, Injectable } from '@angular/core';
import { GroundService } from '@axe/application/tabletop/ground.service';
import { TableSurfaceService } from '@axe/application/tabletop/table-surface.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';

/** How many times the point pressed is read again at the height of the ground found there. */
const GROUND_REFINEMENTS = 4;

/** Where a point of the page lands on the ground of the table in view, raised and dug as it is. */
@Injectable({ providedIn: 'root' })
export class TableGroundPointService {
  private readonly ground = inject(GroundService);
  private readonly surfaces = inject(TableSurfaceService);
  private readonly tabletop = inject(TabletopService);

  /**
   * The point of the board under a point of the page, in cells: found on the board, then read again at the height
   * the ground stands there, a few times, which settles on the ground the line of sight meets. Null off the board.
   */
  at(pageX: number, pageY: number): { x: number; y: number } | null {
    const gridSize = this.tabletop.currentTable.gridSize;
    if (!(gridSize > 0)) return null;
    let height = 0;
    let at = this.surfaces.pointOn('floor', pageX, pageY, height);
    for (let i = 0; i < GROUND_REFINEMENTS && at; i++) {
      height = this.ground.heightPxAt(at.localX, at.localY);
      at = this.surfaces.pointOn('floor', pageX, pageY, height);
    }
    return at ? { x: at.localX / gridSize, y: at.localY / gridSize } : null;
  }
}
