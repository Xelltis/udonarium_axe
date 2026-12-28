import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { RoomRulesService } from '@axe/application/tabletop/room-rules.service';
import { SeatViewService } from '@axe/application/tabletop/seat-view.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { DisplayCalibrationService } from '@axe/application/ui/display-calibration.service';
import { ModalService } from '@axe/application/ui/modal.service';
import {
  asCutInMultiDirectionMode,
  CUT_IN_MULTI_DIRECTION_MODES,
  CutInMultiDirectionMode,
} from '@axe/domain/tabletop/cut-in-multi-direction';
import {
  asHoverDetailPlacement,
  HOVER_DETAIL_PLACEMENTS,
  HoverDetailPlacement,
} from '@axe/domain/tabletop/hover-detail-placement';
import { DEFAULT_CELL_DISTANCE_UNIT } from '@axe/domain/tabletop/move/move-cells';
import { parseMoveUnit } from '@axe/domain/tabletop/move/move-units';
import { DEFAULT_MULTI_ANGLE_PIECE_REVOLUTION_SECONDS, MultiAngleMotionMode } from '@axe/domain/tabletop/multi-angle';
import {
  asMultiAngleFontScale,
  MULTI_ANGLE_FONT_SCALES,
  MultiAngleFontScale,
} from '@axe/domain/tabletop/multi-angle-font-scale';
import { cellWidthInches, clampCellMm } from '@axe/domain/tabletop/physical-scale';
import { asMultiAngleMotionMode, TabletopDisplaySettings } from '@axe/domain/tabletop/tabletop-display';
import { TABLETOP_MENU_STYLES, TabletopMenuStyle } from '@axe/domain/tabletop/tabletop-menu-style';
import { DisplayCalibrationComponent } from '@axe/ui/components/display-calibration/display-calibration.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * What a screen laid on a table shows the readers on its four sides, how they reach a piece and a window
 * from there, and how wide a square measures on the glass.
 *
 * Every change is of this screen alone, and of its way of looking as a screen laid on a table: it says
 * nothing to the other ways of looking.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'seat-view-around',
  templateUrl: './seat-view-around.component.html',
  host: { class: 'block' },
  imports: [FormsModule, TranslocoModule],
})
export class SeatViewAroundComponent {
  private readonly roomRules = inject(RoomRulesService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly tabletop = inject(TabletopService);
  private readonly seatView = inject(SeatViewService);
  private readonly modalService = inject(ModalService);
  private readonly displayCalibration = inject(DisplayCalibrationService);

  protected readonly cutInMultiDirectionModes = CUT_IN_MULTI_DIRECTION_MODES;
  protected readonly hoverDetailPlacements = HOVER_DETAIL_PLACEMENTS;
  protected readonly multiAngleFontScales = MULTI_ANGLE_FONT_SCALES;
  protected readonly menuStyles = TABLETOP_MENU_STYLES;
  protected readonly isCalibrated = this.displayCalibration.isCalibrated;
  protected readonly calibrationDpi = this.displayCalibration.dpi;
  protected readonly needsRecalibration = this.displayCalibration.needsRecalibration;

  private get settings(): TabletopDisplaySettings {
    return this.tabletop.display();
  }

  private set(patch: Partial<TabletopDisplaySettings>): void {
    this.seatView.setDisplay(patch);
  }

  /** Whether cut-ins are repeated towards readers on other sides of the screen, and towards which sides. */
  get cutInMultiDirectionMode(): CutInMultiDirectionMode {
    return this.settings.cutInMultiDirectionMode;
  }
  set cutInMultiDirectionMode(value: CutInMultiDirectionMode) {
    this.set({ cutInMultiDirectionMode: asCutInMultiDirectionMode(value) });
  }

  /** Where a piece's hover detail appears, beside the piece or at the screen edges. */
  get hoverDetailPlacement(): HoverDetailPlacement {
    return this.settings.hoverDetailPlacement;
  }
  set hoverDetailPlacement(value: HoverDetailPlacement) {
    this.set({ hoverDetailPlacement: asHoverDetailPlacement(value) });
  }

  /** Which menu a right-click on the table opens. */
  get tabletopMenuStyle(): TabletopMenuStyle {
    return this.settings.tabletopMenuStyle;
  }
  set tabletopMenuStyle(value: TabletopMenuStyle) {
    this.set({ tabletopMenuStyle: value });
  }

  /** How fast the ring menu turns, in degrees a second. */
  get radialMenuRotationSpeed(): number {
    return this.settings.radialMenuRotationSpeed;
  }
  set radialMenuRotationSpeed(value: number) {
    this.set({ radialMenuRotationSpeed: Number(value) });
  }

  /** Whether piece names curve and orbit round the pieces. */
  get multiAngleEnabled(): boolean {
    return this.settings.multiAngleEnabled;
  }
  set multiAngleEnabled(value: boolean) {
    this.set({ multiAngleEnabled: value });
  }

  /** Whether up to four resources and buffs orbit a piece along with its name. */
  get multiAngleResourceBuffEnabled(): boolean {
    return this.settings.multiAngleResourceBuffEnabled;
  }
  set multiAngleResourceBuffEnabled(value: boolean) {
    this.set({ multiAngleResourceBuffEnabled: value });
  }

  /** The text size shared by the menus on the table, the piece labels and the edge ticker. */
  get multiAngleFontScale(): MultiAngleFontScale {
    return this.settings.multiAngleFontScale;
  }
  set multiAngleFontScale(value: MultiAngleFontScale) {
    this.set({ multiAngleFontScale: asMultiAngleFontScale(value) });
  }

  /**
   * How orbiting names move: turning without stopping, or a quarter turn and a pause, for
   * everything or the piece alone.
   *
   * Choosing a mode also resets the time a piece takes for a lap, to the default for continuous
   * motion and to five seconds otherwise.
   */
  get multiAngleMotionMode(): MultiAngleMotionMode {
    return this.settings.multiAngleMotionMode;
  }
  set multiAngleMotionMode(value: MultiAngleMotionMode) {
    const motionMode = asMultiAngleMotionMode(value);
    this.set({
      multiAngleMotionMode: motionMode,
      multiAnglePieceRevolutionSeconds: motionMode === 'continuous' ? DEFAULT_MULTI_ANGLE_PIECE_REVOLUTION_SECONDS : 5,
    });
  }

  /** How many seconds orbiting names take for one lap. */
  get multiAngleRevolutionSeconds(): number {
    return this.settings.multiAngleRevolutionSeconds;
  }
  set multiAngleRevolutionSeconds(value: number) {
    this.set({ multiAngleRevolutionSeconds: Number(value) });
  }

  /** How many seconds orbiting names rest after each quarter turn. */
  get multiAnglePauseSeconds(): number {
    return this.settings.multiAnglePauseSeconds;
  }
  set multiAnglePauseSeconds(value: number) {
    this.set({ multiAnglePauseSeconds: Number(value) });
  }

  /** How many seconds a piece takes for one lap when the piece turns on its own. */
  get multiAnglePieceRevolutionSeconds(): number {
    return this.settings.multiAnglePieceRevolutionSeconds;
  }
  set multiAnglePieceRevolutionSeconds(value: number) {
    this.set({ multiAnglePieceRevolutionSeconds: Number(value) });
  }

  /** Whether chat lines sent to the ticker run along the edge of the table. */
  get tickerEnabled(): boolean {
    return this.settings.multiAngleTickerEnabled;
  }
  set tickerEnabled(value: boolean) {
    this.set({ multiAngleTickerEnabled: value });
  }

  /** How fast the edge ticker scrolls, in pixels a second. */
  get tickerPixelsPerSecond(): number {
    return this.settings.multiAngleTickerPixelsPerSecond;
  }
  set tickerPixelsPerSecond(value: number) {
    this.set({ multiAngleTickerPixelsPerSecond: Number(value) });
  }

  /**
   * How wide one square is meant to measure on the glass in millimetres, for a screen laid flat
   * under miniatures; writes are clamped.
   */
  get cellMm(): number {
    return this.settings.cellMm;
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
