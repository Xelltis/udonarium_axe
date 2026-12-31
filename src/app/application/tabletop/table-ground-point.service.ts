import { inject, Injectable } from '@angular/core';
import { GroundService } from '@axe/application/tabletop/ground.service';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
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
  private readonly storeys = inject(StoreyViewService);

  /**
   * The point of the board under a point of the page, in cells: found on the board, then read again at the height
   * the ground stands there, a few times, which settles on the ground the line of sight meets. Null off the board.
   */
  at(pageX: number, pageY: number): { x: number; y: number } | null {
    return this.meetWith(pageX, pageY, 0, (x, y) => this.ground.heightPxAt(x, y));
  }

  /**
   * The same where a building may stand between: the point met on the floor of the storey this seat sees there, or on the
   * ground where it sees that, and which of them it is.
   */
  seenAt(pageX: number, pageY: number): { x: number; y: number; storey: number } | null {
    for (let storey = Math.min(this.storeys.level(), this.storeys.count()); storey > 1; storey--) {
      const floorPx = this.storeys.floorPxOf(storey);
      const at = this.meetWith(pageX, pageY, floorPx, () => floorPx);
      const { gridSize } = this.tabletop.currentTable;
      if (at && this.storeys.storeySeenAt(at.x * gridSize, at.y * gridSize) === storey) return { ...at, storey };
    }
    const at = this.at(pageX, pageY);
    return at && { ...at, storey: 1 };
  }

  private meetWith(
    pageX: number,
    pageY: number,
    from: number,
    heightAt: (x: number, y: number) => number
  ): { x: number; y: number } | null {
    const gridSize = this.tabletop.currentTable.gridSize;
    if (!(gridSize > 0)) return null;
    let height = from;
    let at = this.surfaces.pointOn('floor', pageX, pageY, height);
    for (let i = 0; i < GROUND_REFINEMENTS && at; i++) {
      const next = heightAt(at.localX, at.localY);
      if (next === height) break;
      height = next;
      at = this.surfaces.pointOn('floor', pageX, pageY, height);
    }
    return at ? { x: at.localX / gridSize, y: at.localY / gridSize } : null;
  }
}
