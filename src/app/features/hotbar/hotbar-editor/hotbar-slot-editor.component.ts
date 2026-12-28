import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { pictureEffectsSaid } from '@axe/application/character/picture-effect-label';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { PortraitShelfService } from '@axe/application/character/portrait-shelf.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { EffectLibraryService } from '@axe/application/effect/effect-library.service';
import { hotbarDeedName } from '@axe/application/hotbar/hotbar-slot-name';
import { HotbarStoreService } from '@axe/application/hotbar/hotbar-store.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TabletopActionService } from '@axe/application/tabletop/tabletop-action.service';
import { getRangeMenuItems } from '@axe/application/tabletop/tabletop-action-helpers';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { clampOr } from '@axe/core/util/clamp';
import { BUFF_COLORS } from '@axe/domain/character/buff-appearance';
import { portraitElementAt } from '@axe/domain/character/character-portrait';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  PICTURE_EFFECT_PRESETS,
  pictureEffectPresetCode,
  type PictureEffectPresetId,
  pictureEffectPresetOf,
  readPictureEffects,
  writePictureEffects,
} from '@axe/domain/character/picture-effect';
import { PaletteCommandGroup, paletteCommandGroups } from '@axe/domain/chat/palette-rows';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { presetGlyphSvg } from '@axe/domain/effect/effect-shapes';
import { Hotbar } from '@axe/domain/hotbar/hotbar';
import { hotbarSlotLabel } from '@axe/domain/hotbar/hotbar-appearance';
import { emptyHotbarSlotDraft, HotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';
import {
  EFFECT_MODES,
  encodeHotbarPayload,
  HotbarPayload,
  HotbarStep,
  KEEP_INDEX,
  KEEP_SIZE,
  MAX_STEP_DELAY_MS,
  parseHotbarPayload,
  pictureEffectChangeOf,
  sameHotbarStep,
  TURN_ACTIONS,
} from '@axe/domain/hotbar/hotbar-payload';
import { findByReference } from '@axe/domain/hotbar/hotbar-reference';
import { HotbarCell } from '@axe/domain/hotbar/hotbar-size';
import { HotbarSlot } from '@axe/domain/hotbar/hotbar-slot';
import {
  HOTBAR_SLOT_KINDS,
  HotbarSlotKind,
  hotbarSlotNeedsCharacter,
  toHotbarSlotKind,
} from '@axe/domain/hotbar/hotbar-slot-kind';
import { CutIn } from '@axe/domain/media/cut-in';
import { presetSoundLabelKey, soundFileName } from '@axe/domain/media/preset-sound-labels';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { sceneCastOf } from '@axe/domain/scene/scene-cast';
import { RANGE_DEFAULT_BORDER_COLOR, RANGE_DEFAULT_FILL_COLOR } from '@axe/domain/tabletop/range';
import { rangeAimsInside } from '@axe/domain/tabletop/range-coverage';
import {
  DEFAULT_SOLID_HEIGHT,
  DEFAULT_SOLID_REACH,
  solidFitsShape,
  SolidKind,
  solidKindOf,
} from '@axe/domain/tabletop/solid/solid-kind';
import { isMenuCommandOffered, MENU_COMMANDS } from '@axe/domain/ui/menu-command';
import { CHARACTER_PANELS, DEFAULT_CHARACTER_PANEL, panelLabelKey } from '@axe/domain/ui/room-panel';
import { EffectPreviewComponent } from '@axe/features/effect/effect-preview/effect-preview.component';
import { findSlotActor } from '@axe/features/hotbar/hotbar-actor';
import { HotbarRunnerService } from '@axe/features/hotbar/hotbar-runner.service';
import { PortraitListComponent } from '@axe/ui/components/portrait-list/portrait-list.component';
import { NgSelectWindowDirective } from '@axe/ui/directives/ng-select-window.directive';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';
import { NgOptgroupTemplateDirective, NgSelectComponent } from '@ng-select/ng-select';

/**
 * A trial belongs to no cell of the bar, so what it lays out is its own to take down again.
 *
 * Nothing saved can ever sit at this cell, so a range laid by a trial is never mistaken for
 * one a slot laid - and never left behind either: the editor takes its own down when it goes.
 */
const REHEARSAL_CELL: HotbarCell = { page: -1, slotIndex: -1 };

/** What a step joining a group waits for, until the reader says otherwise. */
const DEFAULT_STEP_DELAY_MS = 300;

/** A palette line as the picker lists it, with the tab and heading it was written beneath. */
interface PalettePick {
  /** Where it stands in the palette, which tells it from another line that reads the same. */
  id: string;
  line: string;
  /** The group it was written in, counted in order, so two groups under the same heading stay apart. */
  groupIndex: number;
  /** `tab / heading`, either alone, or empty for a line written under neither. */
  group: string;
}

/** Every kind a range laid out by a slot can stand up as, flat first, as the editor offers them. */
const SOLID_CHOICES: readonly { kind: SolidKind; labelKey: string }[] = [
  { kind: '', labelKey: 'feature.inventory.sheet.solidFlat' },
  { kind: 'column', labelKey: 'feature.inventory.sheet.solidColumn' },
  { kind: 'sphere', labelKey: 'feature.inventory.sheet.solidSphere' },
  { kind: 'cone', labelKey: 'feature.inventory.sheet.solidCone' },
  { kind: 'beam', labelKey: 'feature.inventory.sheet.solidBeam' },
];

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'hotbar-slot-editor',
  templateUrl: './hotbar-slot-editor.component.html',
  imports: [
    TextTooltipDirective,
    FormsModule,
    PortraitListComponent,
    SafePipe,
    TranslocoModule,
    EffectPreviewComponent,
    NgSelectComponent,
    NgOptgroupTemplateDirective,
    NgSelectWindowDirective,
  ],
})
export class HotbarSlotEditorComponent {
  private readonly panelService = inject(PanelService);
  private readonly names = inject(PieceNameService);
  private readonly vision = inject(VisionService);
  private readonly runner = inject(HotbarRunnerService);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    // Saved, emptied or simply closed, the editor leaves nothing of its trials behind.
    this.destroyRef.onDestroy(() => this.clearRehearsal());
  }
  private readonly objectStore = inject(ObjectStore);
  private readonly language = inject(LanguageService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly audioStorage = inject(AudioStorage);
  private readonly effectLibrary = inject(EffectLibraryService);
  private readonly tabletopAction = inject(TabletopActionService);
  private readonly hotbarStore = inject(HotbarStoreService);
  private readonly chatSpeaker = inject(ChatSpeakerService);
  private readonly portraitShelves = inject(PortraitShelfService);
  private readonly permissions = inject(RolePermissionService);
  private readonly t = inject(TRANSLATE_FN);

  readonly cell = signal<HotbarCell>({ page: 0, slotIndex: 0 });
  readonly draft = signal<HotbarSlotDraft>(emptyHotbarSlotDraft());

  /**
   * The kinds a slot may be made, the scenes only for the game master, who alone puts them on and
   * whose scenes nobody else is to read the names of. A slot already of a kind keeps it listed.
   */
  readonly kinds = computed(() => {
    this.objectChange.trackMyCursor();
    const master = PeerCursor.isMyselfGameMaster;
    const current = this.kind();
    return HOTBAR_SLOT_KINDS.filter((kind) => kind !== 'scene' || master || kind === current);
  });
  /**
   * The ways an effect slot may play its effect: laying it down to stay only for a reader who may make
   * things on the table (`RolePermissionService.canMake`), as a slot that lays one for anyone else
   * would lay nothing when pressed. A slot that lays one already keeps it listed.
   */
  protected readonly effectModes = computed(() => {
    const makes = this.permissions.canMake('thing');
    const current = this.effectMode();
    return EFFECT_MODES.filter((mode) => mode !== 'field' || makes || mode === current);
  });
  protected readonly panelNames = CHARACTER_PANELS;
  protected readonly turnActions = TURN_ACTIONS;

  protected readonly colors = BUFF_COLORS;
  protected readonly icons = [
    'chat_bubble',
    'casino',
    'auto_awesome',
    'radar',
    'add_circle',
    'favorite',
    'bolt',
    'shield',
    'local_fire_department',
    'healing',
    'volume_up',
    'slideshow',
    'person',
    'article',
    'my_location',
    'skip_next',
    'star',
    'flag',
  ];

  /** What a slot of this kind can point at, so nothing has to be typed from memory. */
  protected readonly choices = computed<{ value: string; name: string }[]>(() => {
    switch (this.kind()) {
      case 'effect':
        return this.effectLibrary.shownPresets().map((preset) => ({ value: preset.name, name: preset.name }));
      case 'sound':
        this.objectChange.fileVersion();
        return [...this.audioStorage.audios]
          .map((audio) => {
            const labelKey = presetSoundLabelKey(audio.identifier);
            return { value: audio.identifier, name: labelKey ? this.t(labelKey) : soundFileName(audio.name) };
          })
          .sort((left, right) => left.name.localeCompare(right.name, this.language.currentLang()));
      case 'cutIn':
        this.objectChange.collectionOf('cut-in')();
        return this.objectStore
          .getObjects<CutIn>(CutIn)
          .map((cutIn) => ({ value: cutIn.identifier, name: cutIn.name }));
      case 'range':
        return getRangeMenuItems().map((item) => ({ value: item.typeName, name: this.t(item.menuName) }));
      default:
        return [];
    }
  });

  protected readonly picksFromList = computed(() => this.choices().length > 0);

  /** The effects a slot can play, each with the mark the effect library draws for its shape. */
  protected readonly effectChoices = computed<{ value: string; name: string; glyph: string }[]>(() => {
    if (this.kind() !== 'effect') return [];
    return this.effectLibrary.shownPresets().map((preset) => ({
      value: preset.name,
      name: preset.name,
      glyph: presetGlyphSvg(preset),
    }));
  });

  /** The effect chosen in the list, played over and over under it so it can be seen before the slot is saved. */
  protected readonly chosenEffect = computed<EffectPreset | null>(() => {
    if (this.kind() !== 'effect') return null;
    const name = this.draft().value;
    return this.effectLibrary.shownPresets().find((preset) => preset.name === name) ?? null;
  });

  /** Who the slot speaks as while it is being written, so its palette is the one on offer. */
  private readonly actingCharacter = computed<GameCharacter | null>(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const draft = this.draft();
    if (!draft.characterIdentifier.trim() && !draft.characterName.trim()) return this.chatSpeaker.current();

    const found = findSlotActor(draft, this.objectStore.getObjects<GameCharacter>(GameCharacter), (piece) =>
      this.permissions.canTakeUp(piece)
    );
    return found?.character ?? null;
  });

  /** The lines already written in that character's palette, for a slot that says something. */
  protected readonly palettePicks = computed<PaletteCommandGroup[]>(() => {
    const kind = this.kind();
    if (kind !== 'chat' && kind !== 'prefill') return [];

    const palette = this.actingCharacter()?.chatPalette ?? null;
    if (!palette) return [];
    this.objectChange.versionOf(palette.identifier)();
    return paletteCommandGroups(palette.getPalette());
  });

  /** The same lines laid out flat for the picker, in the order they are written, each carrying its group. */
  protected readonly palettePickItems = computed<PalettePick[]>(() =>
    this.palettePicks().flatMap((group, groupIndex) => {
      const label = group.tab && group.heading ? `${group.tab} / ${group.heading}` : group.tab || group.heading;
      return group.lines.map((line, lineIndex) => ({
        id: `${groupIndex}:${lineIndex}`,
        line,
        groupIndex,
        group: label,
      }));
    })
  );

  /** The line last taken from the palette, so that of two lines reading the same, the one taken is shown. */
  private readonly takenPick = signal<string | null>(null);

  /**
   * The palette line the box holds as it stands, which the picker shows as chosen: the one taken,
   * or the first that reads the same; none once it is reworded.
   */
  protected readonly pickedPaletteId = computed(() => {
    const value = this.draft().value;
    const picks = this.palettePickItems();
    const taken = picks.find((pick) => pick.id === this.takenPick() && pick.line === value);
    return (taken ?? picks.find((pick) => pick.line === value))?.id ?? null;
  });

  /** What a group of the picker shows as its heading, read from the lines in it. */
  protected readonly palettePickGroup = (_groupIndex: number, picks: PalettePick[]) => ({
    group: picks[0]?.group ?? '',
  });

  /** Only a slot that acts on a character has to say which one. */
  protected readonly needsActor = computed(() => hotbarSlotNeedsCharacter(this.kind()));

  protected readonly kind = computed<HotbarSlotKind>(() => this.draft().kind);
  protected readonly options = computed<HotbarPayload>(() => this.draft().payload);

  protected readonly effectMode = computed(() => {
    const options = this.options();
    return options.kind === 'effect' ? options.mode : 'cast';
  });
  protected readonly panelName = computed(() => {
    const options = this.options();
    return options.kind === 'panel' ? options.panel : DEFAULT_CHARACTER_PANEL;
  });
  /**
   * The menu entries a menu slot may press: every one this seat is offered, from the
   * floating menu and the toolbars alike, but not those that draw a menu of their own, nor the chat
   * tools, which are pressed on a line said in chat.
   */
  protected readonly menuChoices = computed(() => {
    const seat = this.permissions.menuSeat();
    return MENU_COMMANDS.filter(
      (command) =>
        command.action.kind !== 'custom' && command.action.kind !== 'chatTool' && isMenuCommandOffered(command, seat)
    );
  });
  /** The scenes a scene slot may put on. */
  protected readonly sceneChoices = computed(() => {
    this.objectChange.trackMyCursor();
    if (!PeerCursor.isMyselfGameMaster) return [];
    this.objectChange.collectionOf(BoardScene.aliasName)();
    return BoardScene.all().map((scene) => ({ identifier: scene.identifier, name: scene.name }));
  });
  protected readonly sceneOptions = computed(() => {
    const options = this.options();
    return options.kind === 'scene' ? options : null;
  });

  /** Whether the slot may be told to leave the pieces alone: its scene has characters, or it is told so already. */
  protected readonly sceneMovesCast = computed(() => {
    const options = this.sceneOptions();
    if (!options || options.keepCast) return options !== null;
    const scene = findByReference(BoardScene.all(), options.scene, options.sceneName)?.thing;
    if (!scene) return false;
    this.objectChange.versionOf(scene.identifier)();
    return sceneCastOf(scene.castMembers) !== null;
  });

  /** Points a scene slot at a scene, keeping the name it went by for a bar read in another room. */
  protected setScene(identifier: string): void {
    const scene = this.sceneChoices().find((choice) => choice.identifier === identifier);
    this.patchOptions({ scene: scene?.identifier ?? '', sceneName: scene?.name ?? '' });
  }

  protected readonly menuCommandKey = computed(() => {
    const options = this.options();
    return options.kind === 'menu' ? options.command : '';
  });
  protected readonly turnAction = computed(() => {
    const options = this.options();
    return options.kind === 'turn' ? options.action : 'next';
  });
  protected readonly playsLocally = computed(() => {
    const options = this.options();
    return options.kind === 'sound' && options.local;
  });
  protected readonly playsSoundOnly = computed(() => {
    const options = this.options();
    return options.kind === 'cutIn' && options.soundOnly;
  });
  /** Told to pay no heed to what is targeted, the effect plays on the piece that pressed it. */
  protected readonly effectOnSelf = computed(() => {
    const options = this.options();
    return options.kind === 'effect' && options.onSelf;
  });

  /** Every filled slot of the reader's own bar, for a group to pick its steps from. */
  protected readonly stepChoices = computed<{ step: HotbarStep; label: string; key: string; chosen: boolean }[]>(() => {
    if (this.kind() !== 'group') return [];

    this.objectChange.collectionOf(Hotbar.aliasName)();
    const hotbar = this.hotbarStore.own();
    if (!hotbar) return [];
    this.objectChange.versionOf(hotbar.identifier)();

    const taken = this.groupSteps();
    const here = this.cell();
    return hotbar.slots
      .filter((slot) => slot.slotKind !== 'group')
      .filter((slot) => slot.pageNo !== here.page || slot.slotNo !== here.slotIndex)
      .sort((left, right) => left.pageNo - right.pageNo || left.slotNo - right.slotNo)
      .map((slot) => ({
        step: { page: slot.pageNo, slotIndex: slot.slotNo, slotIdentifier: slot.identifier, delayMs: 0 },
        label: hotbarSlotLabel(
          slot.argument,
          slot.label,
          hotbarDeedName(
            { kind: slot.slotKind, argument: slot.argument, label: slot.label, payload: slot.options },
            this.t
          ) || slot.valueName
        ),
        key: `${slot.pageNo + 1}-${(slot.slotNo + 1) % 10}`,
        chosen: taken.some((step) =>
          sameHotbarStep(step, { page: slot.pageNo, slotIndex: slot.slotNo, slotIdentifier: slot.identifier })
        ),
      }));
  });

  /**
   * The steps as they will run: in order, each with what it waits for.
   *
   * The order is the reader's to set - what was chosen first is rarely what should go first -
   * and the wait belongs to the step rather than to the group, so that a blow can land a
   * moment after the swing while the shout that follows waits a breath longer.
   */
  protected readonly stepRows = computed<{ step: HotbarStep; label: string; key: string; order: number }[]>(() => {
    const choices = this.stepChoices();
    return this.groupSteps().map((step, order) => {
      const found = choices.find((choice) => sameHotbarStep(step, choice.step));
      return {
        step,
        label: found?.label ?? this.t('feature.hotbar.editor.stepGone'),
        key: found?.key ?? `${step.page + 1}-${(step.slotIndex + 1) % 10}`,
        order,
      };
    });
  });

  protected moveStep(order: number, by: number): void {
    const steps = [...this.groupSteps()];
    const to = order + by;
    if (order < 0 || order >= steps.length || to < 0 || to >= steps.length) return;
    const [held] = steps.splice(order, 1);
    steps.splice(to, 0, held);
    this.patchOptions({ steps });
  }

  protected dropStep(order: number): void {
    const steps = this.groupSteps().filter((_, index) => index !== order);
    this.patchOptions({ steps });
  }

  /** The first step runs on the press itself, so what it would wait for is nothing. */
  protected setStepDelay(order: number, delayMs: number): void {
    const held = clampOr(Math.floor(delayMs), 0, MAX_STEP_DELAY_MS, 0);
    const steps = this.groupSteps().map((step, index) => (index === order ? { ...step, delayMs: held } : step));
    this.patchOptions({ steps });
  }

  protected readonly maxStepDelay = MAX_STEP_DELAY_MS;

  /**
   * Writes down which slot each step means, as the bar has it now.
   *
   * A step found by its cell rather than by its identifier is holding an identifier from
   * another room or from before a file was read in, and saving is where it is put right.
   */
  private settleSteps(): void {
    const steps = this.groupSteps();
    if (steps.length < 1) return;

    const choices = this.stepChoices();
    const settled = steps.map((step) => {
      const found = choices.find((choice) => sameHotbarStep(step, choice.step));
      return found ? { ...step, ...found.step, delayMs: step.delayMs } : step;
    });
    this.patchOptions({ steps: settled });
  }

  protected readonly groupSteps = computed<HotbarStep[]>(() => {
    const options = this.options();
    return options.kind === 'group' ? options.steps : [];
  });

  /** A step joins the end of the list, and is moved from there to wherever it belongs. */
  protected toggleStep(step: HotbarStep, chosen: boolean): void {
    const steps = this.groupSteps().filter((held) => !sameHotbarStep(held, step));
    if (!chosen) return this.patchOptions({ steps });
    // A step joining a group that already has one waits a moment by default, rather than
    // arriving on top of what came before it.
    const delayMs = steps.length > 0 ? DEFAULT_STEP_DELAY_MS : 0;
    this.patchOptions({ steps: [...steps, { ...step, delayMs }] });
  }

  /** Whether aiming at what the range takes in aims at the piece it follows as well. */
  protected readonly takesInCaster = computed(() => {
    const options = this.options();
    return options.kind === 'range' && options.takesInCaster;
  });

  protected readonly docksToPiece = computed(() => {
    const options = this.options();
    return options.kind === 'range' ? options.dock : true;
  });
  protected readonly rangeName = computed(() => {
    const options = this.options();
    return options.kind === 'range' ? options.name : '';
  });
  protected readonly rangeLength = computed(() => {
    const options = this.options();
    return options.kind === 'range' && options.length > 0 ? options.length : null;
  });
  protected readonly rangeWidth = computed(() => {
    const options = this.options();
    return options.kind === 'range' && options.width > 0 ? options.width : null;
  });
  protected readonly rangeBorderColor = computed(() => {
    const options = this.options();
    return (options.kind === 'range' && options.borderColor) || RANGE_DEFAULT_BORDER_COLOR;
  });
  protected readonly rangeFillColor = computed(() => {
    const options = this.options();
    return (options.kind === 'range' && options.fillColor) || RANGE_DEFAULT_FILL_COLOR;
  });
  protected readonly rangeOpacity = computed(() => {
    const options = this.options();
    return options.kind === 'range' ? options.opacity : 100;
  });
  protected readonly rangeFillsOutline = computed(() => {
    const options = this.options();
    return options.kind === 'range' && options.fillOutline;
  });
  protected readonly rangeSnapsOnRotate = computed(() => {
    const options = this.options();
    return options.kind !== 'range' || options.rotateSnap;
  });
  protected readonly rangeShiftsX = computed(() => {
    const options = this.options();
    return options.kind === 'range' && options.shiftX;
  });
  protected readonly rangeShiftsY = computed(() => {
    const options = this.options();
    return options.kind === 'range' && options.shiftY;
  });
  /**
   * The kinds a range laid out by the slot can stand up as, flat first: those the shape it names can
   * take, a column for a shape of its own cells, and all of them while it names none yet.
   */
  protected readonly solidChoices = computed(() => {
    const named = this.draft().value.trim();
    const type = named.startsWith('{') ? 'CUSTOM' : named;
    if (!type) return SOLID_CHOICES;
    return SOLID_CHOICES.filter((choice) => solidFitsShape(choice.kind, type));
  });

  /**
   * Whether the range the slot lays can aim at the pieces it takes in, by the shape it names and
   * what it stands up as, which is when what that aiming takes in is worth setting.
   */
  protected readonly rangeAimsInside = computed(() => {
    const named = this.draft().value.trim();
    const type = named.startsWith('{') ? 'CUSTOM' : named;
    return rangeAimsInside(type, solidKindOf(this.rangeSolid(), type) !== '');
  });

  protected readonly rangeSolid = computed<SolidKind>(() => {
    const options = this.options();
    return options.kind === 'range' ? options.solid : '';
  });
  protected readonly rangeSolidHeight = computed(() => {
    const options = this.options();
    return options.kind === 'range' ? options.solidHeight : DEFAULT_SOLID_HEIGHT;
  });
  protected readonly rangeSolidReach = computed(() => {
    const options = this.options();
    return options.kind === 'range' ? options.solidReach : DEFAULT_SOLID_REACH;
  });
  protected readonly rangePitch = computed(() => {
    const options = this.options();
    return options.kind === 'range' ? options.pitch : 0;
  });

  /** Writes a number typed into a box of the slot's options, and nothing while the box is empty or not a number. */
  protected patchNumber(field: 'solidHeight' | 'solidReach' | 'pitch', value: number): void {
    if (Number.isFinite(value)) this.patchOptions({ [field]: value });
  }

  /**
   * Loads the slot the hotbar opened this editor for: which page and slot it is, and the draft to
   * start from.
   *
   * The draft is copied, payload included, so editing here never changes the object the hotbar
   * passed in.
   */
  setFrom(cell: HotbarCell, draft: HotbarSlotDraft): void {
    this.cell.set(cell);
    this.draft.set({ ...draft, payload: { ...draft.payload } });
    this.opened.set({ identifier: draft.characterIdentifier, name: draft.characterName });
  }

  /** Whom the slot acted as as its editor opened, which it may be set back to while the editor is open. */
  private readonly opened = signal({ identifier: '', name: '' });

  protected setActor(identifier: string): void {
    const named = this.actors().find((actor) => actor.value === identifier);
    // The slot keeps the name it had for the piece it acted as, rather than the label shown.
    const opened = this.opened();
    this.draft.update((draft) => ({
      ...draft,
      characterIdentifier: identifier,
      characterName: identifier === opened.identifier ? opened.name : (named?.name ?? ''),
    }));
  }

  /**
   * The pieces a slot may be told to act as, with an entry for leaving it to the moment; not one kept
   * from the reader's sight or whose name is kept from them, which the list would name, but the one the slot acts as already,
   * under the label for a hidden name, so the list shows what the slot does.
   */
  protected readonly actors = computed<{ value: string; name: string }[]>(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const bound = this.opened().identifier;
    return this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .filter((character) => this.permissions.canTakeUp(character))
      .filter((character) => this.vision.mayBeNamed(character) || character.identifier === bound)
      .map((character) => ({ value: character.identifier, name: this.names.shown(character) }));
  });

  protected readonly panelLabelKey = panelLabelKey;

  protected setKind(kind: string): void {
    const held = toHotbarSlotKind(kind);
    this.draft.update((draft) => ({ ...draft, kind: held, payload: parseHotbarPayload(held, null) }));
  }

  /** A line taken from the palette lands in the box, where it can still be worked on. */
  protected takeFromPalette(id: string | null): void {
    const pick = this.palettePickItems().find((candidate) => candidate.id === id);
    if (!pick) return;
    this.takenPick.set(pick.id);
    this.setValue(pick.line);
  }

  /** A value chosen from a list keeps the name it was shown under; a typed one has none. */
  protected setChoice(value: string): void {
    const chosen = this.choices().find((choice) => choice.value === value);
    this.draft.update((draft) => ({ ...draft, value, valueName: chosen?.name ?? '' }));
  }

  protected setValue(value: string): void {
    this.draft.update((draft) => ({ ...draft, value }));
  }

  protected setLabel(label: string): void {
    this.draft.update((draft) => ({ ...draft, label }));
  }

  protected setIcon(icon: string): void {
    this.draft.update((draft) => ({ ...draft, icon }));
  }

  protected setColor(color: string): void {
    this.draft.update((draft) => ({ ...draft, color }));
  }

  protected readonly appearanceSize = computed<number | null>(() => {
    const options = this.options();
    return options.kind === 'appearance' && options.size > KEEP_SIZE ? options.size : null;
  });

  /** Sets which picture a part is, counted from one, with the image it is now on the piece the slot acts as. */
  protected patchAppearanceIndex(field: 'image' | 'portrait', value: number): void {
    const place = Number.isFinite(value) && value >= 1 ? Math.floor(value) - 1 : KEEP_INDEX;
    const actor = this.actingCharacter();
    const picture = actor ? `${portraitElementAt(actor, place)?.value ?? ''}` : '';
    this.patchOptions({ [field]: place, [`${field}Picture`]: picture });
  }

  /** The portraits of the piece the slot acts as while it is written, to choose the parts of a look from. */
  protected readonly actorPortraits = computed(() => this.portraitShelves.of(this.actingCharacter()?.identifier ?? ''));

  /** The parts of a look that are one of the piece's pictures, each with the one it is where it is any. */
  protected readonly appearancePictures = computed(() => {
    const options = this.options();
    if (options.kind !== 'appearance') return [];
    const { choices } = this.actorPortraits();
    return (['image', 'portrait'] as const).map((field) => {
      const place = options[field];
      return { field, place, number: place > KEEP_INDEX ? place + 1 : null, url: choices[place]?.url ?? '' };
    });
  });

  /** The folder of portraits the slot takes into use: null to keep the one in use, empty for all of them. */
  protected readonly appearanceFolder = computed<string | null>(() => {
    const options = this.options();
    return options.kind === 'appearance' ? options.folder : null;
  });

  /** The folders offered: those of the piece the slot acts as, and the one the slot holds where it is none of them. */
  protected readonly appearanceFolders = computed(() => {
    const { folders } = this.actorPortraits();
    const held = this.appearanceFolder();
    return held && !folders.includes(held) ? [...folders, held] : folders;
  });

  /** Sets the folder by the place it is offered at: before them all to keep the one in use, then all of the portraits. */
  protected setAppearanceFolder(event: Event): void {
    const at = (event.target as HTMLSelectElement).selectedIndex;
    this.patchOptions({ folder: at < 1 ? null : (['', ...this.appearanceFolders()][at - 1] ?? null) });
  }

  protected patchAppearanceSize(value: number): void {
    this.patchOptions({ size: Number.isFinite(value) && value > 0 ? Math.floor(value) : KEEP_SIZE });
  }

  protected readonly pictureEffectPresets = PICTURE_EFFECT_PRESETS;

  /**
   * What the slot does to the effects on the piece's picture, as the list offers it: leaves them,
   * takes them off, lays a state's, or lays a combination of its own, told in a few words.
   */
  protected readonly pictureEffectChoice = computed<{ value: string; combination: string }>(() => {
    const change = pictureEffectChangeOf(this.options());
    if (!change) return { value: 'keep', combination: '' };
    if (change.kind === 'clear') return { value: 'clear', combination: '' };
    const preset = pictureEffectPresetOf(change.code);
    return preset
      ? { value: preset, combination: '' }
      : { value: 'own', combination: pictureEffectsSaid(change.code, this.t) };
  });

  /** The effects laid by hand on the piece the slot acts as while it is written, to be taken as they are; empty for none. */
  protected readonly actorPictureEffects = computed<string>(() => {
    const actor = this.actingCharacter();
    if (!actor) return '';
    this.objectChange.versionOf(actor.identifier)();
    return writePictureEffects(readPictureEffects(actor.pictureEffects));
  });

  /** Has the slot leave the effects alone, take them off, or lay a state's; the combination it lays already stays. */
  protected setPictureEffectChoice(value: string): void {
    if (value === 'keep' || value === 'clear') {
      this.patchOptions({ pictureEffect: value, pictureEffectCode: '' });
      return;
    }
    const code = pictureEffectPresetCode(value as PictureEffectPresetId);
    if (code) this.patchOptions({ pictureEffect: 'lay', pictureEffectCode: code });
  }

  /** Has the slot lay the effects laid by hand on the piece it acts as, as they are now. */
  protected takePieceEffects(): void {
    const code = this.actorPictureEffects();
    if (code) this.patchOptions({ pictureEffect: 'lay', pictureEffectCode: code });
  }

  /** An empty box means "as the shape comes", which is what a size of none stands for. */
  protected patchSize(field: 'length' | 'width', value: number): void {
    this.patchOptions({ [field]: Number.isFinite(value) && value > 0 ? Math.floor(value) : 0 });
  }

  /** The text of the field or picker an event came from. */
  protected textOf(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  /** Whether the checkbox an event came from is ticked. */
  protected checkedOf(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  /** The number in the box an event came from, which is NaN for an empty box. */
  protected numberOf(event: Event): number {
    return (event.target as HTMLInputElement).valueAsNumber;
  }

  protected patchOptions(patch: Record<string, unknown>): void {
    this.draft.update((draft) => ({ ...draft, payload: { ...draft.payload, ...patch } as HotbarPayload }));
  }

  protected save(): void {
    const hotbar = this.hotbarStore.ensureOwn();
    if (!hotbar) return;

    this.settleSteps();
    const cell = this.cell();
    hotbar.put(cell.page, cell.slotIndex, this.draft());
    this.panelService.close();
  }

  protected clear(): void {
    const cell = this.cell();
    this.hotbarStore.own()?.clear(cell.page, cell.slotIndex);
    this.panelService.close();
  }

  /** Runs a slot that belongs to nobody, so trying a draft cannot disturb what is saved. */
  protected tryIt(): void {
    const draft = this.draft();
    const character = this.actingCharacter();

    const rehearsal = new HotbarSlot();
    // The trial is never on a bar and never anybody else's business, so it is not put in the
    // store: doing so would send it to every peer and leave a tombstone there when it is thrown
    // away.
    rehearsal.kind = draft.kind;
    rehearsal.value = draft.value;
    rehearsal.label = draft.label;
    rehearsal.icon = draft.icon;
    rehearsal.color = draft.color;
    rehearsal.payload = encodeHotbarPayload(draft.payload);
    rehearsal.characterIdentifier = draft.characterIdentifier;
    rehearsal.characterName = draft.characterName;
    rehearsal.valueName = draft.valueName;
    this.runner.run(rehearsal, character, REHEARSAL_CELL);
    this.rehearsedAs.set(character);
  }

  /** Whoever the last trial acted as, so that what it laid out can be taken down again. */
  private readonly rehearsedAs = signal<GameCharacter | null>(null);

  private clearRehearsal(): void {
    const character = this.rehearsedAs();
    this.rehearsedAs.set(null);
    this.runner.takeDownRehearsal(REHEARSAL_CELL, character);
  }

  protected close(): void {
    this.panelService.close();
  }
}
