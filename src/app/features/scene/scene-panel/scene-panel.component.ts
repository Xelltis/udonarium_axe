import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ImageService } from '@axe/application/storage/image.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { type BoardSceneApplyOptions, BoardSceneService } from '@axe/application/tabletop/board-scene.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { buildReorderContextMenu } from '@axe/application/ui/reorder-context-menu';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { normalizeFolderPath } from '@axe/domain/folder/folder-path';
import { folderSiblingsOf } from '@axe/domain/folder/folder-tree';
import { Config } from '@axe/domain/peer/config';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { type BoardScenePart, scenePartsOf, scenePictureIn } from '@axe/domain/scene/board-scene-parts';
import { piecesByKey, sceneCastOf } from '@axe/domain/scene/scene-cast';
import { buildSceneContextMenu } from '@axe/features/scene/scene-context-menu';
import { SceneEditorComponent } from '@axe/features/scene/scene-editor/scene-editor.component';
import { scenePartLabelKey } from '@axe/features/scene/scene-part-label';
import { UiEmptyActionComponent } from '@axe/ui/components/empty-state/empty-action.component';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { RowReorder } from '@axe/ui/dragging/row-reorder';
import { FolderShelf } from '@axe/ui/folder-tree/folder-shelf';
import { FolderTreeComponent } from '@axe/ui/folder-tree/folder-tree.component';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** The mark each part of a scene is shown by in the list. */
export const SCENE_PART_ICONS: Readonly<Record<BoardScenePart, string>> = {
  table: 'table_view',
  floor: 'grid_on',
  background: 'landscape',
  sky: 'wb_twilight',
  walls: 'fence',
  foreground: 'filter_frames',
  weather: 'cloud',
  darkness: 'bedtime',
  fog: 'blur_on',
  cast: 'groups',
  bgm: 'music_note',
  bgs: 'graphic_eq',
  voiceSpace: 'surround_sound',
  cutIn: 'slideshow',
  clock: 'schedule',
  text: 'chat',
  fade: 'gradient',
};

/** A character of a scene as its row shows one. */
interface SceneRowFace {
  readonly key: string;
  readonly name: string;
  readonly url: string;
}

/** A scene as its row shows it. */
interface SceneRow {
  readonly name: string;
  readonly parts: readonly BoardScenePart[];
  /** The picture the row is shown with, the floor's, else the background's, else the one in front. */
  readonly thumbnail: string;
  /** Whether it is the scene the room was last put in. */
  readonly isCurrent: boolean;
  /** Who is in it, those no longer in the room left out; null for a scene that moves no character. */
  readonly cast: readonly SceneRowFace[] | null;
}

/**
 * The room's scenes, filed in folders, to be put on with one press: each row the scene's picture,
 * its name, marks for the parts it changes and the faces of its characters, and below the list the
 * scene picked, to be put together part by part. A new scene is made from the table as it stands.
 *
 * Only the game master uses it.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'scene-panel',
  templateUrl: './scene-panel.component.html',
  imports: [
    FolderTreeComponent,
    SceneEditorComponent,
    SafePipe,
    TranslocoModule,
    UiEmptyStateComponent,
    UiEmptyActionComponent,
  ],
})
export class ScenePanelComponent {
  private readonly scenes = inject(BoardSceneService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly imageService = inject(ImageService);
  private readonly objectStore = inject(ObjectStore);
  private readonly names = inject(PieceNameService);
  private readonly confirm = inject(ConfirmService);
  private readonly contextMenu = inject(ContextMenuService);
  private readonly pointer = inject(PointerDeviceService);
  private readonly modalService = inject(ModalService);
  private readonly panelService = inject(PanelService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly partIcons = SCENE_PART_ICONS;
  protected readonly partLabel = scenePartLabelKey;
  protected readonly canEdit = computed(() => this.permission.isGameMaster());

  /** The scene picked for putting together, by identifier. */
  protected readonly picked = signal<string | null>(null);
  /** The editor of the scene picked, whose words may still be waiting to be shared. */
  private readonly editor = viewChild(SceneEditorComponent);
  protected readonly reorder = new RowReorder<BoardScene>();

  protected readonly shelf = new FolderShelf<BoardScene>({
    items: () => BoardScene.all(),
    declared: () => Config.instance.boardSceneFolders,
    setDeclared: (paths) => {
      Config.instance.boardSceneFolders = paths;
      this.objectChange.notifyChanged(Config.instance.identifier);
    },
    canEdit: () => this.canEdit(),
    defaultFolderName: (index) => this.t('common.folder.defaultName', { index }),
    confirmDelete: (path, count) =>
      this.confirm.ask({
        message: this.t('common.folder.confirmDelete', { name: path, count }),
        okLabel: this.t('common.button.delete'),
        danger: true,
      }),
  });

  /** Every scene in the list order, each read again whenever it changes. */
  private readonly all = computed(() => {
    this.objectChange.collectionOf(BoardScene.aliasName)();
    const scenes = BoardScene.all();
    for (const scene of scenes) this.objectChange.versionOf(scene.identifier)();
    return scenes;
  });

  /** The face of every character a scene names, the same until one of them is drawn or named otherwise. */
  private readonly castFaces = computed<readonly SceneRowFace[]>(
    () => {
      this.objectChange.collectionOf(GameCharacter.aliasName)();
      const named = piecesByKey(this.objectStore.getObjects<GameCharacter>(GameCharacter));
      return [...named].map(([key, piece]) => {
        this.objectChange.versionOf(piece.identifier)();
        return { key, name: this.names.shown(piece), url: this.imageService.urlOf(piece.shownImageIdentifier) };
      });
    },
    {
      equal: (a, b) =>
        a.length === b.length &&
        a.every((face, at) => face.key === b[at].key && face.name === b[at].name && face.url === b[at].url),
    }
  );

  /** Whether any scene of the room moves characters, which is when one that moves none says so. */
  protected readonly anyCast = computed(() => [...this.rows().values()].some((row) => row.cast !== null));

  private readonly rows = computed<ReadonlyMap<string, SceneRow>>(() => {
    this.objectChange.versionOf(Config.instance.identifier)();
    this.objectChange.fileVersion();
    const faces = new Map(this.castFaces().map((face) => [face.key, face]));
    const current = Config.instance.boardScene;
    return new Map(
      this.all().map((scene) => [
        scene.identifier,
        {
          name: scene.name.trim() || this.t('feature.scene.untitled'),
          parts: scenePartsOf(scene),
          thumbnail: this.thumbnailOf(scene),
          isCurrent: scene.identifier === current,
          cast:
            sceneCastOf(scene.castMembers)?.flatMap(({ key }) => {
              const face = faces.get(key);
              return face ? [face] : [];
            }) ?? null,
        },
      ])
    );
  });

  protected readonly tree = computed(() => {
    this.objectChange.versionOf(Config.instance.identifier)();
    return this.shelf.tree(this.all());
  });

  protected readonly isEmpty = computed(() => this.all().length < 1 && this.tree().roots.length < 1);

  protected readonly pickedScene = computed(() => {
    const identifier = this.picked();
    const scene = identifier ? this.all().find((candidate) => candidate.identifier === identifier) : undefined;
    return scene ?? null;
  });

  constructor() {
    queueMicrotask(() => (this.modalService.title = this.panelService.title = this.t('feature.scene.title')));
  }

  protected rowOf(scene: BoardScene): SceneRow {
    return (
      this.rows().get(scene.identifier) ?? { name: scene.name, parts: [], thumbnail: '', isCurrent: false, cast: null }
    );
  }

  /** Makes a scene from the table as it stands, numbered after the others, and picks it. */
  protected create(): void {
    const scene = this.scenes.create(this.t('feature.scene.defaultName', { index: this.all().length + 1 }));
    if (scene) this.picked.set(scene.identifier);
  }

  protected createFolder(): void {
    this.shelf.createFolder();
  }

  protected pick(scene: BoardScene): void {
    this.picked.set(scene.identifier);
  }

  protected apply(scene: BoardScene, options: BoardSceneApplyOptions = {}): void {
    this.editor()?.flushText();
    this.scenes.apply(scene, options);
  }

  /** Writes the table as it stands over a scene, once the reader has said they mean it. */
  protected async overwrite(scene: BoardScene): Promise<void> {
    if (!this.canEdit()) return;
    const sure = await this.confirm.ask({
      message: this.t('feature.scene.overwriteConfirm', { name: this.rowOf(scene).name }),
      okLabel: this.t('feature.scene.menu.overwrite'),
    });
    this.editor()?.flushText();
    if (sure) this.scenes.overwrite(scene);
  }

  protected openMenu(event: MouseEvent, scene: BoardScene): void {
    if (!this.canEdit()) return;
    event.preventDefault();
    event.stopPropagation();
    this.editor()?.flushText();
    const row = this.rowOf(scene);
    const parts = scenePartsOf(scene);
    const siblings = this.siblingsOf(scene);
    const index = siblings.indexOf(scene);
    const reorder = buildReorderContextMenu(
      { index, count: siblings.length },
      {
        moveToTop: () => this.moveWithin(scene, 0),
        moveUp: () => this.moveWithin(scene, index - 1),
        moveDown: () => this.moveWithin(scene, index + 1),
        moveToBottom: () => this.moveWithin(scene, siblings.length - 1),
      },
      this.t
    );
    const actions = buildSceneContextMenu(
      {
        folderName: normalizeFolderPath(scene.folderName),
        hasMusic: parts.includes('bgm'),
        hasText: parts.includes('text'),
        hasCast: parts.includes('cast'),
      },
      this.shelf.knownPaths(),
      reorder,
      {
        applyWithoutBgm: () => this.apply(scene, { bgm: false }),
        applyWithoutText: () => this.apply(scene, { text: false }),
        applyWithoutCast: () => this.apply(scene, { cast: false }),
        edit: () => this.pick(scene),
        overwrite: () => void this.overwrite(scene),
        duplicate: () => this.duplicate(scene),
        moveTo: (path) => this.shelf.fileInto([scene], path),
        remove: () => void this.remove(scene),
      },
      this.t
    );
    this.contextMenu.open(this.pointer.pointers[0], actions, row.name);
  }

  protected duplicate(scene: BoardScene): void {
    this.editor()?.flushText();
    const copy = this.scenes.duplicate(scene, this.t('feature.scene.copyName', { name: this.rowOf(scene).name }));
    if (copy) this.picked.set(copy.identifier);
  }

  /** Deletes a scene for everyone, once the reader has said they mean it. */
  protected async remove(scene: BoardScene): Promise<void> {
    if (!this.canEdit()) return;
    const sure = await this.confirm.ask({
      message: this.t('feature.scene.deleteConfirm', { name: this.rowOf(scene).name }),
      okLabel: this.t('common.button.delete'),
      danger: true,
    });
    if (!sure || !this.canEdit()) return;
    if (this.picked() === scene.identifier) this.picked.set(null);
    scene.destroy();
  }

  protected dragStart(event: DragEvent, scene: BoardScene): void {
    if (!this.canEdit()) return;
    event.dataTransfer?.setData('text/plain', scene.name);
    this.reorder.begin(scene);
  }

  protected dragOver(event: DragEvent, scene: BoardScene): void {
    if (this.reorder.held() === null) return;
    event.preventDefault();
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.reorder.hoverHalf(scene, bounds, event.clientY);
  }

  /** A scene dropped on another goes into that one's folder, before or after it. */
  protected dropOnRow(event: DragEvent): void {
    const dropped = this.reorder.release();
    if (!dropped) return;
    event.preventDefault();
    event.stopPropagation();
    const { held, over, side } = dropped;
    this.shelf.fileInto([held], over.folderName);
    const others = this.siblingsOf(held).filter((scene) => scene !== held);
    this.scenes.moveInFolder(held, others.indexOf(over) + (side === 'after' ? 1 : 0));
  }

  /** A scene dropped on a folder goes into it, last. */
  protected dropIntoFolder(path: string): void {
    const held = this.reorder.held();
    this.reorder.cancel();
    if (!held) return;
    this.shelf.fileInto([held], path);
    this.scenes.moveInFolder(held, Infinity);
  }

  protected dragEnd(): void {
    this.reorder.cancel();
  }

  protected isDropTarget(scene: BoardScene): boolean {
    return this.reorder.over() === scene;
  }

  /** The scenes in the same folder as this one, in the list order, itself among them. */
  private siblingsOf(scene: BoardScene): BoardScene[] {
    return folderSiblingsOf(BoardScene.all(), scene);
  }

  private moveWithin(scene: BoardScene, to: number): void {
    this.scenes.moveInFolder(scene, to);
  }

  private thumbnailOf(scene: BoardScene): string {
    for (const field of ['floorImageIdentifier', 'backgroundImageIdentifier', 'foregroundImageIdentifier'] as const) {
      const picture = scenePictureIn(scene[field]);
      if (!picture) continue;
      const image = this.imageService.getEmptyOr(picture);
      if (!image.isEmpty) return image.thumbnail?.url || image.url;
    }
    return '';
  }
}
