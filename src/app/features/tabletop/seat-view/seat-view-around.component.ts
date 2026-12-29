import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SeatViewService } from '@axe/application/tabletop/seat-view.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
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
import { DEFAULT_MULTI_ANGLE_PIECE_REVOLUTION_SECONDS, MultiAngleMotionMode } from '@axe/domain/tabletop/multi-angle';
import {
  asMultiAngleFontScale,
  MULTI_ANGLE_FONT_SCALES,
  MultiAngleFontScale,
} from '@axe/domain/tabletop/multi-angle-font-scale';
import { asMultiAngleMotionMode, TabletopDisplaySettings } from '@axe/domain/tabletop/tabletop-display';
import { TABLETOP_MENU_STYLES, TabletopMenuStyle } from '@axe/domain/tabletop/tabletop-menu-style';
import { HandheldCodesButtonComponent } from '@axe/features/handheld-codes/handheld-codes-button.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * What a screen laid on a table shows the readers on its four sides, and how they reach a piece from there.
 *
 * Every change is of this screen alone, and of its way of looking as a screen laid on a table: it says
 * nothing to the other ways of looking.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'seat-view-around',
  templateUrl: './seat-view-around.component.html',
  host: { class: 'block' },
  imports: [FormsModule, HandheldCodesButtonComponent, TranslocoModule],
})
export class SeatViewAroundComponent {
  private readonly tabletop = inject(TabletopService);
  private readonly seatView = inject(SeatViewService);

  protected readonly cutInMultiDirectionModes = CUT_IN_MULTI_DIRECTION_MODES;
  protected readonly hoverDetailPlacements = HOVER_DETAIL_PLACEMENTS;
  protected readonly multiAngleFontScales = MULTI_ANGLE_FONT_SCALES;
  protected readonly menuStyles = TABLETOP_MENU_STYLES;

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
}
