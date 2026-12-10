import { NgClass, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BattleLaunchService } from '@axe/application/battle/battle-launch.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { StatusAilmentService } from '@axe/application/character/status-ailment.service';
import { CharacterMacroService } from '@axe/application/chat/character-macro.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ChatPaletteWriteService } from '@axe/application/chat/chat-palette-write.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { ChatTabNameService } from '@axe/application/chat/chat-tab-name.service';
import { VisibleChatTabsService } from '@axe/application/chat/visible-chat-tabs.service';
import { DiceBotCatalogService } from '@axe/application/dice/dice-bot-catalog.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { closeWhenOffTheTable } from '@axe/application/ui/close-when-off-the-table';
import { PanelOption, PanelService } from '@axe/application/ui/panel.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { emitPiecesDefeated } from '@axe/core/event/domain-events';
import { Logger } from '@axe/core/logging/logger';
import { getMyPeerId } from '@axe/core/network/peer-context-source';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { watchFalls } from '@axe/domain/battle/battle-falls';
import { BattleTake } from '@axe/domain/battle/battle-take';
import { type ElementValueField, writeElementField } from '@axe/domain/character/alias-mate-follow';
import { BUFF_COLORS, resolveBuffColor } from '@axe/domain/character/buff-appearance';
import { BUFF_KINDS, type BuffKind, buffKindFrom } from '@axe/domain/character/buff-kind';
import { ControllerResourcePick, controllerShowsResource } from '@axe/domain/character/controller-resource-pick';
import { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { type ResourceCatalogEntry, resourceCatalogOf } from '@axe/domain/character/resource-catalog';
import { isChangeableElementType } from '@axe/domain/character/status-accessor';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatPalette } from '@axe/domain/chat/chat-palette';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { canRoleSpeakTab } from '@axe/domain/chat/chat-tab-permission';
import { tellThoseWhoMaySee } from '@axe/domain/chat/game-master-lines';
import { PaletteRow, paletteRowsOf } from '@axe/domain/chat/palette-rows';
import { DataElement } from '@axe/domain/data/data-element';
import { DataSummarySetting, SortOrder } from '@axe/domain/data/data-summary-setting';
import { RESOURCE_SLOTS, type ResourceSlot } from '@axe/domain/data/resource-slot';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { ControllerInputComponent } from '@axe/features/controller/controller-input/controller-input.component';
import {
  addBuffRound,
  buffRemovalLineOf,
  chosenKindMark,
  decreaseBuffRound,
  deleteZeroRoundBuffs,
  parseBuffInput,
  type ParsedBuffInput,
  pileBuffRound,
  RemoteControllerSelect,
} from '@axe/features/controller/remote-controller/remote-controller-buff';
import {
  getGameObjects,
  getInventory,
  getInventoryTags,
  getTabTitleKey,
  getTargetCharacters,
  shownChangeDetail,
} from '@axe/features/controller/remote-controller/remote-controller-helpers';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { askPanelNarrowBelow, injectPanelBodyFit } from '@axe/ui/components/ui-panel/panel-body';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';
import GameSystemClass from 'bcdice/lib/game_system';

export type MobileSection = 'targets' | 'buff' | 'resource';

const SLOT_LABEL_KEYS: Record<ResourceSlot, string> = {
  now: 'feature.controller.remote.slotNow',
  max: 'feature.controller.remote.slotMax',
  maxBase: 'feature.controller.remote.slotMaxBase',
  maxCorrection: 'feature.controller.remote.slotMaxCorrection',
  minBase: 'feature.controller.remote.slotMinBase',
  minCorrection: 'feature.controller.remote.slotMinCorrection',
};

/** How soon a second click on the same palette line counts with the first, sending the line. */
const PALETTE_DOUBLE_CLICK_MS = 400;

/**
 * How wide the body of the panel is at the least for the controller to stand its means of sending
 * beside the pieces to aim at, in px: the column of the one, 22em, and room to read the other's rows.
 */
const SIDE_BY_SIDE_FROM_PX = 600;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'remote-controller',
  templateUrl: './remote-controller.component.html',
  imports: [
    TextTooltipDirective,
    FormsModule,
    ControllerInputComponent,
    NgClass,
    NgTemplateOutlet,
    SafePipe,
    UiEmptyStateComponent,
    TranslocoModule,
  ],
})
export class RemoteControllerComponent {
  /**
   * Whether this reader may change a piece listed here from its row: one they may handle
   * (`RolePermissionService.canHandle`), as a player the room keeps to their own pieces may not
   * another's. What the panel does to the pieces aimed at, from the box at its foot, is not asked this.
   */
  protected mayHandle(object: unknown): boolean {
    return this.rolePermission.canHandle(object);
  }

  /**
   * Writes a value typed into a field of a piece, and carries it to the items sharing an alias with it,
   * where this reader may change the piece ({@link mayHandle}).
   */
  protected writeField(element: DataElement, field: ElementValueField, value: number | string): void {
    if (this.mayHandle(element)) writeElementField(element, field, value);
  }

  protected readonly isCompact = inject(ViewportService).isCompact;
  private readonly panelFit = injectPanelBodyFit();
  /**
   * Whether the controller is laid out as on a phone: its means of sending over a switch between the
   * pieces to aim at, the buffs and the resources, one of them shown at a time. So it is on a phone,
   * and in a panel too narrow to stand the two side by side (`SIDE_BY_SIDE_FROM_PX`).
   */
  protected readonly stacked = computed(() => this.isCompact() || this.panelFit().narrow);
  readonly chatMessageService = inject(ChatMessageService);
  private readonly characterMacro = inject(CharacterMacroService);
  private readonly speakers = inject(ChatSpeakerService);
  private readonly panelService = inject(PanelService);
  private readonly inventoryService = inject(GameObjectInventoryService);
  private readonly disclosureService = inject(DisclosureService);
  private readonly vision = inject(VisionService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly objectStore = inject(ObjectStore);
  private readonly selectionSignalService = inject(SelectionSignalService);
  private readonly uiSignalService = inject(UiSignalService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly t = inject(TRANSLATE_FN);
  protected readonly tabNames = inject(ChatTabNameService);
  private readonly battle = inject(BattleLaunchService);
  private readonly names = inject(PieceNameService);
  private readonly statusAilments = inject(StatusAilmentService);
  private readonly paletteWrite = inject(ChatPaletteWriteService);
  protected readonly rolePermission = inject(RolePermissionService);

  /**
   * Whether a change made from here is played on the battle stage too, the character the panel
   * works for striking the targets. Remembered in this browser.
   */
  readonly battleOnChange = signal(readLocal(STORAGE_KEYS.battleCutInRemote) === 'on');

  /** Turns playing changes on the battle stage on or off, and remembers it in this browser. */
  setBattleOnChange(on: boolean): void {
    this.battleOnChange.set(on);
    writeLocal(STORAGE_KEYS.battleCutInRemote, on ? 'on' : 'off');
  }

  /**
   * Plays the battle stage for the room with nothing changing: the character the panel works for
   * strikes the targets, or, with none ticked, the other side of the master's lineup.
   */
  playBattle(): void {
    if (!this.rolePermission.canEditTabletop()) return;
    const attacker = this.character();
    const defenders = this.getTargetCharacters(true).filter((target) => target !== attacker);
    const scene = !attacker
      ? null
      : defenders.length > 0
        ? this.battle.play({ attacker, defenders }, 'everywhere')
        : this.battle.playLineupAs(attacker, 'everywhere');
    this.errorMessageController = scene ? '' : this.t('feature.controller.remote.battleNoBout');
  }

  /**
   * The translated name of a part of a resource, such as its current or maximum value, for the slot
   * buttons.
   */
  slotLabel(slot: ResourceSlot): string {
    return this.t(SLOT_LABEL_KEYS[slot]);
  }

  /**
   * The selected character's remote controller palette, whose lines fill the palette list; null
   * before a character is chosen.
   */
  get palette(): ChatPalette | null {
    return this.character()?.remoteController ?? null;
  }

  private _gameSystem!: GameSystemClass;

  /**
   * The id of the dice bot loaded for the panel, empty until one has loaded.
   *
   * Setting it loads that game system in the background and stores its id on the selected
   * character's remote controller palette once it arrives, unless this seat may not rewrite the
   * palette.
   */
  get gameType(): string {
    return this._gameSystem == null ? '' : this._gameSystem.ID;
  }
  set gameType(gameType: string) {
    DiceBot.loadGameSystemAsync(gameType)
      .then((gameSystem) => {
        this._gameSystem = gameSystem;
        const palette = this.character()?.remoteController;
        if (palette) this.paletteWrite.setDiceBot(palette, gameSystem.ID);
      })
      .catch((reason) => Logger.warn('[RemoteController] failed to load the dice bot', gameType, reason));
  }

  /**
   * The identifier of the character the panel works for; setting it switches the panel to that
   * character.
   */
  get sendFrom(): string {
    return this.character()?.identifier ?? '';
  }
  set sendFrom(sendFrom: string) {
    this.onSelectedCharacter(sendFrom);
  }

  private readonly diceBotCatalog = inject(DiceBotCatalogService);

  /** Every dice bot the app knows, as the catalog lists them. */
  get diceBotInfos() {
    return this.diceBotCatalog.infos();
  }

  readonly chatTab = computed(() => {
    this.objectChange.versionOf(this.chatTabidentifier())();
    this.objectChange.collectionOf('chat-tab')();
    return this.objectStore.get<ChatTab>(this.chatTabidentifier())!;
  });

  private readonly visibleChatTabs = inject(VisibleChatTabsService).tabs;

  /**
   * The tabs the panel may send its word to: those this seat's role may read and speak in, which
   * leaves out the system tab, where nobody speaks.
   */
  readonly sendableChatTabs = computed(() => {
    const tabs = this.visibleChatTabs();
    this.objectChange.trackMyCursor();
    const role = PeerCursor.myRole;
    return tabs.filter((tab) => canRoleSpeakTab(tab, role));
  });
  /** This user's own cursor. */
  get myPeer(): PeerCursor {
    return PeerCursor.myCursor;
  }
  /** Every peer cursor in the room. */
  get otherPeers(): PeerCursor[] {
    return this.objectStore.getObjects(PeerCursor);
  }

  constructor() {
    askPanelNarrowBelow(() => SIDE_BY_SIDE_FROM_PX);
    // Made a guest meanwhile, the seat may no longer write what this panel writes.
    closeWhenOffTheTable();
    // The title names the piece as this seat is told it, so it follows the piece and the seat's role.
    effect(() => {
      const character = this.character();
      if (character) this.objectChange.versionOf(character.identifier)();
      this.objectChange.trackMyCursor();
      untracked(() => this.updatePanelTitle());
    });
    this.chatTabidentifier.set(this.sendableChatTabs()[0]?.identifier ?? '');
    // A tab gone, or one this seat may no longer speak in, gives way to the first it may.
    effect(() => {
      const sendable = this.sendableChatTabs();
      const current = this.chatTabidentifier();
      if (!sendable.some((tab) => tab.identifier === current)) {
        untracked(() => this.chatTabidentifier.set(sendable[0]?.identifier ?? ''));
      }
    });
    effect(() => {
      const dicebot = this.character()?.remoteController?.dicebot ?? '';
      if (0 < dicebot.length) {
        untracked(() => (this.gameType = dicebot));
      }
    });
    effect(() => {
      this.counterChoices();
      untracked(() => this.dropChosenIfGone());
    });
    this.objectChange.objectDeleted$.subscribe((e) => {
      if (this.character() && this.character()!.identifier === e.identifier) {
        this.panelService.close();
      }
    }, this.destroyRef);
    this.objectChange.networkOpen$.subscribe(() => {
      this.inventoryTypes.set(['table', 'common', getMyPeerId(), 'graveyard']);
      if (!this.inventoryTypes().includes(this.selectTab())) {
        this.selectTab.set(getMyPeerId());
      }
    }, this.destroyRef);
    this.inventoryTypes.set(['table', 'common', getMyPeerId(), 'graveyard']);
    this.destroyRef.onDestroy(() => {
      if (this.isEdit() && !this.panelService.isWithdrawn) this.toggleEditMode();
    });
  }

  /** The name of the data item the room's inventory is sorted by. */
  get sortTag(): string {
    return this.inventoryService.sortTag;
  }
  set sortTag(sortTag: string) {
    this.inventoryService.sortTag = sortTag;
  }
  /** Whether the room's inventory sorts ascending or descending. */
  get sortOrder(): SortOrder {
    return this.inventoryService.sortOrder;
  }
  set sortOrder(sortOrder: SortOrder) {
    this.inventoryService.sortOrder = sortOrder;
  }
  /** The display items the room's inventory list shows, as typed. */
  get dataTag(): string {
    return this.inventoryService.dataTag;
  }
  set dataTag(dataTag: string) {
    this.inventoryService.dataTag = dataTag;
  }
  /** The room's inventory display items, one name each. */
  get dataTags(): string[] {
    return this.inventoryService.dataTags;
  }

  /** The translated name of the inventory's current sort direction. */
  get sortOrderName(): string {
    return this.sortOrder === SortOrder.ASC
      ? this.t('feature.inventory.list.sortAsc')
      : this.t('feature.inventory.list.sortDesc');
  }

  /** The display item name that stands for a line break in a row of the target list. */
  get newLineString(): string {
    return this.inventoryService.newLineString;
  }
  readonly controllerInputComponent = viewChild.required<ControllerInputComponent>('controllerInput');
  readonly paletteListRef = viewChild<ElementRef<HTMLDivElement>>('paletteList');
  readonly character = signal<GameCharacter | null>(null);

  readonly selectedLine = signal<number>(-1);

  readonly paletteRows = computed((): PaletteRow[] => {
    const char = this.character();
    const palette = char?.remoteController ?? null;
    if (!palette) return [];
    this.objectChange.versionOf(palette.identifier)();
    return paletteRowsOf(palette.getPalette());
  });

  errorMessageBuff = '';
  errorMessageController = '';

  readonly text = signal('');

  readonly buffAreaIsHide = signal(false);
  readonly controllerAreaIsHide = signal(false);

  readonly buffSectionOpen = signal(true);
  readonly buffColors = BUFF_COLORS;
  readonly buffColorId = signal('');

  readonly buffKinds = BUFF_KINDS;
  /** The kind picked on the form by hand, or null while the choice is left as it came. */
  readonly buffKindPicked = signal<BuffKind | null>(null);
  /**
   * The kind the choice shows: the one picked by hand, or, left as it came, the kind the name typed
   * makes the buff, the kind a state the room keeps is registered as and a buff for anything else
   * (see `buffKindFrom`). A kind written on the line itself still wins over it.
   */
  readonly buffKind = computed<BuffKind>(() => {
    const name = parseBuffInput(this.text().trim())?.buffname ?? '';
    return this.buffKindPicked() ?? buffKindFrom(null, name, this.statusAilments.ailments());
  });
  readonly counterSectionOpen = signal(true);

  readonly chatTabidentifier = signal('');
  remoteNumber = 0;

  recoveryLimitFlag = false;
  recoveryLimitFlagMin = false;
  readonly remoteControllerSelect = signal<RemoteControllerSelect>({ name: '', nowOrMax: 'now', dispName: '' });
  readonly isEdit = signal(false);
  editPalette = '';

  private doubleClickTimer: ReturnType<typeof setTimeout> | null = null;

  readonly inventoryTypes = signal<string[]>(['table', 'common', 'graveyard']);
  readonly selectTab = signal('table');

  readonly mobileSection = signal<MobileSection>('targets');
  protected readonly mobileSections: readonly { readonly id: MobileSection; readonly labelKey: string }[] = [
    { id: 'targets', labelKey: 'feature.controller.remote.mobileTargetsTab' },
    { id: 'buff', labelKey: 'feature.controller.remote.mobileBuffTab' },
    { id: 'resource', labelKey: 'feature.controller.remote.mobileResourceTab' },
  ];

  protected targetNames(): string {
    return this.getTargetCharacters(true)
      .map((character) => this.shownName(character))
      .join('、');
  }

  /** Flips the sign of the amount the change button adds, from the plus-minus button. */
  reverseValue() {
    this.remoteNumber = -this.remoteNumber;
  }

  /** Picks the colour the next buff is given; picking the colour already chosen clears it. */
  selectBuffColor(id: string): void {
    this.buffColorId.update((current) => (current === id ? '' : id));
  }

  /**
   * Puts the buff typed into the buff field on every ticked target and announces it in the chat,
   * from Enter or the add button.
   *
   * A colour chosen in the panel is added unless the typed line names one, and so is the kind picked
   * there, as {@link chosenKindMark} reads it. A `+` in front of the
   * name adds the line's number to a buff of that name already standing, and `++` lengthens it by
   * the rounds as well. Empty text does nothing, and with no ticked target an error is shown
   * instead.
   */
  sendBuffChat(event: KeyboardEvent | null): void {
    if (event) event.preventDefault();
    const typed = this.typedBuffAndTargets();
    if (!typed) return;
    const { parsed, targets: gameCharacters } = typed;
    const ci = this.controllerInputComponent();
    const parts = gameCharacters.map((o) => `[${saidNameOf(o)}]`).join('');
    const appearance = { ...parsed.appearance };
    let bufftext = parsed.bufftext;
    if (appearance.color === undefined && this.buffColorId().length > 0) {
      appearance.color = resolveBuffColor(this.buffColorId());
      bufftext += `/${this.buffColorId()}`;
    }
    const kind = chosenKindMark(appearance, this.buffKindPicked(), parsed.buffname, this.statusAilments.ailments());
    if (kind) {
      appearance.kind = kind;
      bufftext += `/${this.t(`feature.character.buff.kind_${kind}`)}`;
    }
    if (parsed.piles === 'none') addBuffRound(gameCharacters, parsed.buffname, parsed.sub, parsed.round, appearance);
    else pileBuffRound(gameCharacters, parsed.piles, parsed.buffname, parsed.sub, parsed.round, appearance);
    const message =
      parsed.piles === 'none'
        ? 'feature.controller.remote.addBuffMessage'
        : 'feature.controller.remote.stackBuffMessage';
    this.announce(this.t(message, { buff: bufftext, targets: parts }), {
      portraitIndex: ci.portraitIndex(),
      color: ci.selectChatColor,
    });
    this.errorMessageBuff = '';
    this.text.set('');
  }

  /**
   * Takes the buff named in the buff field off every ticked target, from the remove button.
   *
   * The panel's character says `t&name-` aimed at the targets, into the panel's tab, through the
   * same sending a palette line goes through, so the chat's own command takes the buff off, puts
   * back what it moved and reports it, a name none of them wears included, just as the command typed
   * into the chat does. The name is the first word of the field, read as the add button reads
   * it; a name the chat would read as another command (see {@link buffRemovalLineOf}) is refused
   * with the reason shown. The button may be pressed as the add button may: empty text does
   * nothing, and with no ticked target an error is shown instead.
   */
  removeBuffChat(): void {
    const typed = this.typedBuffAndTargets();
    if (!typed) return;
    const name = typed.parsed.buffname;
    const line = buffRemovalLineOf(name);
    if (!line) {
      this.errorMessageBuff = this.t('feature.controller.remote.removeNotAName', { name });
      return;
    }
    const tab = this.sendableChatTabs().find((candidate) => candidate.identifier === this.chatTabidentifier());
    const speaker = this.character();
    if (!tab || !speaker) return;
    const ci = this.controllerInputComponent();
    this.characterMacro.send(speaker, line, {
      tab,
      gameSystem: this._gameSystem,
      sendFrom: this.speakingAs(),
      portraitIndex: ci.portraitIndex(),
      color: ci.selectChatColor,
      bubbles: null,
      targets: typed.targets,
    });
    this.errorMessageBuff = '';
    this.text.set('');
  }

  /**
   * The line typed into the buff field, read as a buff, and the ticked targets the add and remove
   * buttons act on; null where there is nothing to act with, having shown an error where it is the
   * targets that are missing.
   */
  private typedBuffAndTargets(): { parsed: ParsedBuffInput; targets: GameCharacter[] } | null {
    const parsed = parseBuffInput(this.text().trim());
    if (!parsed) return null;
    const targets = this.getTargetCharacters(true);
    if (targets.length <= 0) {
      this.errorMessageBuff = this.t('feature.controller.remote.noTarget');
      return null;
    }
    return { parsed, targets };
  }

  /**
   * Points the change buttons at a data item and the part of it they move, with the name the chat
   * line calls it by.
   */
  remoteSelect(name: string, nowOrMax: ResourceSlot, dispName: string) {
    this.remoteControllerSelect.set({ name, nowOrMax, dispName });
  }

  /** Whether this is the item the buttons are pointing at. */
  isChosenName(name: string): boolean {
    return this.remoteControllerSelect().name === name;
  }

  /** Whether this is the part of it they would move. */
  isChosenSlot(slot: ResourceSlot): boolean {
    return this.remoteControllerSelect().nowOrMax === slot;
  }

  /**
   * Points the buttons at an item.
   *
   * The slot stays where it stood, so a table working through a row of pieces keeps moving
   * the same part of each; an item that has only its value to write to takes that.
   */
  chooseResource(choice: ResourceCatalogEntry): void {
    const slot = choice.isResource ? this.remoteControllerSelect().nowOrMax : 'now';
    this.remoteSelect(choice.name, slot, this.displayNameOf(choice, slot));
  }

  /**
   * Switches which part of the chosen item the change buttons move; does nothing before an item is
   * chosen.
   */
  chooseSlot(slot: ResourceSlot): void {
    const choice = this.chosenChoice();
    if (!choice) return;
    this.remoteSelect(choice.name, slot, this.displayNameOf(choice, slot));
  }

  /** How the operation reads in the chat line: the item, and which part of it was moved. */
  private displayNameOf(choice: ResourceCatalogEntry, slot: ResourceSlot): string {
    if (!choice.isResource) return choice.name;
    return this.t('feature.controller.remote.slotName', { name: choice.name, slot: this.slotLabel(slot) });
  }

  /**
   * Names the selected character in the panel's title, or shows the plain title when none is
   * selected.
   */
  updatePanelTitle() {
    const char = this.character();
    this.panelService.title = char
      ? this.t('feature.controller.remote.panelTitleWithName', { name: this.shownName(char) })
      : this.t('feature.controller.remote.panelTitle');
  }

  /**
   * Switches the panel to the character with this identifier and loads its dice bot.
   *
   * A character this user may not view, or that the room does not let them speak as, is ignored.
   * Palette editing in progress is finished first, which saves the edited text.
   */
  onSelectedCharacter(identifier: string) {
    const object = this.objectStore.get(identifier);
    if (object instanceof GameCharacter && !this.disclosureService.canView(object)) return;
    if (!this.speakers.maySpeakAs(identifier)) return;
    if (this.isEdit()) {
      this.toggleEditMode();
    }
    if (object instanceof GameCharacter) {
      this.character.set(object);
      this.panelService.about.set(object);
      const gameType = object.remoteController ? object.remoteController.dicebot : '';
      if (0 < gameType.length) {
        this.gameType = gameType;
      }
    }
    this.updatePanelTitle();
  }

  /** Puts a palette line into the buff field. */
  selectPalette(line: string) {
    this.text.set(line);
  }

  /**
   * Puts a palette line into the buff field; clicking the same line again within `PALETTE_DOUBLE_CLICK_MS` sends it as
   * a buff.
   */
  clickPalette(line: string) {
    if (this.doubleClickTimer && this.text() === line) {
      clearTimeout(this.doubleClickTimer);
      this.doubleClickTimer = null;
      this.sendBuffChat(null);
    } else {
      this.text.set(line);
      this.doubleClickTimer = setTimeout(() => {
        this.doubleClickTimer = null;
      }, PALETTE_DOUBLE_CLICK_MS);
    }
  }

  /** Clears the highlighted palette row. */
  resetPaletteSelect() {
    this.selectedLine.set(-1);
  }

  /**
   * Opens the palette's text for editing, or writes the edited text back to the palette when
   * editing ends.
   *
   * Editing also ends when the panel switches character or closes, so an edit is never lost. A seat
   * that may not rewrite the palette opens nothing, and writes nothing back, as when it was made a
   * guest mid-edit and the panel closes.
   */
  toggleEditMode() {
    if (!this.isEdit() && !this.paletteWrite.mayWrite(this.palette)) return;
    this.isEdit.set(!this.isEdit());
    if (!this.palette) return;
    if (this.isEdit()) this.editPalette = this.palette.value + '';
    else this.paletteWrite.writeLines(this.palette, this.editPalette);
  }

  /** The translated name of an inventory tab. */
  getTabTitle(inventoryType: string) {
    return this.t(getTabTitleKey(inventoryType));
  }

  /**
   * The inventory behind a tab: the table, this user's personal inventory, the graveyard, or the
   * shared one.
   */
  getInventory(inventoryType: string) {
    return getInventory(inventoryType, this.inventoryService);
  }

  /**
   * The pieces listed under an inventory tab, re-read as the inventory, files, characters or this
   * user's cursor change. A piece this user may not view is listed too, by its name and picture
   * alone, so it can still be ticked as a target; one the table does not draw for them, in the dark,
   * under the fog or in stealth, is not listed at all.
   */
  getGameObjects(inventoryType: string): TabletopObject[] {
    this.inventoryService.inventoryVersion();
    this.objectChange.fileVersion();
    this.objectChange.collectionOf('character')();
    this.objectChange.trackMyCursor();
    return getGameObjects(inventoryType, this.inventoryService).filter(
      (object) => !(object instanceof GameCharacter) || this.vision.mayBeListed(object)
    );
  }

  /** A piece's name in the target list as this user may be told it: one whose name is kept from them goes unnamed. */
  shownName(object: TabletopObject): string {
    return this.names.shown(object);
  }

  /**
   * Whether this user may see what a piece in the target list holds; only characters can be hidden
   * from them.
   */
  canView(object: TabletopObject): boolean {
    return object instanceof GameCharacter ? this.disclosureService.canView(object) : true;
  }

  /**
   * What the pieces being operated on carry between them.
   *
   * The buttons follow those pieces rather than the one the panel belongs to: an item is
   * operated on by name, so one the reader's own piece happens not to have is still theirs to
   * move on somebody else's, and one added to a sheet mid-session is there as soon as it is.
   * With nothing picked out yet, the whole tab stands in, so the buttons are there before the
   * first target is.
   */
  readonly counterChoices = computed<ResourceCatalogEntry[]>(() => {
    const characters = this.resourceTargets();
    for (const character of characters) this.objectChange.versionOf(character.identifier)();
    this.objectChange.versionOf(DataSummarySetting.instance.identifier)();
    const pick = this.controllerResources();
    return resourceCatalogOf(characters, { listFirst: this.dataTags }).filter((choice) =>
      controllerShowsResource(pick, choice.name)
    );
  });

  /**
   * The items the room lets its remotes show, or null for every one, as picked in the room
   * settings.
   */
  readonly controllerResources = computed<ControllerResourcePick>(() => {
    this.objectChange.versionOf('Config')();
    return Config.instance.controllerResources;
  });

  /**
   * The pieces whose items name the buttons: the ticked ones this user may view, or with none of
   * those, every one in the tab they may view. A piece whose contents are kept from them is still
   * operated on, but by the names the others carry, so its own never reach the buttons.
   */
  private resourceTargets(): GameCharacter[] {
    const targeted = this.getTargetCharacters(true).filter((character) => this.canView(character));
    return targeted.length > 0 ? targeted : this.getTargetCharacters(false);
  }

  /** The item the buttons point at, as it stands among what the pieces carry. */
  readonly chosenChoice = computed<ResourceCatalogEntry | null>(() => {
    const name = this.remoteControllerSelect().name;
    if (name === '') return null;
    return this.counterChoices().find((choice) => choice.name === name) ?? null;
  });

  /**
   * The parts of the chosen item that can be moved.
   *
   * A resource answers to every one of them; anything else has its value alone, and is left
   * without a row of slots to read past.
   */
  readonly chosenSlots = computed<readonly ResourceSlot[]>(() =>
    this.chosenChoice()?.isResource ? RESOURCE_SLOTS : []
  );

  /** Lets go of a chosen item the pieces no longer carry, so the buttons and the act agree. */
  dropChosenIfGone(): void {
    const chosen = this.remoteControllerSelect();
    if (chosen.name === '') return;
    if (!this.counterChoices().some((choice) => choice.name === chosen.name)) this.remoteSelect('', 'now', '');
  }

  /**
   * The data elements the target list shows for a character, re-read when the character changes.
   *
   * They are the inventory's display items, less any value or resource the room has not picked for
   * its remotes. A check box, or a line break between the items, stays where it is.
   */
  getInventoryTags(gameObject: GameCharacter): (DataElement | null)[] {
    this.objectChange.versionOf(gameObject.identifier)();
    const pick = this.controllerResources();
    return getInventoryTags(gameObject, this.inventoryService).filter(
      (element) =>
        element === null ||
        element.name === this.newLineString ||
        !isChangeableElementType(element.type) ||
        controllerShowsResource(pick, element.name)
    );
  }

  /**
   * Whom the panel speaks as: the character it works for, where the room lets this seat speak as it,
   * else the reader themselves, as what the panel did is told all the same.
   */
  private speakingAs(): string {
    const character = this.character();
    if (character && this.speakers.maySpeakAs(character.identifier)) return character.identifier;
    return PeerCursor.myCursor?.identifier ?? '';
  }

  /** Everything this panel says is already worked out, so none of it is evaluated again. */
  private announce(text: string, options: { portraitIndex: number; color?: string }): ChatMessage | null {
    // Without a tab it may speak in, the panel says nothing rather than fall back on another.
    const tab = this.sendableChatTabs().find((candidate) => candidate.identifier === this.chatTabidentifier());
    if (!tab) return null;
    return this.characterMacro.announce(this.character(), text, {
      tab,
      gameSystem: this._gameSystem,
      sendFrom: this.speakingAs(),
      portraitIndex: options.portraitIndex,
      color: options.color ?? '#000000',
      bubbles: null,
    });
  }
  /**
   * Tells those who may see what the pieces keep back what a line said to everyone says in full, as a
   * line of the tool's own: the change to the pieces whose contents are kept from anyone, with what
   * is left of them.
   */
  private tellThoseWhoMaySee(said: ChatMessage, text: string, pieces: readonly GameCharacter[]): void {
    const tab = this.sendableChatTabs().find((candidate) => candidate.identifier === said.tabIdentifier);
    if (!tab) return;
    tellThoseWhoMaySee(
      tab,
      {
        identifier: '',
        tabIdentifier: tab.identifier,
        from: 'System',
        timestamp: said.timestamp + 1,
        imageIdentifier: '',
        tag: 'system',
        name: said.name,
        text,
      },
      text,
      pieces
    );
  }

  /**
   * The characters in the selected tab that the panel's operations apply to: only the ticked ones
   * with `checkedOnly`, otherwise all of those this user may view, as one they may not is taken only
   * where they ticked it.
   */
  getTargetCharacters(checkedOnly: boolean): GameCharacter[] {
    this.uiSignalService.targetChange();
    const listed = this.getGameObjects(this.selectTab());
    const objectList = checkedOnly ? listed : listed.filter((object) => this.canView(object));
    return getTargetCharacters(objectList, checkedOnly);
  }

  /**
   * Steps every buff on the characters in the selected tab down a round and announces which
   * characters it touched.
   *
   * With `checkedOnly` only ticked characters are affected. Nothing happens without a chat tab or
   * without any character to act on.
   */
  remoteDecBuffRound(checkedOnly: boolean) {
    if (!this.chatTab()) return;
    const targets = decreaseBuffRound(this.getTargetCharacters(checkedOnly));
    if (!targets) return;
    this.announce(this.t('feature.controller.remote.decBuffRoundMessage', { targets }), {
      portraitIndex: this.controllerInputComponent().portraitIndex(),
    });
  }

  /**
   * Steps the buffs on the ticked characters down a round, from the button for selected targets.
   */
  decBuffRoundSelect() {
    this.remoteDecBuffRound(true);
  }

  /**
   * Steps the buffs on every character in the selected tab down a round, from the button for all.
   */
  decBuffRoundAll() {
    this.remoteDecBuffRound(false);
  }

  /**
   * Clears the buffs that have run out on the characters in the selected tab and announces which
   * characters it touched.
   *
   * With `checkedOnly` only ticked characters are affected. Nothing happens without a chat tab or
   * without any character to act on.
   */
  remoteBuffDeleteZeroRound(checkedOnly: boolean) {
    if (!this.chatTab()) return;
    const targets = deleteZeroRoundBuffs(this.getTargetCharacters(checkedOnly));
    if (!targets) return;
    this.announce(this.t('feature.controller.remote.deleteZeroBuffMessage', { targets }), {
      portraitIndex: this.controllerInputComponent().portraitIndex(),
    });
  }

  /** Clears the run-out buffs on the ticked characters, from the button for selected targets. */
  deleteZeroRoundBuffSelect() {
    this.remoteBuffDeleteZeroRound(true);
  }

  /** Clears the run-out buffs on every character in the selected tab, from the button for all. */
  deleteZeroRoundBuffAll() {
    this.remoteBuffDeleteZeroRound(false);
  }

  /**
   * Adds the panel's amount to the chosen part of the chosen item on every ticked character, and
   * announces the result in the chat.
   *
   * The recovery limit options stop a value at its maximum or minimum. An error is shown instead
   * when no item is chosen or when no ticked character carries it.
   */
  remoteChangeValue() {
    const gameCharacters = this.getTargetCharacters(true);
    const chosen = this.remoteControllerSelect();
    if (chosen.name === '') {
      this.errorMessageController = this.t('feature.controller.remote.noChangeTarget');
      return;
    }
    const take = this.takeBattle(gameCharacters);
    const fallen = watchFalls(gameCharacters);
    const parts: string[] = [];
    const shownParts: string[] = [];
    const name = chosen.name;
    const nowOrMax = chosen.nowOrMax;
    const addValue = this.remoteNumber;
    for (const object of gameCharacters) {
      const report = object.status.changeValue(
        name,
        nowOrMax,
        addValue,
        this.recoveryLimitFlagMin,
        this.recoveryLimitFlag
      );
      parts.push(report);
      shownParts.push(shownChangeDetail(object, report, name, nowOrMax));
    }
    const text = parts.join('');
    if (text !== '') {
      const sign = this.remoteNumber < 0 ? '' : '+';
      const messageOf = (detail: string) =>
        this.t('feature.controller.remote.changeValueMessage', {
          name: chosen.dispName,
          sign,
          value: this.remoteNumber,
          detail,
        });
      const shown = shownParts.join('');
      const said = this.announce(messageOf(shown), {
        portraitIndex: this.controllerInputComponent().portraitIndex(),
        color: this.controllerInputComponent().selectChatColor,
      });
      if (said && shown !== text) {
        const kept = gameCharacters.filter((piece, index) => parts[index] !== shownParts[index]);
        this.tellThoseWhoMaySee(said, messageOf(text), kept);
      }
      if (take) this.battle.finish(take);
      const brought = fallen();
      if (brought.length > 0) {
        emitPiecesDefeated({
          messageIdentifier: said?.identifier ?? '',
          tabIdentifier: said?.tabIdentifier ?? '',
          pieces: brought,
        });
      }
      this.errorMessageController = '';
    } else {
      this.errorMessageController = this.t('feature.controller.remote.noTargetCharacter');
    }
  }

  /**
   * The targets read before a change is made to them, for the battle stage, while changes are
   * played there and there is a character to strike them. Null otherwise.
   */
  private takeBattle(targets: readonly GameCharacter[]): BattleTake | null {
    const attacker = this.character();
    if (!this.battleOnChange() || !attacker || !this.rolePermission.canEditTabletop()) return null;
    const defenders = targets.filter((target) => target !== attacker);
    return defenders.length > 0 ? this.battle.take({ attacker, defenders }) : null;
  }

  /** Opens a character's buff panel at the pointer, from the buff edit button on its row. */
  buffEdit(gameCharacter: GameCharacter) {
    const coordinate = this.pointerDeviceService.pointers[0];
    const option: PanelOption = {
      left: coordinate.x,
      top: coordinate.y,
      width: 420,
      height: 300,
    };
    option.title = this.t('feature.controller.remote.buffEditWithName', { name: this.shownName(gameCharacter) });
    this.panelService.openLazy(
      () =>
        import('@axe/features/character/game-character-buff-view/game-character-buff-view.component').then(
          (m) => m.GameCharacterBuffViewComponent
        ),
      { ...option, about: gameCharacter },
      (component) => component.character.set(gameCharacter)
    );
  }

  /**
   * Ticks or unticks every character in the selected tab as a target, from the select-all box: every
   * one whose contents the reader may view, as a piece kept from them is ticked only by its own row.
   *
   * The tick stays in this browser: `targeted` is not synced, and the change is announced only to
   * this client's views.
   */
  allBoxCheck(value: { check: boolean }) {
    const objectList = this.getGameObjects(this.selectTab());
    for (const object of objectList) {
      if (object instanceof GameCharacter && (this.canView(object) || !value.check)) {
        object.targeted = value.check;
        this.uiSignalService.notifyTargetChange(object.identifier, object.aliasName);
      }
    }
  }

  /**
   * Ticks or unticks a character as a target, from a click on its row. The tick stays in this
   * browser and is not shared with the room.
   */
  targetBlockClick(object: GameCharacter) {
    object.targeted = !object.targeted;
    this.uiSignalService.notifyTargetChange(object.identifier, object.aliasName);
  }

  /** Highlights a palette row and treats it as a click on its line, so a second click sends it. */
  onClickPaletteRow(row: PaletteRow): void {
    this.selectedLine.set(row.lineIndex);
    this.clickPalette(row.text);
  }
}
