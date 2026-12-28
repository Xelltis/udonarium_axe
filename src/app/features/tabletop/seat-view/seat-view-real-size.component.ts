import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { RoomRulesService } from '@axe/application/tabletop/room-rules.service';
import { SeatViewService } from '@axe/application/tabletop/seat-view.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { DisplayCalibrationService } from '@axe/application/ui/display-calibration.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { DEFAULT_CELL_DISTANCE_UNIT } from '@axe/domain/tabletop/move/move-cells';
import { parseMoveUnit } from '@axe/domain/tabletop/move/move-units';
import { cellWidthInches, clampCellMm } from '@axe/domain/tabletop/physical-scale';
import { DisplayCalibrationComponent } from '@axe/ui/components/display-calibration/display-calibration.component';
import { TranslocoModule } from '@jsverse/transloco';

/** How wide a square measures on the glass of a screen laid on a table, and the measuring that makes it true. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'seat-view-real-size',
  templateUrl: './seat-view-real-size.component.html',
  host: { class: 'block' },
  imports: [FormsModule, TranslocoModule],
})
export class SeatViewRealSizeComponent {
  private readonly roomRules = inject(RoomRulesService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly tabletop = inject(TabletopService);
  private readonly seatView = inject(SeatViewService);
  private readonly modalService = inject(ModalService);
  private readonly displayCalibration = inject(DisplayCalibrationService);

  protected readonly isCalibrated = this.displayCalibration.isCalibrated;
  protected readonly calibrationDpi = this.displayCalibration.dpi;
  protected readonly needsRecalibration = this.displayCalibration.needsRecalibration;

  /**
   * How wide one square is meant to measure on the glass in millimetres, for a screen laid flat
   * under miniatures; writes are clamped.
   */
  get cellMm(): number {
    return this.tabletop.cellMm();
  }
  set cellMm(value: number) {
    this.seatView.setCellMm(clampCellMm(Number(value)));
  }

  /** What a square comes to on this screen, read at a glance rather than worked out. */
  readonly cellSummary = computed(() => {
    const mm = this.cellMm;
    this.objectChange.versionOf('Config')();
    const rules = this.roomRules.rulesFor(this.tabletop.currentTableFields());
    return {
      mm: Math.round(mm * 10) / 10,
      inches: Math.round(cellWidthInches(mm) * 100) / 100,
      distance: rules.cellDistance,
      unit: parseMoveUnit(rules.cellDistanceUnit) ?? DEFAULT_CELL_DISTANCE_UNIT,
    };
  });

  /**
   * Whether the table is shown at real size on this screen, which locks the view as well.
   *
   * Asking for it on a screen that has never been measured opens the calibration instead.
   */
  get realSizeEnabled(): boolean {
    return this.displayCalibration.realSizeEnabled();
  }
  set realSizeEnabled(value: boolean) {
    // Real size means nothing until the screen has been measured, so asking for it asks for that.
    if (value && !this.displayCalibration.isCalibrated()) {
      this.openCalibration();
      return;
    }
    this.displayCalibration.setRealSizeEnabled(value);
  }

  /** Opens the dialog that measures this screen, so the table can be shown at real size. */
  openCalibration(): void {
    // Without this the shell holds a fixed 800px and clips the frame the card is matched against.
    void this.modalService.open(DisplayCalibrationComponent, { fitWidth: true });
  }

  /**
   * Adjusts the measured scale by small steps, for settling it by eye against a miniature's base on
   * a square; does nothing on a screen that has never been measured.
   */
  nudgeScale(steps: number): void {
    this.displayCalibration.nudge(steps);
  }

  /**
   * Forgets this screen's measurement, turning real size off and freeing the table view along with
   * it.
   */
  resetCalibration(): void {
    this.displayCalibration.reset();
  }
}
