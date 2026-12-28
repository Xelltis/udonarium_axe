import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { BOARD_SWITCH_MENU } from '@axe/application/tabletop/board-switch-menu';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { PanelOption, PanelService } from '@axe/application/ui/panel.service';
import { PieceContextMenuService } from '@axe/application/ui/piece-context-menu.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { panelOptionAt, type PointerPanelBox } from '@axe/application/ui/sheet-panel';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { fileUntaggedImage } from '@axe/domain/media/image-tagging';
import { LIGHT_IMAGE_TAG, LIGHT_SKIN_ASSET_URLS, LightSkinId } from '@axe/domain/media/light-skins';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { buildLightSourceContextMenuModel } from '@axe/features/tabletop/light-source/light-source-context-menu';
import { loadFileSelecter } from '@axe/ui/components/file-selecter/file-selecter-loader';
import { MovableDirective, MovableOption } from '@axe/ui/directives/movable.directive';
import { RotableDirective, RotableOption } from '@axe/ui/directives/rotable.directive';
import { SelectableDirective } from '@axe/ui/directives/selectable.directive';
import { TooltipDirective } from '@axe/ui/directives/tooltip.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { HoverGrace } from '@axe/ui/tabletop/hover-grace';
import { HudPlaceDirective } from '@axe/ui/tabletop/hud-place.directive';
import { pictureForCanvas } from '@axe/ui/tabletop/picture-for-canvas';
import { setupMovableRotableForPiece } from '@axe/ui/tabletop/setup-tabletop-piece';

/** The settings panel of a light, opened by the pointer. */
const SETTINGS_PANEL: PointerPanelBox = { width: 360, height: 420, reachLeft: 200, reachUp: 150 };

@Component({
  selector: 'light-source',
  templateUrl: './light-source.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HudPlaceDirective, MovableDirective, RotableDirective, SelectableDirective, TooltipDirective, SafePipe],
  host: {
    '[style.display]': "isHiddenByFog() ? 'none' : null",
    '[attr.data-object-id]': 'lightSource().identifier',
    class: 'block',
    '(dragstart)': 'onDragstart($event)',
    '(contextmenu)': 'onContextMenu($event)',
  },
})
export class LightSourceComponent {
  private readonly pieceContextMenu = inject(PieceContextMenuService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly objectStore = inject(ObjectStore);
  private readonly imageStorage = inject(ImageStorage);
  private readonly modalService = inject(ModalService);
  private readonly panelService = inject(PanelService);
  private readonly tabletopService = inject(TabletopService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly visionService = inject(VisionService);
  private readonly names = inject(PieceNameService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly translateFn = inject(TRANSLATE_FN);
  private readonly switchMenus = inject(BOARD_SWITCH_MENU);
  private readonly viewport = inject(ViewportService);
  private readonly selection = inject(SelectionSignalService);
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Whether the pointer is over the light or has only just left it. */
  protected readonly hover = new HoverGrace(() => this.elementRef.nativeElement);

  /**
   * Whether the cone's handle is out, and so takes a press, a handle not out letting a press through
   * to what is seen where it would stand: where the main pointer can hover, while it is over the light
   * and a moment after it leaves, for it to reach the handle on the floor below; and for the light a
   * finger last pressed, or, where it cannot hover and so brings nothing out by passing over a light,
   * the light last pressed by anything.
   */
  protected readonly handleOut = computed(() => {
    const id = this.lightSource().identifier;
    const canHover = this.viewport.canHover();
    const chosen = this.selection.touchedObject() === id || (!canHover && this.selection.pressedObject() === id);
    return (canHover && this.hover.over()) || chosen;
  });

  readonly isHiddenByFog = computed(() => {
    const piece = this.lightSource();
    if (!piece) return false;
    this.objectChange.versionOf(piece.identifier)();
    return this.visionService.isPieceHiddenByFog(piece, 1);
  });

  readonly lightSource = input.required<LightSource>();
  readonly movableOption = signal<MovableOption>({});
  readonly rotableOption = signal<RotableOption>({});

  private readonly pieces = inject(TablePiecesService);
  /** What marks the light, drawn here out of sight for the table's canvas to draw a picture of. */
  private readonly mark = viewChild<ElementRef<HTMLElement>>('mark');

  constructor() {
    this.destroyRef.onDestroy(() => this.hover.dispose());
    setupMovableRotableForPiece(this, {
      target: this.lightSource,
      footprint: () => ({ width: this.gridSize, height: this.gridSize }),
      turnsAbout: () => this.turnPoint(),
    });
    pictureForCanvas({
      identifier: () => this.lightSource().identifier,
      element: () => this.mark()?.nativeElement,
      pictured: () => true,
      follows: () => {
        this.skinUrl();
        this.iconColor();
      },
    });
    this.objectChange.onObjectChangedFor(
      () => {
        const id = this.lightSource().followingCharacterIdentifier;
        return id ? [id] : [];
      },
      () => this.lightSource().following(this.gridSize),
      this.destroyRef
    );
  }

  /** The size of one grid cell on the current table in pixels, which the light's icon is drawn at. */
  get gridSize(): number {
    return this.tabletopService.gridSize();
  }

  readonly isLock = computed(() => {
    const light = this.lightSource();
    this.objectChange.versionOf(light.identifier)();
    return light.isLock;
  });

  readonly enabled = computed(() => {
    const light = this.lightSource();
    this.objectChange.versionOf(light.identifier)();
    return light.lightEnabled;
  });

  readonly iconColor = computed(() => {
    const light = this.lightSource();
    this.objectChange.versionOf(light.identifier)();
    return light.lightColor;
  });

  /** The picture standing in for the light, if it has been given one. */
  readonly skinUrl = computed(() => {
    const light = this.lightSource();
    this.objectChange.versionOf(light.identifier)();
    return light.imageFile.url;
  });

  /** Lets the reader pick the light's picture from the room's. */
  private async chooseSkinPicture(light: LightSource): Promise<void> {
    const identifier = await this.modalService.openLazy<string>(loadFileSelecter, { isAllowedEmpty: true });
    if (identifier) this.setSkin(light, identifier);
  }

  private applySkin(light: LightSource, skin: LightSkinId | 'library' | 'none'): void {
    if (skin === 'library') {
      void this.chooseSkinPicture(light);
      return;
    }
    if (skin === 'none') {
      this.setSkin(light, '');
      return;
    }
    const url = LIGHT_SKIN_ASSET_URLS[skin];
    const existing = this.imageStorage.get(url);
    const image = existing ?? this.imageStorage.add(url);
    if (!existing) fileUntaggedImage(image.identifier, LIGHT_IMAGE_TAG);
    this.setSkin(light, image.identifier);
  }

  private setSkin(light: LightSource, identifier: string): void {
    const element = light.imageDataElement?.getFirstElementByName('imageIdentifier');
    if (!element) return;
    element.value = identifier;
    light.update();
  }

  readonly isCone = computed(() => {
    const light = this.lightSource();
    this.objectChange.versionOf(light.identifier)();
    return light.lightAngle < 360;
  });

  /** Plays the pick-up sound when the light starts being dragged or turned. */
  onMove() {
    SoundEffect.play(PresetSound.cardPick);
  }

  /** Plays the put-down sound when a drag or turn of the light ends. */
  onMoved() {
    SoundEffect.play(PresetSound.cardPut);
  }

  /** The point a light turns about over a table drawn on a canvas: the middle of its cell, on its face. */
  readonly turnPoint = computed(() => {
    const light = this.lightSource();
    this.objectChange.versionOf(light.identifier)();
    const foot = this.pieces.footOf(light);
    return { ...foot, x: foot.x + this.gridSize / 2, y: foot.y + this.gridSize / 2 };
  });

  /** Where a cone's handle stands over a table drawn on a canvas: off its point, the way it shines. */
  readonly grabPoint = computed(() => {
    const about = this.turnPoint();
    const turn = (this.lightSource().rotate * Math.PI) / 180;
    const reach = this.gridSize * 0.9;
    return { ...about, x: about.x + reach * Math.cos(turn), y: about.y + reach * Math.sin(turn) };
  });

  /** Turns the light to the angle the rotate handle reports, which aims a cone light. */
  onRotated(degree: number) {
    this.lightSource().rotate = degree;
  }

  /** Stops the browser's native drag, so only the movable directive moves the light. */
  onDragstart(e: Event) {
    e.preventDefault();
    e.stopPropagation();
  }

  /**
   * Opens the light's context menu at the pointer.
   *
   * When several pieces are selected the shared selection menu opens instead. Seen from above with
   * a radial menu style chosen, it opens as a radial menu. The follow list offers the characters
   * visible on the table that this seat may handle (`RolePermissionService.canHandle`): a light following
   * a piece answers for it as the piece does, so one made to follow a piece this seat may not handle
   * would be out of its reach from then on.
   */
  onContextMenu(e: Event) {
    e.stopPropagation();
    e.preventDefault();
    if (!this.pointerDeviceService.isAllowedToOpenContextMenu) return;

    const light = this.lightSource();
    const menuPosition = this.pointerDeviceService.pointers[0];
    if (this.pieceContextMenu.openForSelection(light, this.gridSize, menuPosition)) return;

    const characters = this.objectStore
      .getObjects(GameCharacter)
      .filter((character) => character.isVisibleOnTable && this.visionService.isTokenVisible(character))
      .filter((character) => !this.names.isKept(character) && this.rolePermission.canHandle(character))
      .map((character) => ({ identifier: character.identifier, name: character.name }));
    const menu = buildLightSourceContextMenuModel(
      light,
      this.gridSize,
      characters,
      (target) => this.openSettings(target),
      this.translateFn,
      (skin) => this.applySkin(light, skin),
      this.switchMenus.entriesFor(light)
    );
    this.pieceContextMenu.openPieceMenu(menuPosition, menu, light.name);
  }

  private openSettings(light: LightSource) {
    const coordinate = this.pointerDeviceService.pointers[0];
    const option: PanelOption = {
      title: this.translateFn('feature.light.settings.title'),
      ...panelOptionAt(coordinate, SETTINGS_PANEL),
    };
    this.panelService.openLazy(
      () => import('@axe/features/light-settings/light-settings.component').then((m) => m.LightSettingsComponent),
      { ...option, about: light },
      (component) => {
        component.target = light;
        component.advanced = true;
      }
    );
  }
}
