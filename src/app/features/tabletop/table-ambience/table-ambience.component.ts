import { NgStyle } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { BOARD_SWITCH_MENU } from '@axe/application/tabletop/board-switch-menu';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TransientPlacementService } from '@axe/application/tabletop/transient-placement.service';
import { PanelOption, PanelService } from '@axe/application/ui/panel.service';
import { PieceContextMenuService } from '@axe/application/ui/piece-context-menu.service';
import { panelOptionAt, type PointerPanelBox } from '@axe/application/ui/sheet-panel';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { quadMatrix } from '@axe/domain/tabletop/world/page-boxes';
import { buildTableAmbienceContextMenuModel } from '@axe/features/tabletop/table-ambience/table-ambience-context-menu';
import { MovableDirective, MovableOption } from '@axe/ui/directives/movable.directive';
import { SelectableDirective } from '@axe/ui/directives/selectable.directive';
import { TooltipDirective } from '@axe/ui/directives/tooltip.directive';
import { setupMovableForPiece } from '@axe/ui/tabletop/setup-tabletop-piece';

/** The settings panel of a ground ambience, opened by the pointer. */
const SETTINGS_PANEL: PointerPanelBox = { width: 340, height: 380, reachLeft: 180, reachUp: 120 };

/**
 * An area of ambience as the page has it: where it is pressed, dragged and pointed at. What it looks
 * like is drawn by the table's own scene.
 */
@Component({
  selector: 'table-ambience',
  templateUrl: './table-ambience.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgStyle, MovableDirective, SelectableDirective, TooltipDirective],
  host: {
    class: 'block',
    '[attr.data-object-id]': 'ambience().identifier',
    '(dragstart)': 'onDragstart($event)',
    '(contextmenu)': 'onContextMenu($event)',
  },
})
export class TableAmbienceComponent {
  private readonly tabletopService = inject(TabletopService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly pieceContextMenu = inject(PieceContextMenuService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly panelService = inject(PanelService);
  private readonly camera = inject(TableCameraService);
  private readonly transient = inject(TransientPlacementService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly switchMenus = inject(BOARD_SWITCH_MENU);

  readonly ambience = input.required<TableAmbience>();
  readonly movableOption = signal<MovableOption>({});

  constructor() {
    setupMovableForPiece(this, {
      target: this.ambience,
      footprint: () => ({ width: this.pixelWidth(), height: this.pixelHeight() }),
    });
  }

  /**
   * The version of the object.
   *
   * A computed that reads the version and returns the object hands back the same reference,
   * so nothing downstream hears it. The version itself is handed round and each value reads it.
   */
  private readonly version = computed<number>(() => this.objectChange.versionOf(this.ambience().identifier)());

  private area(): TableAmbience {
    this.version();
    return this.ambience();
  }

  readonly gridSize = computed<number>(() => this.tabletopService.gridSize());
  readonly isLock = computed<boolean>(() => this.area().isLock);
  readonly pixelWidth = computed<number>(() => Math.max(this.area().width, 1) * this.gridSize());
  readonly pixelHeight = computed<number>(() => Math.max(this.area().height, 1) * this.gridSize());

  /** Where the top left corner of the area is on the board now: where it is held while it is dragged. */
  private readonly topLeft = computed(() => {
    this.transient.version();
    const area = this.area();
    const held = this.transient.placementOf(area.identifier);
    return held ? { x: held.x, y: held.y } : { x: area.location.x, y: area.location.y };
  });

  /**
   * The style that lays the area flat on the screen, its corners where the table's canvas draws the
   * corners of the ground it covers. Follows the camera; null before it is set.
   */
  protected readonly laidOnScreen = computed<Record<string, string> | null>(() => {
    const screen = this.camera.screenOf();
    if (!screen) return null;
    const { x, y } = this.topLeft();
    const width = this.pixelWidth();
    const height = this.pixelHeight();
    const matrix = quadMatrix(width, height, [
      screen(x, y, 0),
      screen(x + width, y, 0),
      screen(x + width, y + height, 0),
      screen(x, y + height, 0),
    ]);
    if (!matrix) return null;
    return {
      width: width + 'px',
      height: height + 'px',
      transform: `matrix3d(${matrix.map((value) => Math.round(value * 1e6) / 1e6).join(', ')})`,
    };
  });

  protected onMove(): void {
    SoundEffect.play(PresetSound.cardPick);
  }

  protected onMoved(): void {
    SoundEffect.play(PresetSound.cardPut);
  }

  protected onDragstart(e: Event): void {
    e.preventDefault();
    e.stopPropagation();
  }

  protected onContextMenu(e: Event): void {
    e.stopPropagation();
    e.preventDefault();
    if (!this.pointerDeviceService.isAllowedToOpenContextMenu) return;

    const area = this.area();
    const menuPosition = this.pointerDeviceService.pointers[0];
    if (this.pieceContextMenu.openForSelection(area, this.gridSize(), menuPosition)) return;

    const menu = buildTableAmbienceContextMenuModel(
      area,
      this.gridSize(),
      () => this.openSettings(area),
      this.t,
      this.switchMenus.entriesFor(area)
    );
    this.pieceContextMenu.openPieceMenu(menuPosition, menu, area.name);
  }

  private openSettings(area: TableAmbience): void {
    const coordinate = this.pointerDeviceService.pointers[0];
    const option: PanelOption = {
      title: this.t('feature.ambience.settingsTitle'),
      ...panelOptionAt(coordinate, SETTINGS_PANEL),
    };
    this.panelService.openLazy(
      () =>
        import('@axe/features/tabletop/table-ambience/table-ambience-settings.component').then(
          (m) => m.TableAmbienceSettingsComponent
        ),
      { ...option, about: area },
      (component) => (component.target = area)
    );
  }
}
