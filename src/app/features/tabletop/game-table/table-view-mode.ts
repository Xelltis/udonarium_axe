import { effect, untracked } from '@angular/core';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TopDownLookService } from '@axe/application/tabletop/top-down-look.service';
import { DisplayCalibrationService } from '@axe/application/ui/display-calibration.service';
import { ViewLockService } from '@axe/application/ui/view-lock.service';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { zoomToViewPositionZ } from '@axe/domain/tabletop/physical-scale';
import { GameTableGestureService, TableFacing } from '@axe/features/tabletop/game-table/game-table-gesture.service';

/** What the table's view is laid out from: the seat's and the table's settings, and the table itself. */
export interface TableViewModeSources {
  readonly tabletop: TabletopService;
  readonly gesture: GameTableGestureService;
  readonly calibration: DisplayCalibrationService;
  readonly viewLock: ViewLockService;
  readonly topDownLook: TopDownLookService;
  /** Whether the table has been set going, before which there is no view to lay out. */
  readonly initialized: () => boolean;
  /** The table in use. */
  readonly table: () => GameTable;
}

/**
 * How the table is looked at: tilted, isometric or laid flat, turned freely or held north up, free or locked,
 * and at the size a square really measures where the seat asks for that.
 */
export class TableViewMode {
  /** A resize fires many times over one drag; only the last of them has to reach the camera. */
  private resizeFrame: number | null = null;
  private lastMode2dTableId: string | null = null;
  /** How the view leaned and faced before it was laid flat, which it is stood up to again. */
  private beforeFlat: TableFacing | null = null;

  constructor(private readonly from: TableViewModeSources) {}

  /**
   * Lays the view flat, stands it the isometric way or lets it tilt again, as the seat and the table ask, and
   * holds it north up while the seat asks.
   */
  followFlatView(): void {
    effect(() => {
      this.from.tabletop.mode2d();
      this.from.tabletop.isometric();
      this.from.tabletop.orthographicProjection();
      this.from.topDownLook.northUp();
      if (this.from.initialized()) untracked(() => this.sync());
    });
  }

  /**
   * The calibration, the lock and the width a square is meant to measure are all kept on the
   * device rather than on the table, so no table event announces them. Without this, measuring
   * the screen or asking for a wider square would change nothing until something else
   * happened to redraw the board.
   */
  followDeviceSettings(): void {
    effect(() => {
      this.from.calibration.realSizeEnabled();
      this.from.viewLock.locked();
      this.from.calibration.pxPerMm();
      this.from.tabletop.cellMm();
      untracked(() => {
        this.syncLock();
        this.snapToRealSize();
      });
    });
  }

  /**
   * A resize is the one moment the camera is written to while locked.
   *
   * Real size is a property of the glass rather than of the window, so it survives the window
   * changing shape - but only if it is put back afterwards. The warning is wanted at once; the
   * camera can wait for the frame the drag settles on.
   */
  resized(): void {
    this.from.calibration.refreshScreenScale();
    if (!this.from.viewLock.locked() || !this.canShowRealSize()) return;
    if (this.resizeFrame !== null) return;
    this.resizeFrame = requestAnimationFrame(() => {
      this.resizeFrame = null;
      this.snapToRealSize();
    });
  }

  /** Gives up the frame a resize is waiting on, as the table goes. */
  stop(): void {
    if (this.resizeFrame !== null) cancelAnimationFrame(this.resizeFrame);
  }

  /**
   * The camera goes where a square measures the width it is meant to.
   *
   * The gestures stop at life size, so this reaches past them by setting the depth outright.
   * Real size only holds still under the lock, which is why turning it on takes the lock with it.
   */
  snapToRealSize(): void {
    if (!this.canShowRealSize()) return;
    const zoom = this.from.calibration.zoomFor(this.from.tabletop.cellMm(), this.from.table().gridSize);
    if (zoom === null) return;
    this.from.gesture.snapToViewPositionZ(zoomToViewPositionZ(zoom));
  }

  /** Holds the view still while the seat locks it, which only a flat view can be. */
  syncLock(): void {
    this.from.gesture.viewLocked = this.from.viewLock.locked() && this.from.tabletop.mode2d();
  }

  /**
   * Lays the view out as the table and the seat have it: flat, isometric or tilted, square-on or in
   * perspective, turned freely or held north up. A table first laid flat is turned back to north, and one
   * no longer laid flat leans and faces as it did before it was, rather than going on being seen from
   * straight above.
   */
  sync(): void {
    const enabled = this.from.tabletop.mode2d();
    if (this.from.tabletop.isometric()) {
      this.lastMode2dTableId = null;
      this.from.gesture.turnLocked = false;
      this.from.gesture.lookIsometrically();
      this.syncLock();
      return;
    }
    this.from.gesture.leaveIsometric(enabled);
    const wasFlat = this.lastMode2dTableId !== null;
    if (enabled && !wasFlat) this.beforeFlat = this.from.gesture.facing();
    const enteredMode2d = enabled && this.lastMode2dTableId !== this.from.table().identifier;
    this.lastMode2dTableId = enabled ? this.from.table().identifier : null;
    const orthographicProjection = enabled && this.from.tabletop.orthographicProjection();
    const projectionChanged = this.from.gesture.orthographicProjection !== orthographicProjection;
    this.from.gesture.tiltLocked = enabled;
    this.from.gesture.turnLocked = this.from.topDownLook.northUp();
    this.from.gesture.orthographicProjection = orthographicProjection;
    if (wasFlat && !enabled && this.beforeFlat) this.from.gesture.standUp(this.beforeFlat);
    if (enabled || projectionChanged) {
      const rotateZ = enteredMode2d ? -this.from.gesture.viewRotateZ : 0;
      this.from.gesture.setTransform(0, 0, 0, 0, 0, rotateZ);
    }
    this.syncLock();
    this.snapToRealSize();
  }

  /**
   * Whether a square could measure its real width right now.
   *
   * Perspective stretches the far edge of the screen, so a board drawn under it has no single
   * scale to set. The test lives here rather than at each caller, so no way in can skip it.
   */
  private canShowRealSize(): boolean {
    return (
      this.from.initialized() &&
      this.from.tabletop.mode2d() &&
      this.from.gesture.orthographicProjection &&
      this.from.calibration.realSizeEnabled()
    );
  }
}
