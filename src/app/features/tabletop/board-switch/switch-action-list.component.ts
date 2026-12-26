import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { EffectLibraryService } from '@axe/application/effect/effect-library.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { DoorService } from '@axe/application/tabletop/door.service';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectStore } from '@axe/core/sync/object-store';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { CutIn } from '@axe/domain/media/cut-in';
import { presetSoundLabelKey, soundFileName } from '@axe/domain/media/preset-sound-labels';
import { isAccountAvatar } from '@axe/domain/peer/account-avatar';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { sceneCastOf } from '@axe/domain/scene/scene-cast';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { stashOf } from '@axe/domain/tabletop/board-switch/concealment';
import {
  clampSwitchDelay,
  clampSwitchSpawn,
  everySwitchAction,
  isWorkingSwitchKind,
  MAX_SWITCH_ACTIONS,
  newSwitchAction,
  readSwitchDoorMove,
  SWITCH_COPY_PLACES,
  SWITCH_DOOR_MOVES,
  SWITCH_SECRET_READERS,
  SWITCH_SPAWN_PLACES,
  SWITCH_TOGGLES,
  SwitchAction,
  SwitchActionKind,
  switchActionsOf,
  SwitchScene,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import {
  clampSwitchWeight,
  isSwitchNestedKind,
  MAX_SWITCH_CHOICES,
  MAX_SWITCH_LOTS,
  MIN_SWITCH_CHOICES,
  SwitchBranch,
  SwitchChoice as SwitchChoiceAction,
  SwitchRandom,
  SwitchTimer,
} from '@axe/domain/tabletop/board-switch/switch-nested-action';
import { MAX_SWITCH_CELL } from '@axe/domain/tabletop/board-switch/switch-read';
import { SwitchTest } from '@axe/domain/tabletop/board-switch/switch-requirement';
import { CellGrid, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { CarryHeight } from '@axe/domain/tabletop/move/carry-height';
import { paintedBlockFootprintOf } from '@axe/domain/tabletop/painted-block-footprint';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { listedThingLabel } from '@axe/features/disclosure/concealment-context-menu';
import { SWITCH_LEAF_KINDS, switchActionGroupsAt } from '@axe/features/tabletop/board-switch/switch-action-groups';
import { SwitchAreaFieldsComponent } from '@axe/features/tabletop/board-switch/switch-area-fields.component';
import { SwitchBgsFieldsComponent } from '@axe/features/tabletop/board-switch/switch-bgs-fields.component';
import {
  SwitchChoice,
  SwitchChoiceSelectComponent,
} from '@axe/features/tabletop/board-switch/switch-choice-select.component';
import { SwitchClockFieldsComponent } from '@axe/features/tabletop/board-switch/switch-clock-fields.component';
import { SwitchDealFieldsComponent } from '@axe/features/tabletop/board-switch/switch-deal-fields.component';
import { SwitchFlagFieldsComponent } from '@axe/features/tabletop/board-switch/switch-flag-fields.component';
import { SwitchFocusFieldsComponent } from '@axe/features/tabletop/board-switch/switch-focus-fields.component';
import { SwitchHandoutFieldsComponent } from '@axe/features/tabletop/board-switch/switch-handout-fields.component';
import { SwitchMoveFieldsComponent } from '@axe/features/tabletop/board-switch/switch-move-fields.component';
import { SwitchOtherFieldsComponent } from '@axe/features/tabletop/board-switch/switch-other-fields.component';
import { SwitchProgressFieldsComponent } from '@axe/features/tabletop/board-switch/switch-progress-fields.component';
import { SwitchTestFieldsComponent } from '@axe/features/tabletop/board-switch/switch-test-fields.component';
import { SwitchTimerFieldsComponent } from '@axe/features/tabletop/board-switch/switch-timer-fields.component';
import { SwitchTimerStopFieldsComponent } from '@axe/features/tabletop/board-switch/switch-timer-stop-fields.component';
import { SwitchTurnFieldsComponent } from '@axe/features/tabletop/board-switch/switch-turn-fields.component';
import { UiCarryHeightFieldComponent } from '@axe/ui/components/carry-height-field/carry-height-field.component';
import {
  TableCell,
  UiCellNumberFieldsComponent,
} from '@axe/ui/components/cell-number-fields/cell-number-fields.component';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The list of things a switch does, in the order it does them, for the master to write.
 *
 * Each thing is a line to say, a sound, effect or cut-in to play by name, something on the table to
 * work and the like, with how long to wait after the one before it. A fork, a question, a draw or a
 * countdown holds lists of its own, drawn as this list again one step further in, framed and indented, down to
 * the deepest a switch keeps. Something a newer version wrote and this one cannot do is shown as such
 * and kept where it stands, so writing the list back does not lose it.
 */
@Component({
  selector: 'switch-action-list',
  templateUrl: './switch-action-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SwitchAreaFieldsComponent,
    SwitchBgsFieldsComponent,
    SwitchChoiceSelectComponent,
    SwitchClockFieldsComponent,
    SwitchProgressFieldsComponent,
    SwitchFocusFieldsComponent,
    SwitchTurnFieldsComponent,
    SwitchDealFieldsComponent,
    SwitchFlagFieldsComponent,
    SwitchHandoutFieldsComponent,
    SwitchMoveFieldsComponent,
    SwitchOtherFieldsComponent,
    SwitchTestFieldsComponent,
    UiCellNumberFieldsComponent,
    UiCarryHeightFieldComponent,
    SwitchTimerFieldsComponent,
    SwitchTimerStopFieldsComponent,
    TranslocoModule,
    UiEmptyStateComponent,
  ],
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
  /** How far in the list is, nought for a switch's own list and one more for each list it is held in. */
  readonly depth = input(0);
  /**
   * How many more actions the whole switch may hold, counted over every list of it, the lists held
   * inside actions included. Left null, it is counted from this list alone.
   */
  readonly spare = input<number | null>(null);
  readonly actionsChange = output<SwitchAction[]>();

  protected readonly readers = SWITCH_SECRET_READERS;
  protected readonly maxActions = MAX_SWITCH_ACTIONS;
  protected readonly maxCell = MAX_SWITCH_CELL;
  protected readonly leafKinds = SWITCH_LEAF_KINDS;
  protected readonly maxChoices = MAX_SWITCH_CHOICES;
  protected readonly maxLots = MAX_SWITCH_LOTS;

  /** How many more actions the whole switch may hold. */
  protected readonly spareLeft = computed(
    () => this.spare() ?? MAX_SWITCH_ACTIONS - everySwitchAction(this.actions()).length
  );
  protected readonly full = computed(() => this.spareLeft() <= 0);

  /** The headings of the menu actions are added from, holding what may be added at this depth. */
  protected readonly groups = computed(() => switchActionGroupsAt(this.depth()));

  /** Whether the menu actions are added from is open. */
  protected readonly adding = signal(false);
  private readonly addMenu = viewChild<ElementRef<HTMLElement>>('addMenu');
  private readonly injector = inject(Injector);

  /**
   * Opens or closes the menu actions are added from. As it opens below the button, at the foot of a
   * long panel, it is brought whole into view, so that every heading of it is seen without scrolling.
   */
  protected toggleAdding(): void {
    const opening = !this.adding();
    this.adding.set(opening);
    if (!opening) return;
    afterNextRender(() => this.addMenu()?.nativeElement.scrollIntoView?.({ block: 'nearest' }), {
      injector: this.injector,
    });
  }

  /** Whether the panel can write an action of this kind, rather than only keep it as it came. */
  protected editable(action: SwitchAction): boolean {
    return isWorkingSwitchKind(action.kind);
  }

  /** Whether an action holds lists of its own, and so cannot be turned into another kind. */
  protected nested(action: SwitchAction): boolean {
    return isSwitchNestedKind(action.kind);
  }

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
   * What a reveal, a conceal, a move or a focus, a door or a spawn can name: what the master has put
   * out of sight, what stands on the table being looked at, the doors there, or the pieces of the room,
   * each with the kind of thing it is or where it is.
   */
  protected targetsFor(kind: 'reveal' | 'conceal' | 'move' | 'focus' | 'door' | 'spawn'): readonly SwitchChoice[] {
    if (kind === 'spawn') return this.templateChoices();
    if (kind === 'door') return this.doorChoices();
    return kind === 'reveal' ? this.concealedChoices() : this.concealableChoices();
  }

  /** The pieces standing on the table being looked at, which a switch can put in the turn order. */
  protected readonly tablePieces = computed<SwitchChoice[]>(() =>
    this.concealment
      .concealable()
      .filter((object) => object instanceof GameCharacter)
      .map((piece) => ({ value: piece.identifier, name: this.labelOf(piece) }))
  );

  /**
   * The titles the countdowns of the room's switches and of this list go by, which a switch that stops
   * one is offered.
   */
  protected readonly timerTitles = computed<string[]>(() => {
    this.objectChange.collectionOf(BoardSwitch.aliasName)();
    const lists: (readonly SwitchAction[])[] = [this.actions()];
    for (const one of this.objectStore.getObjects<BoardSwitch>(BoardSwitch)) {
      this.objectChange.versionOf(one.identifier)();
      lists.push(switchActionsOf(one.def));
    }
    const titles = new Set<string>();
    for (const action of everySwitchAction(lists.flat())) {
      if (action.kind === 'timer' && action.title.trim().length > 0) titles.add(action.title.trim());
    }
    return [...titles].sort();
  });

  /** The decks standing on the table being looked at, which a switch can deal from. */
  protected readonly decks = computed<SwitchChoice[]>(() =>
    this.concealment
      .concealable()
      .filter((object) => object instanceof CardStack)
      .map((deck) => ({ value: deck.identifier, name: this.labelOf(deck) }))
  );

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
  protected readonly copyPlaces = SWITCH_COPY_PLACES;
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

  /** The music and the sounds the room has, which a switch can put on. */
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

  protected setKeepCast(index: number, keepCast: boolean): void {
    const held = this.actions()[index];
    if (held?.kind === 'scene') this.replace(index, { ...held, keepCast });
  }

  /** Whether a scene action may be told to leave the pieces alone: its scene has characters, or it is told so already. */
  protected movesCast(action: SwitchScene): boolean {
    if (action.keepCast) return true;
    const scene = BoardScene.all().find(({ identifier }) => identifier === action.scene.identifier);
    if (!scene) return false;
    this.objectChange.versionOf(scene.identifier)();
    return sceneCastOf(scene.castMembers) !== null;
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

  protected setCell(index: number, cell: TableCell): void {
    const held = this.actions()[index];
    if (held?.kind === 'carry') this.replace(index, { ...held, col: cell.col, row: cell.row });
  }

  protected setCarryHeight(index: number, height: CarryHeight): void {
    const held = this.actions()[index];
    if (held?.kind === 'carry') this.replace(index, { ...held, height });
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

  protected setRevealCopy(index: number, copy: boolean): void {
    const held = this.actions()[index];
    if (held?.kind === 'reveal') this.replace(index, { ...held, copy });
  }

  protected setCopyCount(index: number, count: string): void {
    const held = this.actions()[index];
    if (held?.kind === 'reveal') this.replace(index, { ...held, count: clampSwitchSpawn(count) });
  }

  protected setCopyPlace(index: number, place: string): void {
    const held = this.actions()[index];
    const known = SWITCH_COPY_PLACES.find((one) => one === place);
    if (held?.kind === 'reveal' && known) this.replace(index, { ...held, place: known });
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
    this.adding.set(false);
    if (this.full()) return;
    this.actionsChange.emit([...this.actions(), newSwitchAction(kind)]);
  }

  /** Turns an action into one of another kind that holds no list, keeping how long it waits. */
  protected setKind(index: number, kind: string): void {
    const held = this.actions()[index];
    const found = SWITCH_LEAF_KINDS.find((leaf) => leaf === kind);
    if (!held || !found || this.nested(held)) return;
    this.replace(index, { ...newSwitchAction(found), delayMs: held.delayMs });
  }

  protected setTest(index: number, test: SwitchTest): void {
    const held = this.actions()[index];
    if (held?.kind === 'branch') this.replace(index, { ...held, test });
  }

  /** Puts a fork's list for where its test passes, or for where it fails, in place of the one it held. */
  protected setBranchList(index: number, which: 'then' | 'otherwise', list: SwitchAction[]): void {
    const held = this.actions()[index];
    if (held?.kind === 'branch') this.replace(index, { ...held, [which]: list } as SwitchBranch);
  }

  /** Sets what a countdown does when it runs out. */
  protected setTimerList(index: number, list: SwitchAction[]): void {
    const held = this.actions()[index];
    if (held?.kind === 'timer') this.replace(index, { ...held, actions: list } as SwitchTimer);
  }

  protected setPrompt(index: number, prompt: string): void {
    const held = this.actions()[index];
    if (held?.kind === 'choice') this.replace(index, { ...held, prompt });
  }

  /** Whether the room is told which button was chosen, or which lot was drawn. */
  protected setAnnounce(index: number, announce: boolean): void {
    const held = this.actions()[index];
    if (held?.kind === 'choice' || held?.kind === 'random') this.replace(index, { ...held, announce });
  }

  protected setOptionLabel(index: number, at: number, label: string): void {
    const held = this.actions()[index];
    if (held?.kind !== 'choice') return;
    this.replace(index, this.withOption(held, at, { label }));
  }

  protected setWeight(index: number, at: number, weight: string): void {
    const held = this.actions()[index];
    if (held?.kind !== 'random') return;
    this.replace(index, this.withLot(held, at, { weight: clampSwitchWeight(weight) }));
  }

  /** Puts the list a button of a question or a lot of a draw holds in place of the one it held. */
  protected setArmList(index: number, at: number, list: SwitchAction[]): void {
    const held = this.actions()[index];
    if (held?.kind === 'choice') this.replace(index, this.withOption(held, at, { actions: list }));
    if (held?.kind === 'random') this.replace(index, this.withLot(held, at, { actions: list }));
  }

  /** Adds a button to a question, or a lot to a draw, holding nothing yet, up to the most there may be. */
  protected addArm(index: number): void {
    const held = this.actions()[index];
    if (held?.kind === 'choice' && held.options.length < MAX_SWITCH_CHOICES) {
      this.replace(index, { ...held, options: [...held.options, { label: '', actions: [], extra: {} }] });
    }
    if (held?.kind === 'random' && held.lots.length < MAX_SWITCH_LOTS) {
      this.replace(index, { ...held, lots: [...held.lots, { weight: 1, actions: [], extra: {} }] });
    }
  }

  /**
   * Takes a button out of a question, or a lot out of a draw, with what it holds, down to the fewest
   * there may be: a question of fewer than two buttons is no choice, nor a draw of fewer than two lots.
   */
  protected removeArm(index: number, at: number): void {
    const held = this.actions()[index];
    if (held?.kind === 'choice' && held.options.length > MIN_SWITCH_CHOICES) {
      this.replace(index, { ...held, options: held.options.filter((_, kept) => kept !== at) });
    }
    if (held?.kind === 'random' && held.lots.length > MIN_SWITCH_CHOICES) {
      this.replace(index, { ...held, lots: held.lots.filter((_, kept) => kept !== at) });
    }
  }

  private withOption(
    held: SwitchChoiceAction,
    at: number,
    change: Partial<SwitchChoiceAction['options'][number]>
  ): SwitchChoiceAction {
    return { ...held, options: held.options.map((option, kept) => (kept === at ? { ...option, ...change } : option)) };
  }

  private withLot(held: SwitchRandom, at: number, change: Partial<SwitchRandom['lots'][number]>): SwitchRandom {
    return { ...held, lots: held.lots.map((lot, kept) => (kept === at ? { ...lot, ...change } : lot)) };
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

  protected replace(index: number, action: SwitchAction): void {
    this.actionsChange.emit(this.actions().map((held, at) => (at === index ? action : held)));
  }
}

/** The cells of a table, or null for one with no cells to count. */
function gridOf(table: GameTable): CellGrid | null {
  if (table.gridSize <= 0 || table.width <= 0 || table.height <= 0) return null;
  return cellGridOf(table.width, table.height, table.gridSize, table.gridType);
}
