import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ImageService } from '@axe/application/storage/image.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { BoardSwitchService } from '@axe/application/tabletop/board-switch.service';
import { DoorService } from '@axe/application/tabletop/door.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ButtonGuideService } from '@axe/application/ui/button-guide.service';
import { transientSignal } from '@axe/application/ui/transient-signal';
import { imageFileEqual } from '@axe/core/storage/image-file';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { BoardSwitch, switchesOf } from '@axe/domain/tabletop/board-switch/board-switch';
import { WHOLE_SWITCH_FACE } from '@axe/domain/tabletop/board-switch/switch-face';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { surfaceOf } from '@axe/domain/tabletop/tabletop-object';
import { DoorStyle, Terrain } from '@axe/domain/tabletop/terrain';
import { BlockFaceService } from '@axe/features/tabletop/board-switch/block-face.service';
import { SWITCH_NOTICE_MS, SwitchNoticeService } from '@axe/features/tabletop/board-switch/switch-notice.service';
import { SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';
import { TerrainMenuService } from '@axe/features/tabletop/terrain/terrain-menu.service';
import { AltitudeGuideComponent, altitudeGuideOf } from '@axe/ui/components/altitude-guide/altitude-guide.component';
import { MovableOption } from '@axe/ui/directives/movable.directive';
import { MovableDirective } from '@axe/ui/directives/movable.directive';
import { ReloadNoticeDirective } from '@axe/ui/directives/reload-notice.directive';
import { RotableOption } from '@axe/ui/directives/rotable.directive';
import { RotableDirective } from '@axe/ui/directives/rotable.directive';
import { SelectableDirective } from '@axe/ui/directives/selectable.directive';
import { HudPlaceDirective } from '@axe/ui/tabletop/hud-place.directive';
import { setupInputHandler, setupMovableRotableForPiece } from '@axe/ui/tabletop/setup-tabletop-piece';
import type { TurnStand } from '@axe/ui/tabletop/turn-frame/turn-frame.component';
import { TurnFrameComponent } from '@axe/ui/tabletop/turn-frame/turn-frame.component';

/** How far a pointer may wander between pressing a switch and letting go, and still press it. */
const PRESS_SLOP_PX = 6;

@Component({
  selector: 'terrain',
  templateUrl: './terrain.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReloadNoticeDirective,
    TurnFrameComponent,
    AltitudeGuideComponent,
    HudPlaceDirective,
    MovableDirective,
    RotableDirective,
    SelectableDirective,
  ],
  host: {
    class: 'block',
    '[style.display]': "isShown() ? null : 'none'",
    '[attr.data-object-id]': 'terrain().identifier',
    '[attr.data-door]': "isDoor() ? (isDoorOpen() ? 'open' : 'closed') : null",
    '(dragstart)': 'onDragstart($event)',
    '(contextmenu)': 'onContextMenu($event)',
  },
})
export class TerrainComponent {
  private readonly imageService = inject(ImageService);
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  protected readonly tabletopService = inject(TabletopService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly doors = inject(DoorService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly terrainMenu = inject(TerrainMenuService);
  private readonly switchPresses = inject(SwitchPressService);
  private readonly switches = inject(BoardSwitchService);
  private readonly notices = inject(SwitchNoticeService);
  private readonly blockFaces = inject(BlockFaceService);
  private readonly t = inject(TRANSLATE_FN);
  /** Whether every button on the screen is saying what it is, switches on the table among them. */
  protected readonly guide = inject(ButtonGuideService);
  private readonly pieces = inject(TablePiecesService);
  /**
   * Where the block stands for the frame that turns it: its foot on the face it rests on, at its base,
   * or at the face for one sunk into it, turned about its middle.
   */
  protected readonly turnStand = computed<TurnStand>(() => {
    this.terrainVersion();
    const foot = this.pieces.footOf(this.terrain());
    const width = this.width() * this.gridSize;
    const depth = this.depth() * this.gridSize;
    return {
      surface: foot.surface,
      height: foot.height + Math.max(0, this.altitude()) * this.gridSize,
      foot: {
        left: foot.x,
        top: foot.y,
        width,
        depth,
        pivot: { x: foot.x + width / 2, y: foot.y + depth / 2 },
        rotateDeg: this.terrain().rotate,
      },
    };
  });

  constructor() {
    setupMovableRotableForPiece(this, {
      target: this.terrain,
      collideLayers: ['terrain'],
      footprint: () => ({ width: this.width() * this.gridSize, height: this.depth() * this.gridSize }),
      turnsAbout: (terrain) => {
        const foot = this.pieces.footOf(terrain);
        return {
          ...foot,
          x: foot.x + (this.width() * this.gridSize) / 2,
          y: foot.y + (this.depth() * this.gridSize) / 2,
          height: this.turnStand().height,
        };
      },
    });
  }

  private readonly inputRef = setupInputHandler({
    elementRef: this.elementRef,
    destroyRef: this.destroyRef,
    onStart: (e) => this.onInputStart(e),
  });

  private get input() {
    return this.inputRef.current;
  }

  readonly terrain = input.required<Terrain>();

  private readonly terrainVersion = computed(() => this.objectChange.versionOf(this.terrain().identifier)());

  readonly isLocked = computed(() => {
    this.terrainVersion();
    return this.terrain().isLocked;
  });
  readonly hasWall = computed(() => {
    this.terrainVersion();
    return this.terrain().hasWall;
  });

  readonly wallImage = computed(
    () => {
      this.objectChange.fileVersion();
      this.terrainVersion();
      return this.imageService.getSkeletonOr(this.terrain().wallImage);
    },
    { equal: imageFileEqual() }
  );

  readonly height = computed(() => {
    this.terrainVersion();
    return Math.max(0, this.terrain().height);
  });
  readonly width = computed(() => {
    this.terrainVersion();
    return Math.max(0, this.terrain().width);
  });
  readonly depth = computed(() => {
    this.terrainVersion();
    return Math.max(0, this.terrain().depth);
  });
  readonly altitude = computed(() => {
    this.terrainVersion();
    return this.terrain().altitude;
  });

  readonly doorStyle = computed(() => {
    this.terrainVersion();
    return this.terrain().doorStyle;
  });
  readonly isDoor = computed(() => this.doorStyle() !== DoorStyle.NONE);
  readonly isDoorOpen = computed(() => {
    this.terrainVersion();
    return this.terrain().isDoorOpen;
  });

  /**
   * The switches hung under the block that the master has not retired, the one on the whole block
   * first and then those on its faces.
   *
   * Handed on afresh whenever a switch changes, although they are the same switches: what is written
   * over the block reads what a switch says, and would otherwise go on reading what it said first.
   */
  private readonly activeSwitches = computed(
    () => {
      this.terrainVersion();
      this.objectChange.collectionOf(BoardSwitch.aliasName)();
      const held = switchesOf(this.terrain()).filter((each) => {
        this.objectChange.versionOf(each.identifier)();
        return !each.retired;
      });
      return [
        ...held.filter((each) => each.faceName === WHOLE_SWITCH_FACE),
        ...held.filter((each) => each.faceName !== WHOLE_SWITCH_FACE),
      ];
    },
    { equal: () => false }
  );

  /** Whether a click on the block presses a switch, which only a block locked in place does. */
  protected readonly pressable = computed(() => {
    this.activeSwitches();
    this.isLocked();
    return this.terrain().isPressable;
  });

  /**
   * What is written over the block for its switch, or nothing: the one on the whole block, else the
   * first on a face.
   *
   * Shown to the master whether the block is locked or not, since the master is the one setting
   * it up, and to everyone else only once it can be pressed. Not to a master shown the marks of the
   * switches, which say the same of the whole block and of every face.
   */
  protected readonly switchLabel = computed(() => {
    const held = this.activeSwitches()[0];
    if (!held || this.switches.marksShown() || (!this.pressable() && !this.switches.canEdit())) return '';
    return this.switches.labelOf(held);
  });

  /** Why the last press on the block came to nothing, shown over it for a moment. */
  protected readonly switchNotice = transientSignal('', SWITCH_NOTICE_MS);

  private pressedFrom: { x: number; y: number } | null = null;

  protected notePress(event: PointerEvent): void {
    this.pressedFrom = { x: event.clientX, y: event.clientY };
  }

  /**
   * A click on the block: the switch on the face it lands on, else the one on the whole block, where
   * it has one it can be pressed by, else its door.
   *
   * A click that ends somewhere other than where the press began is the end of turning the table
   * rather than a press, since a locked block hands a drag on to the table.
   */
  protected onBlockClick(event: MouseEvent): void {
    const terrain = this.terrain();
    const held = this.pressable()
      ? terrain.pressedSwitchOn(this.blockFaces.faceAt(terrain, event.pageX, event.pageY))
      : null;
    if (!held) {
      this.onDoorClick(event);
      return;
    }
    const from = this.pressedFrom;
    this.pressedFrom = null;
    if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > PRESS_SLOP_PX) return;
    void this.pressSwitch(held);
  }

  private async pressSwitch(held: BoardSwitch): Promise<void> {
    const outcome = await this.switchPresses.press(held);
    if (outcome === 'pressed' || outcome === 'busy') return;
    this.switchNotice.show(this.switchPresses.refusalWords(outcome, held));
  }

  /**
   * Whether this seat's hand reaches the block as a door, as `DoorService.reaches` says: a guest none.
   * A locked one is reached too, so that a click on it is told it is locked.
   */
  protected readonly reachesDoor = computed(() => {
    this.terrainVersion();
    return this.doors.reaches(this.terrain());
  });

  /** Whether a press on the top of the block goes through it: one locked in place that is no door to open nor switch to press. */
  protected readonly isInert = computed(() => this.isLocked() && !this.reachesDoor() && !this.pressable());

  /**
   * Opens the door or shuts it, where this seat may, unless the click ends a drag. A door the hand finds
   * locked says so beside the pointer for a moment.
   */
  protected onDoorClick(event: MouseEvent): void {
    if (this.pointerDeviceService.isDragging) return;
    const terrain = this.terrain();
    if (this.doors.toggle(terrain) || this.doors.refusalOf(terrain) !== 'locked') return;
    this.notices.show(this.t('feature.tabletop.contextMenu.doorLocked'), event.clientX, event.clientY);
  }

  readonly isSlope = computed(() => {
    this.terrainVersion();
    return this.terrain().isSlope;
  });
  readonly isAltitudeIndicate = computed(() => {
    this.terrainVersion();
    return this.terrain().isAltitudeIndicate;
  });

  readonly onWall = computed(() => {
    this.terrainVersion();
    return surfaceOf(this.terrain()) !== 'floor';
  });

  /** The size of one table cell, in pixels. */
  get gridSize(): number {
    return this.tabletopService.gridSize();
  }

  readonly isWallExist = computed(
    () => !!(this.hasWall() && this.wallImage() && this.wallImage().url && this.wallImage().url.length > 0)
  );

  /**
   * How high the guide to the block's height reaches, in cells: up to its foot, or to its top where
   * it has no wall to stand on, and down to the top of a block sunk under the face.
   */
  readonly terrainAltitude = computed(() => {
    let ret = this.altitude();
    if (this.altitude() < 0 || (!this.isSlope() && !this.isWallExist())) ret += this.height();
    return ret;
  });

  /**
   * The guide to how high the block floats, from the middle of it: down from its foot to the face
   * under it, or from the face down to the top of one sunk under it. Nothing for a block on a wall,
   * one that stands through the face, one within half a cell of it, or one set not to show it.
   */
  protected readonly altitudeGuide = computed(() => {
    if (this.onWall() || !this.isAltitudeIndicate()) return null;
    const through = (this.isSlope() || this.isWallExist()) && -this.height() < this.altitude() && this.altitude() < 0;
    if (through) return null;
    const foot = this.pieces.footOf(this.terrain());
    const middle = {
      ...foot,
      x: foot.x + (this.width() * this.gridSize) / 2,
      y: foot.y + (this.depth() * this.gridSize) / 2,
    };
    return altitudeGuideOf(middle, this.terrainAltitude(), this.gridSize);
  });

  readonly movableOption = signal<MovableOption>({});
  readonly rotableOption = signal<RotableOption>({});

  private readonly gridType = this.tabletopService.gridType;

  /** Whether the block stands on the hexes of a hex table, which it is turned by a ring round. */
  readonly isHex = computed(() => isHexGrid(this.gridType()) && Math.min(this.width(), this.depth()) >= 1);

  /**
   * Whether this seat is shown the block (see `TablePiecesService.isBlockShown`). One it is not shown,
   * glass or a block the fog lies over whole, has nothing of it on the screen for this seat: nothing to
   * take hold of, turn, press or read over it.
   */
  readonly isShown = computed(() => {
    this.terrainVersion();
    return this.pieces.isBlockShown(this.terrain());
  });

  /** Stops the browser starting a native drag on the terrain. */
  onDragstart(e: DragEvent) {
    e.stopPropagation();
    e.preventDefault();
  }

  /** Cancels the input handler's gesture as soon as a press starts. */
  onInputStart(_e: MouseEvent | TouchEvent) {
    this.input?.cancel();
  }

  /**
   * Opens the terrain's right-click menu, or the menu for the whole selection when the terrain is
   * part of one.
   */
  onContextMenu(e: Event) {
    e.stopPropagation();
    e.preventDefault();
    this.terrainMenu.open(this.terrain());
  }

  /** Plays the block pick-up sound when a drag or turn of the terrain starts. */
  onMove() {
    SoundEffect.play(PresetSound.blockPick);
  }

  /** Plays the block put-down sound when a drag or turn of the terrain ends. */
  onMoved() {
    SoundEffect.play(PresetSound.blockPut);
  }
}
