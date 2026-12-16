import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { BOARD_SWITCH_MENU } from '@axe/application/tabletop/board-switch-menu';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { WhiteBoardService } from '@axe/application/tabletop/white-board.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { PanelOption, PanelService } from '@axe/application/ui/panel.service';
import { PieceContextMenuService } from '@axe/application/ui/piece-context-menu.service';
import { panelOptionAt, type PointerPanelBox } from '@axe/application/ui/sheet-panel';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PERF_DESERIALIZE_SCENE, perfCounters } from '@axe/core/util/perf-counters';
import { deserializeScene } from '@axe/domain/map-editor/serialize';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { castPlaceOf, isMastersBench } from '@axe/domain/tabletop/cast-place/cast-place';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { boardTagPictureOf } from '@axe/domain/tabletop/world/white-board-sprites';
import {
  clearToBlankTable,
  mayPutAwayTutorial,
  putAwayTutorial,
} from '@axe/features/tabletop/tutorial/put-away-tutorial';
import { AnimatedImageService } from '@axe/features/tabletop/white-board/animated-image.service';
import { buildWhiteBoardContextMenu } from '@axe/features/tabletop/white-board/white-board-context-menu';
import { LivePicture, livePicturesOf } from '@axe/features/tabletop/white-board/white-board-live-pictures';
import { MovableDirective, MovableOption } from '@axe/ui/directives/movable.directive';
import { ReloadNoticeDirective } from '@axe/ui/directives/reload-notice.directive';
import { RotableDirective, RotableOption } from '@axe/ui/directives/rotable.directive';
import { SelectableDirective } from '@axe/ui/directives/selectable.directive';
import { TooltipDirective } from '@axe/ui/directives/tooltip.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { HudPlaceDirective } from '@axe/ui/tabletop/hud-place.directive';
import { pictureForCanvas } from '@axe/ui/tabletop/picture-for-canvas';
import { setupMovableRotableForPiece } from '@axe/ui/tabletop/setup-tabletop-piece';
import type { TurnStand } from '@axe/ui/tabletop/turn-frame/turn-frame.component';
import { TurnFrameComponent } from '@axe/ui/tabletop/turn-frame/turn-frame.component';

/** How large the settings of a place for characters open. */
const CAST_PLACE_PANEL: PointerPanelBox = { width: 380, height: 400, reachLeft: 190, reachUp: 400 };

@Component({
  selector: 'white-board',
  templateUrl: './white-board.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReloadNoticeDirective,
    TurnFrameComponent,
    NgTemplateOutlet,
    HudPlaceDirective,
    MovableDirective,
    RotableDirective,
    SelectableDirective,
    TooltipDirective,
    SafePipe,
  ],
  host: {
    class: 'block',
    '(contextmenu)': 'onContextMenu($event)',
  },
})
export class WhiteBoardComponent {
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly pieceContextMenu = inject(PieceContextMenuService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly tabletopService = inject(TabletopService);
  private readonly boards = inject(WhiteBoardService);
  private readonly objectStore = inject(ObjectStore);
  private readonly panelService = inject(PanelService);
  private readonly saveDataService = inject(SaveDataService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly translateFn = inject(TRANSLATE_FN);
  private readonly language = inject(LanguageService);
  private readonly switchMenus = inject(BOARD_SWITCH_MENU);
  private readonly animatedImage = inject(AnimatedImageService);
  private readonly imageStorage = inject(ImageStorage);

  readonly whiteBoard = input.required<WhiteBoard>();
  readonly movableOption = signal<MovableOption>({});
  readonly rotableOption = signal<RotableOption>({});

  /**
   * What the board wears, laid out here for the table's canvas to draw the board from a picture of
   * it: left clear, still taking the presses where the canvas draws it.
   */
  private readonly face = viewChild<ElementRef<HTMLElement>>('face');
  /** The tag naming a place for characters, laid out here for the canvas to draw it from a picture of it. */
  private readonly tag = viewChild<ElementRef<HTMLElement>>('tag');
  private readonly pieces = inject(TablePiecesService);
  /**
   * Where the board stands for the frame that turns it, about the middle of its foot: round all it
   * covers of the face it stands on, which is the whole of it lying flat and only its foot standing up.
   */
  protected readonly turnStand = computed<TurnStand>(() => {
    const board = this.version();
    const foot = this.pieces.footOf(board);
    const width = board.width * this.gridSize;
    const height = board.height * this.gridSize;
    const depth = Math.max(0, height * Math.cos((board.pitch * Math.PI) / 180));
    const footY = foot.y + height;
    return {
      surface: foot.surface,
      height: foot.height,
      foot: {
        left: foot.x,
        top: footY - depth,
        width,
        depth,
        pivot: { x: foot.x + width / 2, y: footY },
        rotateDeg: board.rotate,
      },
    };
  });

  constructor() {
    setupMovableRotableForPiece(this, {
      target: this.whiteBoard,
      footprint: () => ({ width: this.widthPx(), height: this.heightPx() }),
      turnsAbout: (board) => {
        const foot = this.pieces.footOf(board);
        return { ...foot, x: foot.x + this.widthPx() / 2, y: foot.y + this.heightPx() };
      },
    });
    pictureForCanvas({
      identifier: () => this.whiteBoard().identifier,
      element: () => this.face()?.nativeElement,
      pictured: () => true,
      follows: () => {
        this.widthPx();
        this.heightPx();
        this.opacity();
        this.color();
        this.imageUrl();
        this.castPlace();
      },
    });
    pictureForCanvas({
      identifier: () => boardTagPictureOf(this.whiteBoard().identifier),
      element: () => this.tag()?.nativeElement,
      pictured: () => this.castPlace() !== null,
      follows: () => {
        this.tagText();
        this.color();
      },
    });
  }

  /** The table's grid cell size in pixels, which the board's width and height are counted in. */
  get gridSize(): number {
    return this.tabletopService.gridSize();
  }

  /**
   * Reads the version, then hands back the board.
   *
   * It is the same board every time, so under the default equality a new version never
   * reaches anything that reads this. The picture a board wears arrives after the name of it does,
   * so the bytes landing (`fileVersion`) moves the view as well; without it a board would stay blank
   * for everybody else until it is dragged.
   */
  private readonly version = computed(
    () => {
      const board = this.whiteBoard();
      this.objectChange.versionOf(board.identifier)();
      this.objectChange.fileVersion();
      return board;
    },
    { equal: () => false }
  );

  readonly isLock = computed(() => this.version().isLock);
  readonly widthPx = computed(() => this.version().width * this.gridSize);
  readonly heightPx = computed(() => this.version().height * this.gridSize);
  readonly opacity = computed(() => this.version().opacity);
  readonly color = computed(() => this.version().color);

  readonly imageUrl = computed(() => this.version().imageFile.url);

  /** What the board is set out for, a bench or a stage for characters, or null for a board like any other. */
  protected readonly castPlace = computed(() => castPlaceOf(this.version()));
  /** What the tag of a place for characters says: its name, and that only the master sees it where it is so. */
  protected readonly tagText = computed(() => {
    this.language.currentLang();
    const board = this.version();
    return isMastersBench(board) ? this.translateFn('feature.castPlace.mastersOnly', { name: board.name }) : board.name;
  });
  /** One cell of the place, across and down, which its face is ruled in. */
  protected readonly ruleSize = computed(() => {
    this.version();
    return `${this.gridSize}px ${this.gridSize}px`;
  });
  /**
   * The board the detail at the pointer tells of, or null for a place for characters with nothing drawn
   * on it, whose face enlarged would be a plain colour.
   */
  protected readonly detailed = computed(() =>
    this.castPlace() !== null && this.imageUrl().length < 1 ? null : this.version()
  );

  /**
   * The drawings on the board that move, which the flat picture it wears cannot show.
   *
   * They are hung over the picture in the place the paint would have put them, so a board
   * with a moving picture on it looks the same and moves as well.
   */
  private readonly sceneText = computed(() => this.version().scene);

  private readonly scene = computed(() => {
    perfCounters.bump(PERF_DESERIALIZE_SCENE);
    return deserializeScene(this.sceneText());
  });

  readonly livePictures = computed<(LivePicture & { url: string })[]>(() => {
    this.version();
    return livePicturesOf(this.scene(), this.widthPx(), this.heightPx(), (identifier) =>
      this.animatedImage.isAnimated(identifier)
    )
      .map((picture) => ({ ...picture, url: this.imageStorage.get(picture.imageIdentifier)?.url ?? '' }))
      .filter((picture) => picture.url.length > 0);
  });

  /** Plays the pick-up sound when a drag or a turn of the board begins. */
  onMove(): void {
    SoundEffect.play(PresetSound.cardPick);
  }

  /** Plays the put-down sound when a drag or a turn of the board ends. */
  onMoved(): void {
    SoundEffect.play(PresetSound.cardPut);
  }

  /** Writes the angle the board has been turned to onto the synced board. */
  onRotated(degree: number): void {
    this.whiteBoard().rotate = degree;
  }

  /**
   * Opens the board's right-click menu at the pointer.
   *
   * When several pieces are selected, the menu for the selection opens instead.
   */
  onContextMenu(e: Event): void {
    e.stopPropagation();
    e.preventDefault();
    if (!this.pointerDeviceService.isAllowedToOpenContextMenu) return;

    const board = this.whiteBoard();
    const position = this.pointerDeviceService.pointers[0];
    if (this.pieceContextMenu.openForSelection(board, this.gridSize, position)) return;

    const reach = {
      takesOff: castPlaceOf(board) === null && this.boards.takenOffBy(board).length > 0,
      takesDown: this.boards.mayTakeDown(board),
      putsAwayTutorial: mayPutAwayTutorial(this.boards, this.objectStore),
      switchEntries: this.switchMenus.entriesFor(board),
    };
    const menu = buildWhiteBoardContextMenu(board, reach, this.translateFn, {
      onDraw: (target) => this.openDrawing(target),
      onCastPlace: (target) => this.openCastPlace(target),
      onDetachAll: (target) => this.detachAll(target),
      onCopy: (target) => this.copy(target),
      onSave: (target) => void this.save(target),
      onDelete: (target) => this.remove(target),
      onPutAwayTutorial: () => {
        putAwayTutorial(this.boards, this.objectStore);
        SoundEffect.play(PresetSound.sweep);
      },
      onClearToBlankTable: () => {
        clearToBlankTable(this.boards, this.objectStore);
        SoundEffect.play(PresetSound.sweep);
      },
    });
    this.contextMenuService.open(position, menu, board.name);
  }

  /** Everything on the board goes back to the table, keeping the place it appears to be in. */
  detachAll(board: WhiteBoard): void {
    this.boards.clear(board);
    SoundEffect.play(PresetSound.cardPut);
  }

  private copy(board: WhiteBoard): void {
    const clone = this.objectStore.get<WhiteBoard>(board.identifier)?.clone();
    if (!clone) return;
    clone.location.x += this.gridSize;
    clone.location.y += this.gridSize;
    clone.isLock = false;
    if (board.parent) board.parent.appendChild(clone);
    clone.update();
    SoundEffect.play(PresetSound.cardPut);
  }

  /**
   * The board on its own, drawing and all, as a file that can be carried to another room.
   *
   * What is standing on the board is not part of it: those are the room's pieces, which
   * happen to be resting there, and each is saved on its own if it is wanted.
   */
  private async save(board: WhiteBoard): Promise<void> {
    await this.saveDataService.saveGameObjectAsync(board, `whiteboard_${board.name}`);
  }

  private remove(board: WhiteBoard): void {
    if (this.boards.takeDown(board)) SoundEffect.play(PresetSound.sweep);
  }

  /** The settings of a place for characters: what it is called, its size and colour, and who waits and sees it. */
  private openCastPlace(board: WhiteBoard): void {
    const option: PanelOption = {
      title: this.translateFn('feature.castPlace.settingsTitle'),
      ...panelOptionAt(this.pointerDeviceService.pointers[0], CAST_PLACE_PANEL),
      single: `cast-place-${board.identifier}`,
      about: board,
    };
    this.panelService.openLazy(
      () =>
        import('@axe/features/tabletop/cast-place/cast-place-settings.component').then(
          (m) => m.CastPlaceSettingsComponent
        ),
      option,
      (panel) => panel.bindTo(board)
    );
  }

  /** The board's own drawing, opened in the editor that draws maps, since a board is one. */
  private openDrawing(board: WhiteBoard): void {
    const option: PanelOption = {
      title: board.name,
      width: 960,
      height: 640,
      single: `white-board-${board.identifier}`,
      about: board,
    };
    this.panelService.openLazy(
      () =>
        import('@axe/features/tabletop/white-board/white-board-editor.component').then(
          (m) => m.WhiteBoardEditorComponent
        ),
      option,
      (panel) => panel.bindToBoard(board)
    );
  }
}
