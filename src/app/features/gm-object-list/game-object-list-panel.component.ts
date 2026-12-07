import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DiceRollService } from '@axe/application/dice/dice-roll.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FloorPictureService } from '@axe/application/tabletop/floor-picture.service';
import { NpcDragService } from '@axe/application/tabletop/npc-drag.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ContextMenuAction, ContextMenuSeparator, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { PanelOption, PanelService } from '@axe/application/ui/panel.service';
import { PieceDragGhostService } from '@axe/application/ui/piece-drag-ghost.service';
import { buildSurfaceSwitchContextMenu } from '@axe/application/ui/surface-switch-context-menu';
import { buildCopyAction, buildLockToggleAction } from '@axe/application/ui/tabletop-context-menu-actions';
import { capturePointer, releasePointer } from '@axe/core/input/pointer-capture';
import { ObjectStore } from '@axe/core/sync/object-store';
import { documentOf } from '@axe/core/util/dom-node';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { CharacterSheetTarget } from '@axe/domain/tabletop/character-sheet-target';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { TableSurface, TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { bulkVisionTarget, disagreeingVisionFields } from '@axe/domain/tabletop/vision-bulk';
import { buildDisclosureContextMenu } from '@axe/features/disclosure/disclosure-context-menu';
import {
  buildObjectRow,
  isDisclosable,
  matchesObjectRowQuery,
  OBJECT_LIST_TYPES,
  ObjectRow,
} from '@axe/features/gm-object-list/game-object-list-row';
import { LightSettingsComponent } from '@axe/features/light-settings/light-settings.component';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { KeepTouchDirective } from '@axe/ui/directives/keep-touch.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'game-object-list-panel',
  templateUrl: './game-object-list-panel.component.html',
  host: { class: 'block h-full' },
  imports: [FormsModule, TranslocoModule, SafePipe, KeepTouchDirective, UiEmptyStateComponent],
})
export class GameObjectListPanelComponent {
  private readonly panelService = inject(PanelService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly tabletopService = inject(TabletopService);
  private readonly tableFocus = inject(TableFocusService);
  private readonly npcDrag = inject(NpcDragService);
  private readonly pieceGhost = inject(PieceDragGhostService);
  private readonly disclosure = inject(DisclosureService);
  private readonly diceRoll = inject(DiceRollService);
  private readonly floorPictures = inject(FloorPictureService);
  private readonly objectPanels = inject(ObjectPanelService);
  protected readonly t = inject(TRANSLATE_FN);

  private dragPending: { row: ObjectRow; startX: number; startY: number; dragging: boolean } | null = null;
  private suppressNextClick = false;

  protected readonly types = OBJECT_LIST_TYPES;
  private readonly typeByKey = new Map(OBJECT_LIST_TYPES.map((type) => [type.key, type]));
  protected readonly search = signal('');
  protected readonly enabledTypes = signal<ReadonlySet<string>>(new Set(OBJECT_LIST_TYPES.map((type) => type.key)));
  protected readonly editingId = signal<string | null>(null);
  protected readonly tickedIds = signal<ReadonlySet<string>>(new Set());

  private readonly surfaceLabelKeys: Record<TableSurface, string> = {
    floor: 'feature.tabletop.contextMenu.surfaceFloor',
    'north-wall': 'feature.tabletop.contextMenu.surfaceNorthWall',
    'east-wall': 'feature.tabletop.contextMenu.surfaceEastWall',
    'south-wall': 'feature.tabletop.contextMenu.surfaceSouthWall',
    'west-wall': 'feature.tabletop.contextMenu.surfaceWestWall',
  };

  protected readonly availableSurfaces = computed<TableSurface[]>(() => {
    const table = this.tabletopService.currentTableVersion();
    const result: TableSurface[] = ['floor'];
    if (table.showNorthWall) result.push('north-wall');
    if (table.showEastWall) result.push('east-wall');
    if (table.showSouthWall) result.push('south-wall');
    if (table.showWestWall) result.push('west-wall');
    return result;
  });

  protected readonly isGameMaster = computed(() => this.rolePermission.isGameMaster());

  protected readonly rows = computed<ObjectRow[]>(() => {
    this.objectChange.trackMyCursor();
    const result: ObjectRow[] = [];
    for (const type of OBJECT_LIST_TYPES) {
      this.objectChange.collectionOf(type.alias)();
      for (const object of this.objectStore.getObjects<TabletopObject>(type.alias)) {
        this.objectChange.versionOf(object.identifier)();
        result.push(buildObjectRow(object, type.key, (peerId) => PeerCursor.findByPeerId(peerId)?.name ?? null));
      }
    }
    return result;
  });

  protected readonly filteredRows = computed<ObjectRow[]>(() => {
    const query = this.search();
    const enabled = this.enabledTypes();
    return this.rows().filter((row) => enabled.has(row.typeKey) && matchesObjectRowQuery(row, query));
  });

  /**
   * The pieces ticked that sight can be set on, which is the characters among them.
   *
   * Read from the store afresh rather than from the rows, so that a tick surviving a filter
   * being narrowed still names the piece it was put against.
   */
  protected readonly tickedCharacters = computed<GameCharacter[]>(() => {
    const ticked = this.tickedIds();
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const result: GameCharacter[] = [];
    for (const identifier of ticked) {
      const object = this.objectStore.get(identifier);
      if (object instanceof GameCharacter) result.push(object);
    }
    return result;
  });

  /** Whether the ticked pieces are of two minds about any of it, followed piece by piece. */
  protected readonly tickedDisagree = computed(() => {
    const characters = this.tickedCharacters();
    for (const character of characters) this.objectChange.versionOf(character.identifier)();
    return disagreeingVisionFields(characters).length > 0;
  });

  protected isTicked(identifier: string): boolean {
    return this.tickedIds().has(identifier);
  }

  protected toggleTick(identifier: string): void {
    const next = new Set(this.tickedIds());
    if (next.has(identifier)) next.delete(identifier);
    else next.add(identifier);
    this.tickedIds.set(next);
  }

  protected tickAllShown(): void {
    const next = new Set(this.tickedIds());
    for (const row of this.filteredRows()) if (row.typeKey === 'character') next.add(row.identifier);
    this.tickedIds.set(next);
  }

  protected clearTicks(): void {
    this.tickedIds.set(new Set());
  }

  /** Sets the sight of every ticked piece at once, in the panel that sets one piece's own. */
  protected openBulkVision(): void {
    const characters = this.tickedCharacters();
    if (characters.length < 1) return;
    const coordinate = this.pointerDeviceService.pointers[0];
    const option: PanelOption = {
      title: this.t('feature.gmObjectList.visionForTicked', { count: characters.length }),
      left: coordinate.x + 40,
      top: coordinate.y - 40,
      width: 360,
      height: 460,
    };
    const component = this.panelService.open<LightSettingsComponent>(LightSettingsComponent, option);
    component.target = bulkVisionTarget(characters);
    component.showVision = true;
    component.showLight = false;
  }

  constructor() {
    queueMicrotask(() => (this.panelService.title = this.t('common.panel.objectList')));
  }

  protected typeIcon(key: string): string {
    return this.typeByKey.get(key)?.icon ?? 'help_outline';
  }

  protected surfaceLabelKey(surface: string): string {
    return this.surfaceLabelKeys[surface as TableSurface] ?? '';
  }

  protected isEditing(id: string): boolean {
    return this.editingId() === id;
  }

  protected toggleEdit(id: string): void {
    this.editingId.update((current) => (current === id ? null : id));
  }

  protected setSurface(object: TabletopObject, surface: string): void {
    const location = object.location;
    object.location = {
      name: location.name,
      x: location.x,
      y: location.y,
      surface: surface === 'floor' ? undefined : (surface as TableSurface),
    };
  }

  protected setCoord(object: TabletopObject, axis: 'x' | 'y', value: number): void {
    const location = object.location;
    const next = Number(value);
    object.location = {
      name: location.name,
      x: axis === 'x' ? next : location.x,
      y: axis === 'y' ? next : location.y,
      surface: location.surface,
    };
  }

  protected isTypeEnabled(key: string): boolean {
    return this.enabledTypes().has(key);
  }

  protected toggleType(key: string): void {
    const next = new Set(this.enabledTypes());
    if (next.has(key)) next.delete(key);
    else next.add(key);
    this.enabledTypes.set(next);
  }

  protected onRowClick(row: ObjectRow): void {
    if (this.suppressNextClick) {
      this.suppressNextClick = false;
      return;
    }
    if (row.locationKind === 'table') this.focusRow(row);
  }

  protected toggleNpc(row: ObjectRow): void {
    const character = row.object;
    if (!(character instanceof GameCharacter)) return;
    character.isNpc = !character.isNpc;
    character.update();
  }

  protected onRowDragBlock(event: Event, row: ObjectRow): void {
    if (row.typeKey === 'character') event.stopPropagation();
  }

  protected onRowPointerDown(event: PointerEvent, row: ObjectRow): void {
    if (row.typeKey !== 'character' || event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button')) return;
    this.dragPending = { row, startX: event.clientX, startY: event.clientY, dragging: false };
    capturePointer(event.currentTarget, event.pointerId);
  }

  protected onRowPointerMove(event: PointerEvent): void {
    const pending = this.dragPending;
    if (!pending) return;
    if (!pending.dragging) {
      if (Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY) < 6) return;
      pending.dragging = true;
      if (pending.row.object instanceof GameCharacter) {
        this.npcDrag.begin(pending.row.object);
        this.pieceGhost.show(pending.row.object, event.clientX, event.clientY);
      }
    } else {
      this.pieceGhost.move(event.clientX, event.clientY);
    }
  }

  protected onRowPointerUp(event: PointerEvent): void {
    const pending = this.dragPending;
    this.dragPending = null;
    if (!pending) return;
    releasePointer(event.currentTarget, event.pointerId);
    if (!pending.dragging) return;
    this.suppressNextClick = true;
    this.pieceGhost.hide();
    const target = documentOf(event.currentTarget).elementFromPoint(event.clientX, event.clientY);
    this.npcDrag.end(!!target?.closest('.npc-bar-dropzone'));
  }

  /** Puts away a carry the browser called off, as a touch taken for a scroll, with nothing let go anywhere. */
  protected onRowPointerCancel(): void {
    const pending = this.dragPending;
    this.dragPending = null;
    if (!pending?.dragging) return;
    this.pieceGhost.hide();
    this.npcDrag.end(false);
  }

  protected openRowMenu(event: MouseEvent, row: ObjectRow): void {
    event.preventDefault();
    event.stopPropagation();
    this.contextMenuService.open(this.pointerDeviceService.pointers[0], this.buildRowMenu(row), row.name);
  }

  private focusRow(row: ObjectRow): void {
    this.tableFocus.focusOn(row.object);
  }

  private openDetail(object: TabletopObject): void {
    const option: PanelOption = { width: 700, height: 600, left: 100, about: object };
    this.panelService.openLazy(
      () =>
        import('@axe/features/character/game-character-sheet/game-character-sheet.component').then(
          (m) => m.GameCharacterSheetComponent
        ),
      option,
      (component) => (component.tabletopObject = object as CharacterSheetTarget)
    );
  }

  private moveTo(object: TabletopObject, destination: string): void {
    if (destination === 'table') object.location.surface = undefined;
    object.setLocation(destination);
  }

  private buildRowMenu(row: ObjectRow): ContextMenuAction[] {
    const object = row.object;
    if (object instanceof FloorPicture) return this.buildFloorPictureRowMenu(row, object);
    const gridSize = this.tabletopService.gridSize();
    const actions: ContextMenuAction[] = [];

    if (row.locationKind === 'table') {
      actions.push({ name: this.t('feature.gmObjectList.menu.focus'), action: () => this.focusRow(row) });
    }
    actions.push({ name: this.t('feature.gmObjectList.menu.detail'), action: () => this.openDetail(object) });

    actions.push(ContextMenuSeparator, {
      name: this.t('feature.gmObjectList.menu.move'),
      subActions: [
        { name: this.t('feature.gmObjectList.menu.moveTable'), action: () => this.moveTo(object, 'table') },
        { name: this.t('feature.gmObjectList.menu.moveCommon'), action: () => this.moveTo(object, 'common') },
        { name: this.t('feature.gmObjectList.menu.moveGraveyard'), action: () => this.moveTo(object, 'graveyard') },
      ],
    });
    actions.push(...buildSurfaceSwitchContextMenu(object, this.tabletopService.currentTable, this.t));

    actions.push(
      ContextMenuSeparator,
      buildLockToggleAction(this.isLocked(object), (next) => this.setLocked(object, next), this.t),
      buildCopyAction(object, gridSize, this.t)
    );

    if (isDisclosable(object)) {
      const clearOwner = object instanceof DiceSymbol ? () => this.diceRoll.reveal(object) : undefined;
      actions.push(...buildDisclosureContextMenu(object, this.t, this.disclosure, clearOwner));
    }

    actions.push(ContextMenuSeparator, {
      name: this.t('feature.gmObjectList.menu.delete'),
      action: () => object.destroy(),
    });
    return actions;
  }

  /**
   * The menu of a picture laid on the floor in the list: finding it on the table, its sheet, its lock, a
   * copy of it beside it and deleting it. It lies on its table alone, so it is sent nowhere else.
   */
  private buildFloorPictureRowMenu(row: ObjectRow, picture: FloorPicture): ContextMenuAction[] {
    return [
      ...(row.locationKind === 'table'
        ? [{ name: this.t('feature.gmObjectList.menu.focus'), action: () => this.focusRow(row) }]
        : []),
      {
        name: this.t('feature.floorPicture.menu.edit'),
        action: () => this.objectPanels.openFloorPictureSheet(picture),
      },
      ContextMenuSeparator,
      buildLockToggleAction(picture.isLock, (next) => (picture.isLock = next), this.t),
      {
        name: this.t('feature.tabletop.contextMenu.copy'),
        action: () => {
          if (this.floorPictures.copy(picture)) SoundEffect.play(PresetSound.cardPut);
        },
      },
      ContextMenuSeparator,
      { name: this.t('feature.gmObjectList.menu.delete'), action: () => picture.destroy() },
    ];
  }

  private isLocked(object: TabletopObject): boolean {
    if ('isLocked' in object) return Boolean((object as { isLocked: boolean }).isLocked);
    if ('isLock' in object) return Boolean((object as { isLock: boolean }).isLock);
    return false;
  }

  private setLocked(object: TabletopObject, next: boolean): void {
    if ('isLocked' in object) (object as { isLocked: boolean }).isLocked = next;
    else if ('isLock' in object) (object as { isLock: boolean }).isLock = next;
  }
}
