import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { EffectLibraryService } from '@axe/application/effect/effect-library.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { DoorService } from '@axe/application/tabletop/door.service';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectStore } from '@axe/core/sync/object-store';
import { clamp } from '@axe/core/util/clamp';
import { GameCharacter } from '@axe/domain/character/game-character';
import { CutIn } from '@axe/domain/media/cut-in';
import { presetSoundLabelKey, soundFileName } from '@axe/domain/media/preset-sound-labels';
import { isAccountAvatar } from '@axe/domain/peer/account-avatar';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { stashOf } from '@axe/domain/tabletop/board-switch/concealment';
import {
  clampSwitchDelay,
  clampSwitchSpawn,
  MAX_SWITCH_ACTIONS,
  newSwitchAction,
  readSwitchDoorMove,
  SWITCH_ACTION_KINDS,
  SWITCH_DOOR_MOVES,
  SWITCH_SECRET_READERS,
  SWITCH_SPAWN_PLACES,
  SWITCH_TOGGLES,
  SwitchAction,
  SwitchActionKind,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import { CellGrid, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { paintedBlockFootprintOf } from '@axe/domain/tabletop/painted-block-footprint';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { listedThingLabel } from '@axe/features/disclosure/concealment-context-menu';
import {
  SwitchChoice,
  SwitchChoiceSelectComponent,
} from '@axe/features/tabletop/board-switch/switch-choice-select.component';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The list of things a switch does, in the order it does them, for the master to write.
 *
 * Each thing is a line to say or a sound, effect or cut-in to play by name, with how long to wait
 * after the one before it. Something a newer version wrote and this one cannot do is shown as
 * such and kept where it stands, so writing the list back does not lose it.
 */
@Component({
  selector: 'switch-action-list',
  templateUrl: './switch-action-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchChoiceSelectComponent, TranslocoModule, UiEmptyStateComponent],
})
export class SwitchActionListComponent {
  private readonly effectLibrary = inject(EffectLibraryService);
  private readonly audioStorage = inject(AudioStorage);
  private readonly imageStorage = inject(ImageStorage);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly concealment = inject(ConcealmentService);
  /** How many in the room a switch that works a door does nothing for, as they run an older version. */
  protected readonly doorUnawareSeats = inject(DoorService).unawareSeats;

  readonly actions = input.required<readonly SwitchAction[]>();
  readonly actionsChange = output<SwitchAction[]>();

  protected readonly kinds = SWITCH_ACTION_KINDS;
  protected readonly readers = SWITCH_SECRET_READERS;
  protected readonly full = computed(() => this.actions().length >= MAX_SWITCH_ACTIONS);

  private readonly effectChoices = computed<SwitchChoice[]>(() =>
    this.effectLibrary.presets().map((preset) => ({ value: preset.name, name: preset.name }))
  );

  private readonly soundChoices = computed<SwitchChoice[]>(() => {
    this.objectChange.fileVersion();
    return [...this.audioStorage.audios]
      .map((audio) => {
        const labelKey = presetSoundLabelKey(audio.identifier);
        return { value: audio.name, name: labelKey ? this.t(labelKey) : soundFileName(audio.name) };
      })
      .sort((left, right) => left.name.localeCompare(right.name, 'ja'));
  });

  private readonly cutInChoices = computed<SwitchChoice[]>(() => {
    this.objectChange.collectionOf('cut-in')();
    return this.objectStore.getObjects<CutIn>(CutIn).map((cutIn) => ({ value: cutIn.name, name: cutIn.name }));
  });

  /** What a played thing can be: the room's sounds, effects or cut-ins, by name. */
  protected namesFor(kind: 'sound' | 'effect' | 'cutIn'): readonly SwitchChoice[] {
    return kind === 'sound' ? this.soundChoices() : kind === 'effect' ? this.effectChoices() : this.cutInChoices();
  }

  /**
   * What a reveal, a conceal, a door or a spawn can name: what the master has put out of sight, what
   * stands on the table being looked at, the doors there, or the pieces of the room, each with the kind
   * of thing it is or where it is.
   */
  protected targetsFor(kind: 'reveal' | 'conceal' | 'door' | 'spawn'): readonly SwitchChoice[] {
    if (kind === 'spawn') return this.templateChoices();
    if (kind === 'door') return this.doorChoices();
    return kind === 'reveal' ? this.concealedChoices() : this.concealableChoices();
  }

  protected setTarget(index: number, identifier: string): void {
    const held = this.actions()[index];
    if (held?.kind !== 'reveal' && held?.kind !== 'conceal' && held?.kind !== 'door' && held?.kind !== 'spawn') {
      return;
    }
    const found = this.objectStore.get(identifier);
    const name = found instanceof TabletopObject ? found.name : held.target.name;
    this.replace(index, { ...held, target: { identifier, name: identifier.length > 0 ? name : '' } });
  }

  protected readonly spawnPlaces = SWITCH_SPAWN_PLACES;
  protected readonly toggles = SWITCH_TOGGLES;
  protected readonly doorMoves = SWITCH_DOOR_MOVES;

  protected setDoorMove(index: number, move: string): void {
    const held = this.actions()[index];
    if (held?.kind === 'door') this.replace(index, { ...held, move: readSwitchDoorMove(move) });
  }

  /** The tables of the room, which a switch can turn everybody's view to or carry a piece onto. */
  protected readonly tables = computed<SwitchChoice[]>(() => {
    this.objectChange.collectionOf(GameTable.aliasName)();
    return this.objectStore
      .getObjects<GameTable>(GameTable)
      .map((table) => ({ value: table.identifier, name: table.name.trim() || table.identifier }));
  });

  /** The pictures the room has, which a switch can lay on the table. */
  protected readonly images = computed<SwitchChoice[]>(() => {
    this.objectChange.fileVersion();
    return this.imageStorage.images
      .filter((image) => image.name.trim().length > 0 && !isAccountAvatar(image.identifier))
      .map((image) => ({ value: image.identifier, name: image.name }));
  });

  /** The music the room has, which a switch can put on. */
  protected readonly tracks = computed<SwitchChoice[]>(() => {
    this.objectChange.fileVersion();
    return [...this.audioStorage.audios]
      .map((audio) => ({ value: audio.identifier, name: soundFileName(audio.name) }))
      .sort((left, right) => left.name.localeCompare(right.name, 'ja'));
  });

  /** The room's scenes, which a switch can put on. */
  protected readonly scenes = computed<SwitchChoice[]>(() => {
    this.objectChange.collectionOf(BoardScene.aliasName)();
    return BoardScene.all().map((scene) => ({ value: scene.identifier, name: scene.name }));
  });

  /** Points a scene action at a scene, by what it is called too. */
  protected setScene(index: number, identifier: string): void {
    const held = this.actions()[index];
    if (held?.kind !== 'scene') return;
    const name = this.scenes().find((choice) => choice.value === identifier)?.name ?? '';
    this.replace(index, { ...held, scene: { identifier, name: identifier.length > 0 ? name : '' } });
  }

  protected setKeepBgm(index: number, keepBgm: boolean): void {
    const held = this.actions()[index];
    if (held?.kind === 'scene') this.replace(index, { ...held, keepBgm });
  }

  /** Points a table, a picture or a track an action names at another, by what it is called too. */
  protected setRef(
    index: number,
    key: 'table' | 'image' | 'bgm',
    identifier: string,
    choices: readonly SwitchChoice[]
  ): void {
    const held = this.actions()[index];
    if (!held) return;
    const name = choices.find((choice) => choice.value === identifier)?.name ?? '';
    const ref = { identifier, name: identifier.length > 0 ? name : '' };
    if (key === 'table' && (held.kind === 'showTable' || held.kind === 'carry'))
      this.replace(index, { ...held, table: ref });
    if (key !== 'table' && held.kind === 'tableSetting') this.replace(index, { ...held, [key]: ref });
  }

  protected setCell(index: number, key: 'col' | 'row', value: string): void {
    const held = this.actions()[index];
    const cell = clamp(Math.round(Number(value) || 0), 0, 999);
    if (held?.kind === 'carry') this.replace(index, { ...held, [key]: cell });
  }

  protected setToggle(index: number, key: 'darkness' | 'fog', value: string): void {
    const held = this.actions()[index];
    const toggle = value === 'on' || value === 'off' ? value : 'keep';
    if (held?.kind === 'tableSetting') this.replace(index, { ...held, [key]: toggle });
  }

  protected setBgmStop(index: number, stop: boolean): void {
    const held = this.actions()[index];
    if (held?.kind === 'tableSetting') this.replace(index, { ...held, bgmStop: stop });
  }

  protected setSpawnCount(index: number, count: string): void {
    const held = this.actions()[index];
    if (held?.kind === 'spawn') this.replace(index, { ...held, count: clampSwitchSpawn(count) });
  }

  protected setSpawnPlace(index: number, place: string): void {
    const held = this.actions()[index];
    if (held?.kind === 'spawn') this.replace(index, { ...held, place: place === 'presser' ? 'presser' : 'host' });
  }

  /** What the master has put out of sight, each with the kind of thing it is. */
  private readonly concealedChoices = computed<SwitchChoice[]>(() =>
    this.concealment.concealed().map((object) => ({ value: object.identifier, name: this.labelOf(object) }))
  );

  /** What stands on the table being looked at, each with the kind of thing it is. */
  private readonly concealableChoices = computed<SwitchChoice[]>(() =>
    this.concealment.concealable().map((object) => ({ value: object.identifier, name: this.labelOf(object) }))
  );

  /**
   * The doors a switch can work: the ones on the table being looked at, standing there or put out of
   * sight there, each with where it is kept and the cell it stands on, since a dungeon calls all its
   * doors by one name. A block made a door, renamed or moved is heard through the table it hangs under,
   * which the lists of what stands there and what is out of sight follow.
   */
  private readonly doorChoices = computed<SwitchChoice[]>(() => {
    const table = TableSelecter.instance.viewTable;
    const standing = this.concealment.concealable();
    const hidden = this.concealment.concealed();
    if (!table) return [];
    const grid = gridOf(table);
    const doorsUnder = (objects: readonly TabletopObject[], keeper: ObjectNode | null, where: 'table' | 'concealed') =>
      objects
        .filter(
          (object): object is Terrain =>
            object instanceof Terrain && keeper !== null && object.parent === keeper && object.isDoor
        )
        .map((door) => ({ value: door.identifier, name: this.doorLabelOf(door, where, grid) }));
    return [...doorsUnder(standing, table, 'table'), ...doorsUnder(hidden, stashOf(table), 'concealed')];
  });

  private doorLabelOf(door: Terrain, where: 'table' | 'concealed', grid: CellGrid | null): string {
    const place = this.t(`feature.boardSwitch.where.${where}`);
    const cell = grid ? paintedBlockFootprintOf(door, door.width, door.depth, grid)?.rect : null;
    const note = cell ? this.t('feature.boardSwitch.doorAt', { where: place, col: cell.col, row: cell.row }) : place;
    return listedThingLabel(door.name, note, this.t);
  }

  /**
   * The pieces a spawn can copy: every piece in the room, wherever it is kept, each with where that
   * is. Each piece is followed, since moving one to the graveyard changes what it is listed as.
   */
  private readonly templateChoices = computed<SwitchChoice[]>(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    return this.objectStore.getObjects<GameCharacter>(GameCharacter).map((piece) => {
      this.objectChange.versionOf(piece.identifier)();
      return { value: piece.identifier, name: this.templateLabelOf(piece) };
    });
  });

  private templateLabelOf(piece: GameCharacter): string {
    const place = piece.location.name;
    const where = ['table', 'graveyard', CONCEALED_LOCATION].includes(place) ? place : 'other';
    return listedThingLabel(piece.name, this.t(`feature.boardSwitch.where.${where}`), this.t);
  }

  private labelOf(object: TabletopObject): string {
    return listedThingLabel(object.name, this.t(`feature.boardSwitch.thing.${object.aliasName}`), this.t);
  }

  protected delaySeconds(action: SwitchAction): number {
    return action.delayMs / 1000;
  }

  protected add(kind: SwitchActionKind): void {
    if (this.full()) return;
    this.actionsChange.emit([...this.actions(), newSwitchAction(kind)]);
  }

  protected setKind(index: number, kind: string): void {
    const held = this.actions()[index];
    if (!held || !(SWITCH_ACTION_KINDS as readonly string[]).includes(kind)) return;
    const made = newSwitchAction(kind as SwitchActionKind);
    this.replace(index, { ...made, delayMs: held.delayMs });
  }

  protected setText(index: number, text: string): void {
    const held = this.actions()[index];
    if (held?.kind === 'say' || held?.kind === 'secret') this.replace(index, { ...held, text });
  }

  protected setReader(index: number, to: string): void {
    const held = this.actions()[index];
    if (held?.kind === 'secret') this.replace(index, { ...held, to: to === 'master' ? 'master' : 'presser' });
  }

  protected setName(index: number, name: string): void {
    const held = this.actions()[index];
    if (held && (held.kind === 'sound' || held.kind === 'effect' || held.kind === 'cutIn')) {
      this.replace(index, { ...held, name });
    }
  }

  protected setDelay(index: number, seconds: string): void {
    const held = this.actions()[index];
    if (held) this.replace(index, { ...held, delayMs: clampSwitchDelay(Number(seconds) * 1000) });
  }

  protected move(index: number, by: number): void {
    const list = [...this.actions()];
    const to = index + by;
    if (to < 0 || to >= list.length) return;
    [list[index], list[to]] = [list[to], list[index]];
    this.actionsChange.emit(list);
  }

  protected remove(index: number): void {
    this.actionsChange.emit(this.actions().filter((_, at) => at !== index));
  }

  private replace(index: number, action: SwitchAction): void {
    this.actionsChange.emit(this.actions().map((held, at) => (at === index ? action : held)));
  }
}

/** The cells of a table, or null for one with no cells to count. */
function gridOf(table: GameTable): CellGrid | null {
  if (table.gridSize <= 0 || table.width <= 0 || table.height <= 0) return null;
  return cellGridOf(table.width, table.height, table.gridSize, table.gridType);
}
