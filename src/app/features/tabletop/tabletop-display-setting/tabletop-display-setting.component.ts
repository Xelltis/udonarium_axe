import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { RoomRulesService } from '@axe/application/tabletop/room-rules.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TabletopDisplayService } from '@axe/application/tabletop/tabletop-display.service';
import { TopDownLookService } from '@axe/application/tabletop/top-down-look.service';
import { DisplayCalibrationService } from '@axe/application/ui/display-calibration.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { TopDownLookPreferenceService } from '@axe/application/ui/top-down-look-preference.service';
import { ViewLockService } from '@axe/application/ui/view-lock.service';
import { ViewModePreferenceService } from '@axe/application/ui/view-mode-preference.service';
import { triggerUpdateGameObject } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Config } from '@axe/domain/peer/config';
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
import { asTableFacingMark, TABLE_FACING_MARKS, TableFacingMark } from '@axe/domain/tabletop/table-facing-mark';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import {
  asMultiAngleMotionMode,
  TABLETOP_MODE_KEYS,
  TABLETOP_MODE_SETTINGS,
  TabletopDisplayKey,
  TabletopDisplaySettings,
} from '@axe/domain/tabletop/tabletop-display';
import { TABLETOP_MENU_STYLES, TabletopMenuStyle } from '@axe/domain/tabletop/tabletop-menu-style';
import {
  asTopDownAdviceTreatment,
  DEFAULT_TOP_DOWN_ADVICE_TREATMENT,
  TOP_DOWN_ADVICE_TREATMENTS,
  TOP_DOWN_LOOK_KEYS,
  TopDownAdviceTreatment,
  TopDownLookKey,
} from '@axe/domain/tabletop/top-down-look';
import { VIEW_MODES, ViewMode } from '@axe/domain/ui/view-mode';
import { TopDownAdviceFieldComponent } from '@axe/features/tabletop/top-down-look/top-down-advice-field.component';
import { summarizeTopDownLook } from '@axe/features/tabletop/top-down-look/top-down-look-summary';
import { DisplayCalibrationComponent } from '@axe/ui/components/display-calibration/display-calibration.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * Everything about looking at the table in one place.
 *
 * The settings gathered here also live in three menus that each say something about two
 * dimensions: the view this seat is taking, the view the table recommends, and how a table seen
 * from above is drawn. Which of them a reader wants is not obvious from any one of them, so they
 * are put side by side in the order they take effect, and each stays in its own menu for anyone
 * who knows the way there.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'tabletop-display-setting',
  templateUrl: './tabletop-display-setting.component.html',
  host: { class: 'block' },
  imports: [FormsModule, TranslocoModule, TopDownAdviceFieldComponent],
})
export class TabletopDisplaySettingComponent {
  private readonly objectStore = inject(ObjectStore);
  private readonly roomRules = inject(RoomRulesService);
  private readonly objectChange = inject(ObjectChangeService);
  private get tableSelecter(): TableSelecter {
    return TableSelecter.instance;
  }
  private readonly rolePermission = inject(RolePermissionService);
  private readonly panelService = inject(PanelService);
  private readonly modalService = inject(ModalService);
  private readonly display = inject(TabletopDisplayService);
  private readonly tabletop = inject(TabletopService);
  private readonly viewMode = inject(ViewModePreferenceService);
  private readonly displayCalibration = inject(DisplayCalibrationService);
  private readonly viewLock = inject(ViewLockService);
  private readonly topDownLook = inject(TopDownLookService);
  private readonly topDownPreference = inject(TopDownLookPreferenceService);
  private readonly language = inject(LanguageService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly viewModes = VIEW_MODES;
  protected readonly facingMarks = TABLE_FACING_MARKS;
  protected readonly cutInMultiDirectionModes = CUT_IN_MULTI_DIRECTION_MODES;
  protected readonly hoverDetailPlacements = HOVER_DETAIL_PLACEMENTS;
  protected readonly multiAngleFontScales = MULTI_ANGLE_FONT_SCALES;
  protected readonly isCalibrated = this.displayCalibration.isCalibrated;
  protected readonly calibrationDpi = this.displayCalibration.dpi;
  protected readonly needsRecalibration = this.displayCalibration.needsRecalibration;

  constructor() {
    queueMicrotask(() => (this.panelService.title = this.t('feature.tabletop.displaySetting.title')));
  }

  /**
   * Whether this reader may speak for the room and its tables.
   *
   * These few settings reach every screen, and the chips beside them say so. A player may set
   * the rules of play, but not what everyone sees.
   */
  protected readonly isEditable = computed(() => this.rolePermission.canEditShared());

  /** What this seat asked for: the table's own recommendation, or a view of its own. */
  readonly seatViewMode = this.tabletop.seatViewMode;
  /** What that comes to on this screen right now, which is what 'auto' has to be read by. */
  protected readonly laysFlat = this.tabletop.mode2d;
  /** Whether this seat looks down on the table corner on, without perspective. */
  protected readonly isometric = this.tabletop.isometric;
  protected readonly recommendsFlat = this.tabletop.recommendsFlat;

  /** Chooses how this seat looks at the table, remembered in this browser. */
  chooseViewMode(mode: ViewMode): void {
    this.viewMode.choose(mode);
  }

  protected readonly topDownKeys = TOP_DOWN_LOOK_KEYS;
  protected readonly adviceTreatments = TOP_DOWN_ADVICE_TREATMENTS;
  /** The look this seat is shown a table by while it looks straight down on it, the advice it follows included. */
  protected readonly topDownChosen = this.topDownLook.chosen;
  /** Whether that look is in effect now, which it is only while this seat looks straight down. */
  protected readonly lookingStraightDown = this.topDownLook.lookingStraightDown;
  /** The look the table in view advises, or null where it advises none. */
  protected readonly topDownAdvice = this.topDownLook.advice;
  /** Whether this seat follows the advice of the table in view rather than its own look. */
  protected readonly followsTopDownAdvice = this.topDownLook.followsAdvice;
  /** How this seat takes the advice of the table it looks at. */
  protected readonly adviceTreatment = this.topDownPreference.treatment;

  /** The table in view, whose advice the master writes here; null while there is none. */
  protected readonly tableInView = computed(() => {
    const table = this.tabletop.currentTableFields();
    return this.tableSelecter.viewTable === table ? table : null;
  });

  /** The advice of the table in view named in a line, in the reader's language; empty where it advises none. */
  protected readonly topDownAdviceSummary = computed(() => {
    const advice = this.topDownAdvice();
    return advice ? summarizeTopDownLook(advice, this.t, this.language.currentLang()) : '';
  });

  /** Takes one choice of how a table looked at from straight above is shown on this screen, or lets go of it. */
  chooseTopDown(key: TopDownLookKey, taken: boolean): void {
    this.topDownLook.choose(key, taken);
  }

  /** Chooses how this seat takes the advice of the table it looks at, remembered in this browser. */
  chooseAdviceTreatment(treatment: TopDownAdviceTreatment): void {
    this.topDownPreference.setTreatment(asTopDownAdviceTreatment(treatment) ?? DEFAULT_TOP_DOWN_ADVICE_TREATMENT);
  }

  /** Follows the advice of the table in view, until the page is opened again. */
  followTopDownAdvice(): void {
    this.topDownLook.followAdviceHere();
  }

  /** Goes back to this seat's own look on the table in view, until the table advises otherwise. */
  declineTopDownAdvice(): void {
    this.topDownLook.declineAdviceHere();
  }

  /**
   * Whether this screen carries everything a table with seats around it asks for.
   *
   * Being looked at from above is not the same as being set up as a table, so this answers for
   * the settings rather than for the view: the view is chosen just below, by name. Taking one
   * of them away afterwards leaves this unticked until the lot is asked for again.
   */
  get tabletopRecommended(): boolean {
    const now = this.settings;
    return (Object.keys(TABLETOP_MODE_SETTINGS) as TabletopDisplayKey[]).every(
      (key) => now[key] === TABLETOP_MODE_SETTINGS[key]
    );
  }
  set tabletopRecommended(wanted: boolean) {
    if (wanted) this.set(TABLETOP_MODE_SETTINGS);
    // Letting go of them is not the same as pinning the defaults: a table that carries its own
    // value for one of these would never be heard again if this screen wrote over it.
    else this.display.forgetOnly(TABLETOP_MODE_KEYS);
    // Asking for the tabletop is asking to look down on it; letting go of the settings is not
    // asking to stand back up, since a reader may well want to go on looking down.
    if (wanted) this.viewMode.choose('flat');
  }

  /** The view the table asks for, which is the table's to set and so the master's to change. */
  get tableRecommendsFlat(): boolean {
    this.objectChange.versionOf(this.tableSelecter.identifier)();
    const table = this.tableSelecter.viewTable;
    if (table) this.objectChange.fieldsVersionOf(table.identifier)();
    return table?.mode2d ?? false;
  }
  set tableRecommendsFlat(value: boolean) {
    const table = this.tableSelecter.viewTable;
    if (!this.isEditable() || !table) return;
    table.mode2d = value;
    triggerUpdateGameObject(table.toContext());
  }

  /**
   * How a piece says which way it is facing, which the room rules and the room answers for.
   *
   * Straight down on a table the art gives nothing away, so it belongs beside the rest of what
   * a flat table is read by even though it is the room's to set rather than this screen's.
   */
  get facingMark(): TableFacingMark {
    this.objectChange.versionOf('Config')();
    this.objectChange.versionOf(this.tableSelecter.identifier)();
    const table = this.tableSelecter.viewTable;
    if (table) this.objectChange.fieldsVersionOf(table.identifier)();
    return asTableFacingMark(this.roomRules.rulesFor(table).facingMark);
  }
  set facingMark(value: TableFacingMark) {
    if (!this.isEditable()) return;
    const config = Config.instance;
    config.facingMark = asTableFacingMark(value);
  }

  /**
   * Whether cut-ins are repeated towards readers on other sides of the screen, and towards which
   * sides.
   *
   * Like the other display settings here, a change applies to this screen alone and is remembered
   * in this browser; until then the table's own value holds.
   */
  get cutInMultiDirectionMode(): CutInMultiDirectionMode {
    return this.settings.cutInMultiDirectionMode;
  }
  set cutInMultiDirectionMode(value: CutInMultiDirectionMode) {
    this.set({ cutInMultiDirectionMode: asCutInMultiDirectionMode(value) });
  }

  private get settings(): TabletopDisplaySettings {
    this.objectChange.versionOf('Config')();
    this.objectChange.versionOf(this.tableSelecter.identifier)();
    const table = this.tableSelecter.viewTable;
    if (table) this.objectChange.fieldsVersionOf(table.identifier)();
    return this.display.settingsNow();
  }

  private set(patch: Partial<TabletopDisplaySettings>): void {
    this.display.set(patch);
  }

  /**
   * Back to the table for everything this screen was told about a table seen from above, and back to
   * the plain look and asking about the table's advice.
   */
  forgetOwnDisplay(): void {
    this.display.forget();
    this.topDownPreference.forget();
  }

  /** Whether the flat table is drawn without perspective; a change applies to this screen alone. */
  get orthographicProjection(): boolean {
    return this.settings.orthographicProjection;
  }
  set orthographicProjection(value: boolean) {
    this.set({ orthographicProjection: value });
  }

  /**
   * Where a piece's hover detail appears on the 2D table, beside the piece or at the screen edges;
   * a change applies to this screen alone.
   */
  get hoverDetailPlacement(): HoverDetailPlacement {
    return this.settings.hoverDetailPlacement;
  }
  set hoverDetailPlacement(value: HoverDetailPlacement) {
    this.set({ hoverDetailPlacement: asHoverDetailPlacement(value) });
  }

  /**
   * Whether windows carry the button that turns them a quarter at a time; a change applies to this
   * screen alone.
   */
  get panelRotationEnabled(): boolean {
    return this.settings.panelRotationEnabled;
  }
  set panelRotationEnabled(value: boolean) {
    this.set({ panelRotationEnabled: value });
  }

  protected readonly menuStyles = TABLETOP_MENU_STYLES;

  /** Which menu a right-click on the table opens; a change applies to this screen alone. */
  get tabletopMenuStyle(): TabletopMenuStyle {
    return this.settings.tabletopMenuStyle;
  }
  set tabletopMenuStyle(value: TabletopMenuStyle) {
    this.set({ tabletopMenuStyle: value });
  }

  /** How fast the ring menu turns, in degrees a second; a change applies to this screen alone. */
  get radialMenuRotationSpeed(): number {
    return this.settings.radialMenuRotationSpeed;
  }
  set radialMenuRotationSpeed(value: number) {
    this.set({ radialMenuRotationSpeed: Number(value) });
  }

  /**
   * Whether piece names curve and orbit round the pieces on the 2D table; a change applies to this
   * screen alone.
   */
  get multiAngleEnabled(): boolean {
    return this.settings.multiAngleEnabled;
  }
  set multiAngleEnabled(value: boolean) {
    this.set({ multiAngleEnabled: value });
  }

  /**
   * Whether up to four resources and buffs orbit a piece along with its name; a change applies to
   * this screen alone.
   */
  get multiAngleResourceBuffEnabled(): boolean {
    return this.settings.multiAngleResourceBuffEnabled;
  }
  set multiAngleResourceBuffEnabled(value: boolean) {
    this.set({ multiAngleResourceBuffEnabled: value });
  }

  /**
   * The text size shared by the 2D menus, the piece labels and the edge ticker; a change applies to
   * this screen alone.
   */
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
   * motion and to five seconds otherwise. It applies to this screen alone.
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

  /** How many seconds orbiting names take for one lap; a change applies to this screen alone. */
  get multiAngleRevolutionSeconds(): number {
    return this.settings.multiAngleRevolutionSeconds;
  }
  set multiAngleRevolutionSeconds(value: number) {
    this.set({ multiAngleRevolutionSeconds: Number(value) });
  }

  /**
   * How many seconds orbiting names rest after each quarter turn; a change applies to this screen
   * alone.
   */
  get multiAnglePauseSeconds(): number {
    return this.settings.multiAnglePauseSeconds;
  }
  set multiAnglePauseSeconds(value: number) {
    this.set({ multiAnglePauseSeconds: Number(value) });
  }

  /**
   * How many seconds a piece takes for one lap when the piece turns on its own; a change applies to
   * this screen alone.
   */
  get multiAnglePieceRevolutionSeconds(): number {
    return this.settings.multiAnglePieceRevolutionSeconds;
  }
  set multiAnglePieceRevolutionSeconds(value: number) {
    this.set({ multiAnglePieceRevolutionSeconds: Number(value) });
  }

  /** Whether chat lines sent to the ticker run along the edge of the flat table on this screen. */
  get tickerEnabled(): boolean {
    return this.settings.multiAngleTickerEnabled;
  }
  set tickerEnabled(value: boolean) {
    this.set({ multiAngleTickerEnabled: value });
  }

  /**
   * How fast the edge ticker scrolls, in pixels a second; a change applies to this screen alone.
   */
  get tickerPixelsPerSecond(): number {
    return this.settings.multiAngleTickerPixelsPerSecond;
  }
  set tickerPixelsPerSecond(value: number) {
    this.set({ multiAngleTickerPixelsPerSecond: Number(value) });
  }

  /**
   * How wide one square is meant to measure on the glass in millimetres, for a screen laid flat
   * under miniatures; writes are clamped and apply to this screen alone.
   */
  get cellMm(): number {
    return this.settings.cellMm;
  }
  set cellMm(value: number) {
    this.set({ cellMm: clampCellMm(Number(value)) });
  }

  /** What a square comes to on this screen, read at a glance rather than worked out. */
  readonly cellSummary = computed(() => {
    const mm = this.cellMm;
    this.objectChange.versionOf('Config')();
    this.objectChange.versionOf(this.tableSelecter.identifier)();
    const table = this.tableSelecter.viewTable;
    if (table) this.objectChange.fieldsVersionOf(table.identifier)();
    const rules = this.roomRules.rulesFor(table);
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

  /**
   * Whether the table view refuses to be panned, zoomed or turned on this client; it is neither
   * shared nor remembered.
   */
  get viewLocked(): boolean {
    return this.viewLock.locked();
  }
  set viewLocked(value: boolean) {
    this.viewLock.set(value);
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
