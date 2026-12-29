import { NgClass, NgComponentOutlet, NgStyle, NgTemplateOutlet } from '@angular/common';
import {
  afterEveryRender,
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  Signal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { PortraitShelfService } from '@axe/application/character/portrait-shelf.service';
import { ChatGameTypeService } from '@axe/application/chat/chat-game-type.service';
import { ChatLintService } from '@axe/application/chat/chat-lint.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { readableMessageName, readableMessageText } from '@axe/application/chat/readable-message';
import { StampPackService } from '@axe/application/chat/stamp-pack.service';
import { StampRulesService } from '@axe/application/chat/stamp-rules.service';
import { stampLabel, stampWords } from '@axe/application/chat/stamp-words';
import { WhisperTargetsService } from '@axe/application/chat/whisper-targets.service';
import { WRITING_NOTICE_SEND, WritingNotice, writingNoticePeersOf } from '@axe/application/chat/writing-notice';
import { DiceBotCatalogService } from '@axe/application/dice/dice-bot-catalog.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { BatchService } from '@axe/application/ui/batch.service';
import { DenseLayoutService } from '@axe/application/ui/dense-layout.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { VoiceSlotsService } from '@axe/application/voice/voice-slots.service';
import { Logger } from '@axe/core/logging/logger';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { coalesce } from '@axe/core/util/debounce';
import { isElementNode, isHtmlElement } from '@axe/core/util/dom-node';
import { observeSize } from '@axe/core/util/observe-size';
import { GameCharacter } from '@axe/domain/character/game-character';
import { chatInkOf } from '@axe/domain/chat/chat-color';
import { withoutChatDecoration } from '@axe/domain/chat/chat-decoration';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { composeChatOutgoing, composeStampOutgoing } from '@axe/domain/chat/chat-outgoing';
import { ChatOutgoing } from '@axe/domain/chat/chat-outgoing';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { inlineStampsAlone, inlineStampToken, isInlineStampId } from '@axe/domain/chat/inline-stamp';
import { crowdKindOf } from '@axe/domain/chat/palette-crowd';
import { commandEndOf } from '@axe/domain/chat/palette-line-face';
import { stampOf } from '@axe/domain/chat/stamp-catalog';
import { holdsTargetNumber, mayPinTargetNumber } from '@axe/domain/chat/target-number';
import { recipientsOf } from '@axe/domain/chat/whisper-recipients';
import type { ChatDiagnostic } from '@axe/domain/chat-syntax/chat-lint';
import { lintFindingText } from '@axe/domain/chat-syntax/chat-lint-message';
import { DataElement } from '@axe/domain/data/data-element';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { matchesDiceBotSearch } from '@axe/domain/dice/dice-bot-search';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { canRoleEdit } from '@axe/domain/peer/peer-role';
import { isPutOutOfSight } from '@axe/domain/tabletop/board-switch/concealed-place';
import { vnEmoteLabels } from '@axe/domain/visual-novel/vn-emote-label';
import { ChatComposeService } from '@axe/features/chat/chat-compose.service';
import type { ChatEditorField } from '@axe/features/chat/chat-editor/chat-editor';
import { CHAT_HIGHLIGHT_LIMIT } from '@axe/features/chat/chat-editor/chat-editor-loader';
import { ChatEditorMount } from '@axe/features/chat/chat-input/chat-editor-mount';
import { chatFieldWriter } from '@axe/features/chat/chat-input/chat-field-writer';
import { CHAT_INPUT_BAR_BUTTON_CLASS, ChatInputColors } from '@axe/features/chat/chat-input/chat-input-colors';
import { ChatInputColorsComponent } from '@axe/features/chat/chat-input/chat-input-colors.component';
import { ChatInputDiceBotHelper } from '@axe/features/chat/chat-input/chat-input-dicebot';
import { allowsChat } from '@axe/features/chat/chat-input/chat-input-helpers';
import { ChatInputHistory } from '@axe/features/chat/chat-input/chat-input-history';
import { ChatInputLentLine } from '@axe/features/chat/chat-input/chat-input-lent-line';
import { ChatInputStaging } from '@axe/features/chat/chat-input/chat-input-staging';
import { ChatInputStagingComponent } from '@axe/features/chat/chat-input/chat-input-staging.component';
import { type ChatPickRow, recentSpeakersOf, speakerRows } from '@axe/features/chat/chat-input/chat-pick-list';
import { ChatPickListComponent } from '@axe/features/chat/chat-input/chat-pick-list.component';
import { barFitsRow } from '@axe/features/chat/chat-input/chat-row-fit';
import {
  type ChatSyntaxGroup,
  chatSyntaxGroups,
  type ChatSyntaxWriter,
} from '@axe/features/chat/chat-input/chat-syntax-items';
import { ChatSyntaxSourceService } from '@axe/features/chat/chat-input/chat-syntax-source.service';
import { ChatTargetChoices } from '@axe/features/chat/chat-input/chat-target-choices';
import { type ChatTextField, TextareaChatField } from '@axe/features/chat/chat-input/chat-text-field';
import { targetNumberBarOf } from '@axe/features/chat/chat-input/target-number-bar';
import { ChatTabFieldComponent } from '@axe/features/chat/chat-tab-strip/chat-tab-field.component';
import { ChatToolbarComponent } from '@axe/features/chat/chat-toolbar/chat-toolbar.component';
import { StampPickerService } from '@axe/features/chat/stamp/stamp-picker.service';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { AnchoredPopover } from '@axe/ui/anchored-popover';
import { PortraitFolderButtonComponent } from '@axe/ui/components/portrait-folder-button/portrait-folder-button.component';
import { PortraitListComponent } from '@axe/ui/components/portrait-list/portrait-list.component';
import { PortraitPickerComponent } from '@axe/ui/components/portrait-picker/portrait-picker.component';
import { PortraitSliderComponent } from '@axe/ui/components/portrait-slider/portrait-slider.component';
import { ComposingMarkDirective } from '@axe/ui/directives/composing-mark.directive';
import { NgSelectWindowDirective } from '@axe/ui/directives/ng-select-window.directive';
import { ReloadNoticeDirective } from '@axe/ui/directives/reload-notice.directive';
import { RovingToolbarDirective } from '@axe/ui/directives/roving-toolbar.directive';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';
import { NgOptionComponent, NgSelectComponent } from '@ng-select/ng-select';

/** The room a select's list wants above it before it opens upward: the most it shows at once. */
const LIST_ROOM = 240;

/** The popovers a chat input opens from its buttons, of which one stands open at a time. */
type InputPopover = 'colors' | 'findings' | 'keys' | 'speaker' | 'staging' | 'target';

/** The width each popover would like. */
const POPOVER_WIDTHS: Record<InputPopover, number> = {
  colors: 160,
  findings: 320,
  keys: 290,
  speaker: 260,
  staging: 300,
  target: 260,
};

/**
 * The keys the box answers to, each with what it does, as the list opened from the bar of buttons
 * over the box shows them: the keys held together, and the words for what they do.
 */
const KEY_ROWS: readonly { readonly chord: readonly string[]; readonly label: string }[] = [
  { chord: ['Enter'], label: 'feature.chat.input.keySend' },
  { chord: ['Shift', 'Enter'], label: 'feature.chat.input.keyNewline' },
  { chord: ['Ctrl', '↑↓'], label: 'feature.chat.input.keyHistory' },
  { chord: ['Ctrl', '←→'], label: 'feature.chat.input.keyTab' },
];

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-input',
  templateUrl: './chat-input.component.html',
  host: {
    class: 'block min-w-0 [container-type:inline-size]',
    '(keydown.escape)': 'putLineAwayByKey($event)',
  },
  imports: [
    ReloadNoticeDirective,
    ComposingMarkDirective,
    TextTooltipDirective,
    NgClass,
    NgStyle,
    NgTemplateOutlet,
    NgComponentOutlet,
    NgSelectComponent,
    FormsModule,
    NgOptionComponent,
    NgSelectWindowDirective,
    PortraitFolderButtonComponent,
    PortraitListComponent,
    PortraitPickerComponent,
    PortraitSliderComponent,
    SafePipe,
    TranslocoModule,
    ChatToolbarComponent,
    RovingToolbarDirective,
    ChatInputColorsComponent,
    ChatInputStagingComponent,
    ChatTabFieldComponent,
    ChatPickListComponent,
  ],
})
export class ChatInputComponent {
  protected readonly isCompact = inject(ViewportService).isCompact;
  private readonly mobileLayout = inject(MobileLayoutService);
  private readonly denseLayout = inject(DenseLayoutService);
  protected readonly barButtonClass = CHAT_INPUT_BAR_BUTTON_CLASS;
  /** The keys the box answers to, listed from a button by the formatting buttons, or at the foot of a docked input. */
  protected readonly keyRows = KEY_ROWS;
  protected readonly barWordButtonClass =
    'text-ui-muted hover:bg-ui-hover hover:text-ui-text rounded-ui-sm m-0 flex h-7 min-w-6 shrink-0 cursor-pointer items-center justify-center border-none bg-transparent px-1 py-0 text-[12px] font-semibold transition-colors hover:shadow-none pointer-coarse:h-8 pointer-coarse:min-w-8 dense:pointer-fine:h-5.5';
  protected readonly ruleClass = 'bg-ui-border-panel h-4 w-px shrink-0 @max-[420px]:hidden';
  protected readonly findingsChipClass =
    'border-ui-border-panel bg-ui-elevated text-ui-muted shadow-ui-sm data-[severity=error]:text-ui-danger data-[severity=warning]:text-ui-warning data-[severity=info]:text-ui-accent absolute right-5 bottom-1 z-1 m-0 flex h-4.5 min-h-4.5! cursor-pointer after:absolute after:-inset-x-1 after:-inset-y-2 items-center gap-0.5 rounded-full border border-solid px-1.5 text-[11px]/none font-semibold hover:shadow-none [&_i]:text-[13px]!';
  /**
   * The bar over the box telling what `{目標値}` comes to, as tall whichever controls it holds, so that
   * the room it keeps for one does not change as it fills.
   */
  protected readonly targetNumberBandClass =
    'border-ui-border-panel text-ui-text rounded-ui-sm box-border flex min-h-7 min-w-0 items-center gap-2 border border-solid px-2 py-0 text-[11px]';
  /** The mark on what was found in the line where it stands along the foot of a docked frame, by the send button. */
  protected readonly findingsFootClass =
    'border-ui-border-panel bg-ui-elevated text-ui-muted data-[severity=error]:text-ui-danger data-[severity=warning]:text-ui-warning data-[severity=info]:text-ui-accent m-0 mr-0.5 flex h-5 cursor-pointer items-center gap-0.5 rounded-full border border-solid px-1.5 text-[11px]/none font-semibold hover:shadow-none [&_i]:text-[13px]!';
  /**
   * The button saying whom the line goes to over a floating input's box, drawn as the selects it stands
   * between are: as wide as what it says, up to a width that leaves the row to the rest.
   */
  protected readonly targetFieldClass =
    'text-ui-text border-ui-border-panel bg-ui-input aria-expanded:border-ui-accent rounded-ui-sm dense:h-5.5 m-0 box-border flex h-6.5 max-w-48 min-w-14 shrink cursor-pointer items-center gap-1 border border-solid py-0 pr-1.5 pl-2 text-[12px] font-normal hover:shadow-none data-[whisper]:text-ui-accent data-[whisper]:font-semibold';
  /** The chip saying whom a docked input's line goes to, which turns the colour of a whisper while it is one. */
  protected readonly targetChipClass =
    'text-ui-muted hover:bg-ui-hover hover:text-ui-text aria-expanded:bg-ui-hover data-[whisper]:bg-ui-accent-bg data-[whisper]:text-ui-accent rounded-ui-sm m-0 flex h-7 max-w-[55%] min-w-0 shrink cursor-pointer items-center gap-1 border-none bg-transparent pr-0.5 pl-1.5 text-[12.5px] transition-colors hover:shadow-none data-[whisper]:font-bold';
  /** A field over the box in a window of palettes: every one of them of one shape and height. */
  protected readonly fieldClass =
    'border-ui-border-panel bg-ui-input text-ui-text hover:bg-ui-hover aria-expanded:border-ui-accent data-[whisper]:border-ui-accent data-[whisper]:text-ui-accent rounded-ui-sm m-0 box-border flex h-7 w-full min-w-0 cursor-pointer items-center gap-1 border border-solid py-0 pr-0 pl-1.5 text-left text-[12.5px] font-normal hover:shadow-none data-[whisper]:font-semibold pointer-coarse:h-9';
  protected readonly findingRowClass =
    'text-ui-text hover:bg-ui-hover data-[severity=error]:[&_i]:text-ui-danger data-[severity=warning]:[&_i]:text-ui-warning data-[severity=info]:[&_i]:text-ui-accent rounded-ui-sm m-0 flex w-full cursor-pointer items-start gap-2 border-none bg-transparent px-2 py-1 text-left text-[12px] leading-snug [&_i]:mt-px [&_i]:text-[15px]!';

  private readonly colorsButton = viewChild<ElementRef<HTMLElement>>('colorsButton');
  private readonly colorsPanel = viewChild(ChatInputColorsComponent);
  private readonly stagingButton = viewChild<ElementRef<HTMLElement>>('stagingButton');
  private readonly stagingPanel = viewChild(ChatInputStagingComponent);
  private readonly findingsButton = viewChild<ElementRef<HTMLElement>>('findingsButton');
  private readonly findingsPanel = viewChild<ElementRef<HTMLElement>>('findingsPanel');
  private readonly keysButton = viewChild<ElementRef<HTMLElement>>('keysButton');
  private readonly keysPanel = viewChild<ElementRef<HTMLElement>>('keysPanel');
  /** The bar of buttons over the box, which the bar over a selection keeps clear of. */
  private readonly editsBar = viewChild<ElementRef<HTMLElement>>('editsBar');
  private readonly speakerButton = viewChild<ElementRef<HTMLElement>>('speakerButton');
  private readonly targetButton = viewChild<ElementRef<HTMLElement>>('targetButton');
  private readonly speakerList = viewChild('speakerList', { read: ChatPickListComponent });
  private readonly targetList = viewChild('targetList', { read: ChatPickListComponent });
  private readonly panel = signal<{ which: InputPopover; popover: AnchoredPopover } | null>(null);

  /**
   * The popover standing open from the bar or the box: the speech colours, or what was found in the
   * line. It shuts on a press outside it and on Escape as well.
   */
  protected readonly openPanel = computed(() => {
    const open = this.panel();
    return open?.popover.isOpen() ? open.which : null;
  });

  /** Opens a popover over its button, upward as the chat sits at the foot of the screen, or shuts it. */
  protected togglePanel(which: InputPopover): void {
    const wasOpen = this.openPanel() === which;
    this.closePanel();
    if (wasOpen) return;
    if (which === 'speaker') this.noteRecentSpeakers();
    const { anchor, panel } = this.popoverParts(which);
    if (!anchor || !panel) return;
    const popover = new AnchoredPopover(
      () => anchor.nativeElement,
      () => panel.nativeElement,
      {
        width: POPOVER_WIDTHS[which],
        minHeight: 40,
        align: which === 'speaker' || which === 'target' ? 'start' : 'end',
        prefer: 'up',
      }
    );
    this.panel.set({ which, popover });
    if (!popover.show()) {
      this.closePanel();
      return;
    }
    afterNextRender(() => popover.place(), { injector: this.injector });
  }

  /** The button a popover hangs off, and the popover itself, while both are drawn. */
  private popoverParts(which: InputPopover): {
    anchor: ElementRef<HTMLElement> | undefined;
    panel: ElementRef<HTMLElement> | undefined;
  } {
    switch (which) {
      case 'colors':
        return { anchor: this.colorsButton(), panel: this.colorsPanel()?.panel() };
      case 'findings':
        return { anchor: this.findingsButton(), panel: this.findingsPanel() };
      case 'keys':
        return { anchor: this.keysButton(), panel: this.keysPanel() };
      case 'speaker':
        return { anchor: this.speakerButton(), panel: this.speakerList()?.panel() };
      case 'staging':
        return { anchor: this.stagingButton(), panel: this.stagingPanel()?.panel() };
      case 'target':
        return { anchor: this.targetButton(), panel: this.targetList()?.panel() };
    }
  }

  protected closePanel(): void {
    const open = this.panel();
    open?.popover.close();
    open?.popover.destroy();
    this.panel.set(null);
  }

  /**
   * Has a select in the bar open its list upward, as the chat sits at the foot of the screen, and
   * downward only where there is too little room above and more below. Set on the select itself as
   * it is pressed or focused, since it reads the way at the moment it opens.
   */
  protected aimList(select: NgSelectComponent, event: Event): void {
    if (!isHtmlElement(event.currentTarget)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const below = (event.currentTarget.ownerDocument.defaultView?.innerHeight ?? 0) - rect.bottom;
    select.dropdownPosition.set(rect.top >= LIST_ROOM || rect.top >= below ? 'top' : 'bottom');
  }

  private readonly destroyRef = inject(DestroyRef);
  private readonly chatMessageService = inject(ChatMessageService);
  private readonly tabletopService = inject(TabletopService);
  private readonly whisperTargets = inject(WhisperTargetsService);

  /**
   * Whether this seat has a ticker to send a line to.
   *
   * The band only runs along the edge of a table being looked straight down on, so a seat in
   * perspective has none. Offered there all the same, the switch would send a line to everybody
   * else's band and leave the sender's own screen with nothing to show for it. A guest, who puts
   * nothing on anybody's screen, is not offered it, as the line's own menu offers it none.
   */
  readonly showsTickerSwitch = computed(() => {
    this.objectChange.trackMyCursor();
    return (
      canRoleEdit(PeerCursor.myRole) &&
      this.tabletopService.mode2d() &&
      this.tabletopService.display().multiAngleTickerEnabled
    );
  });
  readonly sendsToTicker = signal(false);

  private readonly roomPanels = inject(RoomPanelService);

  /**
   * Whether the room shows its rolls' dice, which is when a seat has reason to choose how its own
   * look; never for a guest, who is not offered the panel.
   */
  readonly showsMyDice = computed(() => {
    this.objectChange.versionOf('Config')();
    this.objectChange.trackMyCursor();
    if (PeerCursor.myRole === PeerRole.Guest) return false;
    return (this.objectStore.get<Config>('Config')?.diceStage ?? 'off') !== 'off';
  });

  /** Opens where this seat chooses how its dice look. */
  openMyDice(): void {
    this.roomPanels.open('myDice');
  }

  /** Switches whether the lines this seat sends also run along the ticker band. */
  toggleTickerSend(): void {
    this.sendsToTicker.update((sends) => !sends);
  }

  private readonly syntaxSource = inject(ChatSyntaxSourceService);

  /** Whether the toolbar over the box is fetched yet: once the page has first drawn. */
  protected readonly toolbarWanted = signal(false);
  private readonly toolbar = viewChild(ChatToolbarComponent);

  /** The syntax the toolbar's insert button offers, for the speaker and the room as they are when it opens. */
  protected readonly syntaxGroups = (): ChatSyntaxGroup[] =>
    chatSyntaxGroups(this.syntaxSource.sourceFor(this.sendFrom, this.gameType), this.syntaxWriter, this.t);

  /** Writes what the toolbar's insert button picks into the box, and goes back to writing. */
  private readonly syntaxWriter: ChatSyntaxWriter = chatFieldWriter((edit) => this.writeIntoField(edit));

  private writeIntoField(write: (field: ChatTextField) => void): void {
    const field = this.textField();
    if (!field) return;
    write(field);
    this.text = field.text();
    field.focus();
    this.kickCalcFitHeight();
  }

  /** Takes what the toolbar wrote into the box as the line being written, as what is typed is taken. */
  protected takeFieldText(): void {
    const field = this.textField();
    if (!field) return;
    this.text = field.text();
    this.onInput();
  }
  private readonly batchService = inject(BatchService);
  private readonly language = inject(LanguageService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly stampPicker = inject(StampPickerService);
  private readonly stampPacks = inject(StampPackService);
  private readonly stampRules = inject(StampRulesService);

  /** Whether the room lets stamps be sent as lines, which puts the button for them beside the send button. */
  protected readonly stampLinesOn = computed(() => this.stampRules.isOn('line'));
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);
  private readonly vision = inject(VisionService);
  protected readonly names = inject(PieceNameService);
  private readonly disclosure = inject(DisclosureService);
  private readonly speakers = inject(ChatSpeakerService);
  /** Where the voice call, in a build that carries it, shows the voice this box goes out with. */
  protected readonly voiceSlots = inject(VoiceSlotsService);
  private readonly imageStorage = inject(ImageStorage);
  private readonly objectPanels = inject(ObjectPanelService);
  private readonly portraitShelves = inject(PortraitShelfService);
  private readonly uiSignalService = inject(UiSignalService);
  /**
   * The panel this input belongs to, where it stands in one that asks it things.
   *
   * Answering and quoting are said to this input alone; the plain text the room hands round -
   * a roll from the hotbar, a token from the effect library - is still said to whoever is out
   * there, since it was never aimed at a panel in the first place.
   */
  private readonly compose = inject(ChatComposeService, { optional: true });

  private chatHistory = new ChatInputHistory();
  private dicebotHelper = new ChatInputDiceBotHelper();

  /** The box lines are written in, which a reader who may not speak in the tab is not given. */
  private readonly textAreaElementRef = viewChild<ElementRef<HTMLTextAreaElement>>('textArea');

  private readonly plainField = computed(() => {
    const box = this.textAreaElementRef()?.nativeElement;
    return box
      ? new TextareaChatField(
          box,
          () => this.syntaxSource.tagLanguage(),
          () => this.syntaxSource.chatCutInNames()
        )
      : null;
  });

  private readonly injector = inject(Injector);
  private readonly chatPreferences = inject(ChatPreferencesService);
  private readonly editorHost = viewChild<ElementRef<HTMLElement>>('editorHost');
  private readonly hostElement = inject(ElementRef<HTMLElement>);

  /** The editor that draws lines as they will look, fetched and put in its place for a reader who has it on. */
  private readonly editor: ChatEditorMount = new ChatEditorMount({
    place: () => this.editorHost()?.nativeElement ?? null,
    plainField: () => this.plainField(),
    text: () => this.text,
    view: () => this.hostElement.nativeElement.ownerDocument.defaultView,
    api: {
      mode: 'chat',
      placeholder: () => this.placeholderText(),
      submit: () => this.sendChat(null),
      cancel: () => {
        if (!this.holdsLentLine()) return false;
        this.putLineAway();
        return true;
      },
      historyStep: (direction) => this.moveHistory(null, direction),
      suggestionStep: (direction) => {
        this.autoCompleteSwitch.emit(direction);
        return this.autoCompleteListLen() > 1;
      },
      changed: (text) => {
        this.text = text;
        this.onInput();
      },
      session: () => untracked(() => this.activeSession()),
      completionWords: () => this.syntaxSource.completionWordsFor(this.sendFrom),
      language: () => this.syntaxSource.tagLanguage(),
      cutInNames: () => this.syntaxSource.chatCutInNames(),
      portraitImage: (raw) => this.syntaxSource.portraitImage(this.sendFrom, raw),
      openRuby: () => this.toolbar()?.openRuby(),
      toolbarElement: () => this.editsBar()?.nativeElement ?? null,
      translate: (key, params) => this.t(key, params),
      stampHtml: (stampId, key) => this.syntaxSource.stampHtml(stampId, key),
      linted: (marked) => {
        this.lintMarked.set({ marked });
        if (this.openPanel() === 'findings' && this.findings().length < 1) this.closePanel();
      },
    },
  });
  private readonly richField = this.editor.field;

  /** Which box lines are typed into; see {@link ChatEditorMount.mode}. */
  protected readonly inputMode = this.editor.mode;

  /** Fetches the editor in spare time, or at once on the first touch of the box; see {@link ChatEditorMount.request}. */
  protected requestEditor(soon = false): void {
    this.editor.request(soon);
  }

  /** What lines are typed into, while the reader may speak in the tab. */
  readonly textField = computed<ChatTextField | null>(() => this.richField() ?? this.plainField());

  private readonly lintSession = inject(ChatLintService).watch({
    text: computed(() => this._text()),
    sendFrom: computed(() => this._sendFrom()),
    gameType: computed(() => this.rolledGameType()),
    tabIdentifier: computed(() => this.chatTabidentifier()),
    chosenTargetNumber: computed(() => this.chosenTargetNumber()),
    ofPalette: computed(() => this.holdsPaletteLine()),
  });

  /**
   * The answer the reader picked to fill a `{目標値}` in the line with, for this one send: put back to
   * the one found as the line goes out, as the tab changes, and as the line stops holding one.
   */
  protected readonly chosenTargetNumber = linkedSignal<string, string>({
    source: () => `${this.chatTabidentifier()}\n${holdsTargetNumber(this._text())}`,
    computation: () => '',
  });

  /**
   * What the bar over the box shows of the number a `{目標値}` the speaker's data leaves in the line
   * is filled in with, and the answers that may be picked instead; null where the line holds none.
   */
  protected readonly targetNumberBar = computed(() => {
    const number = this.lintSession.targetNumber();
    if (!number || !this.canSpeak()) return null;
    const speaker = this.objectStore.get(this._sendFrom());
    this.objectChange.trackMyCursor();
    const tab = this.objectStore.get(this.chatTabidentifier());
    const mayPin = tab instanceof ChatTab && mayPinTargetNumber(tab, PeerCursor.mySeat);
    return targetNumberBarOf(number, speaker instanceof GameCharacter ? speaker.name : '', mayPin);
  });

  /** Picks the answer to fill the line's `{目標値}` with, and goes back to the box to send it. */
  protected pickTargetNumber(identifier: string): void {
    this.chosenTargetNumber.set(identifier);
    this.textField()?.focus();
  }

  /** Takes the tab's own number to beat off, from the bar that shows it, and goes back to the box. */
  protected unpinTargetNumber(): void {
    const tab = this.objectStore.get(this.chatTabidentifier());
    if (tab instanceof ChatTab && mayPinTargetNumber(tab, PeerCursor.mySeat)) tab.pinnedTargetNumber = '';
    this.textField()?.focus();
  }

  /** The text checked as it will be sent from here, while it is typed into the editor. */
  private readonly activeSession = computed(() => (this.inputMode() === 'rich' ? this.lintSession : null));

  /**
   * Each time the editor has marked what will not work, which the list of findings follows, and
   * whether it could, or the text was too long to mark.
   */
  private readonly lintMarked = signal({ marked: true });

  /**
   * What was found in the line, while it is typed into the editor, and the text it was found in:
   * as the editor last marked it, once the reader paused, so that the line is not checked whole at
   * every key.
   */
  private readonly linted = computed<{ text: string; findings: ChatDiagnostic[] }>(() => {
    const session = this.activeSession();
    const { marked } = this.lintMarked();
    return session && marked
      ? untracked(() => ({ text: session.scan().text, findings: session.diagnostics() }))
      : { text: '', findings: [] };
  });
  protected readonly findings = computed(() => this.linted().findings);
  /** The sharpest of what was found, which the count beside the box is drawn in. */
  protected readonly worstSeverity = computed(() => {
    const found = this.findings();
    if (found.some((one) => one.severity === 'error')) return 'error';
    return found.some((one) => one.severity === 'warning') ? 'warning' : 'info';
  });

  protected severityIcon(severity: ChatDiagnostic['severity']): string {
    return severity === 'error' ? 'error' : severity === 'warning' ? 'warning' : 'info';
  }

  /** The stretch of the line a finding is about, as it read when found, cut short where it runs long. */
  protected findingSyntax(found: ChatDiagnostic): string {
    const written = this.linted().text.slice(found.from, found.to);
    return written.length > 16 ? `${written.slice(0, 15)}…` : written;
  }

  /** What a finding says, in the reader's language. */
  protected findingText(found: ChatDiagnostic): string {
    this.language.currentLang();
    return lintFindingText(found, this.t);
  }

  /**
   * Puts the caret on what a finding is about. Where the line has changed since it was found, it
   * is checked again at once instead, the list then showing where each finding now stands.
   */
  protected goToFinding(found: ChatDiagnostic): void {
    const field = this.richField();
    if (this.linted().text !== this.text) {
      field?.refresh(false);
      return;
    }
    this.closePanel();
    field?.select({ from: found.from, to: found.to });
  }

  /**
   * What the empty box says, in the plain box and the editor alike: the panel's own words where it
   * fills the box its own way, and a short call to write otherwise. The keys are told by the send
   * button (see `sendTitle`), so the box is left to what is written in it.
   */
  protected readonly placeholderText = computed(() => {
    this.language.currentLang();
    return this.placeholder() || this.t('feature.chat.input.textareaPlaceholderShort');
  });

  /** What the send button says as the pointer comes over it: that it sends, and the keys the box is written with where they are its own. */
  protected readonly sendTitle = computed(() => {
    this.language.currentLang();
    const send = this.t('feature.chat.input.send');
    return this.placeholder() ? send : `${send}\n${this.t('feature.chat.input.keysHint')}`;
  });

  /** Puts the caret in the box lines are typed into, where there is one. */
  focusInput(): void {
    this.textField()?.focus();
  }

  /**
   * Whether the pieces set to say nothing are offered to speak as, as beside a palette, which such a
   * piece is spoken from; a piece whose contents this seat may not view is left out then, as its
   * palette is.
   */
  readonly listsSilent = input(false);
  readonly disableQuote = input(false);
  /**
   * Packs the input down for a panel whose own list needs the room: less space round it, and a box
   * that starts a line high.
   */
  readonly dense = input(false);
  /**
   * Lays the input out for a window too narrow for the portrait beside the box: a small picture of
   * the speaker before the speaker's name instead, which takes the room of whom it is said to twice
   * over; the buttons for how the line goes out - its stamp, colour, dice and ticker - beside the
   * dice bot; and the box the full width under them, with only the buttons for what it says along
   * it, from the left, so that nothing in it is pushed out of line.
   */
  readonly narrow = input(false);
  /**
   * Lays the input out for a band too low for rows over the box, as a panel docked at the top or the
   * foot is: the bar of buttons that edit the line in the row of the selects, a slim portrait, and a
   * box that starts a line high, so the box shows under the one row and is written in at once.
   */
  readonly low = input(false);
  /**
   * What the input is laid out as one face for, its box the full width with its buttons along the foot: the kind of
   * edge the chat is docked at (see `ChatWindowComponent.docked`), or a window of palettes, over whose lines who
   * speaks, where, to whom and by which dice bot stand as fields in one row. Null for a chat window that floats.
   */
  readonly docked = input<'column' | 'band' | 'palettes' | null>(null);
  /** The chat tabs the line may be said in, chosen from in a window of palettes, which shows no log of its own. */
  readonly tabs = input<readonly ChatTab[]>([]);
  /** The chat tab chosen for the line to be said in, by its identifier. */
  readonly tabPicked = output<string>();
  /**
   * Whether the input is folded to one row, for the palettes that stand in the log's place to have its
   * room: the line and the send button alone, the box opening as the line is pressed (see
   * {@link unfold}).
   */
  readonly folded = input(false);
  /** Told as the folded line is pressed, for whoever folded the input to open it. */
  readonly unfold = output<void>();
  /**
   * Whether the input is laid out for a phone, where the room above the box is one row and no more:
   * a small picture of the speaker, the speaker, whom it is said to and the dice bot along it, the
   * buttons for how the line goes out along the top of the box with those for what it says, and the
   * box the full width of the screen and two lines high, with the send button inside it.
   */
  protected readonly onPhone = computed(() => !this.narrow() && this.mobileLayout.isActive());
  /**
   * Whether the box runs the full width, a small picture of the speaker before the speaker's name in
   * place of the portrait's column beside it: where the input is narrow, and on a phone. The send
   * button stands inside the frame of the box either way.
   */
  protected readonly boxFullWidth = computed(() => this.narrow() || this.onPhone());
  /**
   * Whether the bar of buttons that edit the line stands in the row of the speaker, whom it is said to
   * and the dice bot rather than along the top of the box, which then has the bar's height as well:
   * wherever the portrait stands beside the box and the row holds the selects and the bar side by
   * side (see `rowFits`), and always in the dense layout and in a low band. There, where the row has
   * too little width left for it, the bar goes on to a line of its own under the selects, still over
   * the box and always to be pressed.
   */
  protected readonly barInSpeakerRow = computed(
    () => !this.boxFullWidth() && (this.denseLayout.active() || this.low() || this.rowFits())
  );

  /**
   * Whether the row over the box holds the selects and the bar of buttons side by side, each as wide
   * as it is on one line; measured as the input, the row or the bar changes size.
   */
  private readonly rowFits = signal(true);
  private readonly selectsRow = viewChild<ElementRef<HTMLElement>>('selectsRow');

  /**
   * Measures whether the bar fits the row over the box each time the row, a part of it, the bar or
   * what the bar holds changes size, as when the buttons of the bar arrive in place of the room kept
   * for them.
   */
  private followRowFit(): void {
    effect((onCleanup) => {
      const row = this.selectsRow()?.nativeElement;
      const bar = this.editsBar()?.nativeElement;
      if (!row || !bar) return;
      const check = () => {
        const fits = barFitsRow(row, bar);
        if (fits !== null) this.rowFits.set(fits);
      };
      const watched = [row, bar, ...Array.from(row.children), ...Array.from(bar.children)];
      const stops = watched.map((element) => observeSize(element, check));
      afterNextRender(check, { injector: this.injector });
      onCleanup(() => stops.forEach((stop) => stop()));
    });
  }
  /**
   * Whether the box keeps room for the mark on findings beside its text rather than under it, either
   * only while there are findings: a palette's box running the full width is a line tall, and growing
   * under the mark would move the list under the pointer. Every other box keeps the room under its text.
   */
  protected readonly findingsMarkBeside = computed(() => this.dense() && this.boxFullWidth());
  /**
   * Keeps the room of the bar over the box telling what `{目標値}` comes to while the line holds
   * none, the bar standing faded in it, for a palette some of whose lines hold one: a line clicked
   * in its list then moves nothing under the pointer, and a second click lands on the same line.
   */
  readonly keepsTargetNumberPlace = input(false);

  /**
   * Whether a slim box keeps the place of the portraits a piece may be shown by, as with the palettes of
   * such a piece out, so that a line of it put in the box makes the box no higher.
   */
  readonly keepsPortraitPlace = input(false);
  /**
   * Whether the bar of tools over the box keeps to one row, scrolling sideways where its tools run past
   * the box's width, as on a small screen and in a low band, where rows of tools would leave little of
   * the box to write in.
   */
  protected readonly oneRowBar = computed(() => this.isCompact() || this.narrow() || this.low());
  /** What the empty box says in place of its keys, for a panel that fills the box its own way. */
  readonly placeholder = input('');
  readonly canSpeak = input(true);
  readonly chatTabidentifier = input('');
  readonly autoCompleteIndex = input(-1);

  readonly gameTypeInput = input('', { alias: 'gameType' });
  readonly gameTypeChange = output<string>();

  private readonly heldGameType = linkedSignal(() => this.gameTypeInput());
  private readonly gameTypes = inject(ChatGameTypeService);

  /** The game system whose dice bot reads the lines sent from this input; see `ChatGameTypeService.of`. */
  readonly rolledGameType = computed(() => this.gameTypes.of(this._sendFrom(), this.heldGameType()));

  /**
   * The game system whose dice bot reads the lines sent from this input; see {@link rolledGameType}.
   * Picking one while a piece speaks sets it for the piece, and otherwise reports it through
   * `gameTypeChange` (see `ChatGameTypeService.pick`).
   */
  get gameType(): string {
    return this.rolledGameType();
  }

  set gameType(gameType: string) {
    if (this.gameTypes.pick(this._sendFrom(), gameType)) return;
    this.heldGameType.set(gameType);
    this.gameTypeChange.emit(gameType);
  }

  readonly sendFromInput = input('', { alias: 'sendFrom' });
  readonly sendFromChange = output<string>();
  private readonly writer = linkedSignal(() => this.sendFromInput());
  private readonly lentLine = new ChatInputLentLine();
  private readonly _sendFrom = computed(() => this.lentLine.owner() ?? this.writer());
  /**
   * The identifier of who the line in the box is said as: the piece whose line was put in it (see
   * {@link putLine}), else whoever writes in it, a character or this seat's own cursor. Setting it
   * chooses who writes, puts a piece's line away and reports through `sendFromChange`.
   */
  get sendFrom(): string {
    return this._sendFrom();
  }
  set sendFrom(sendFrom: string) {
    this.putLineAway();
    this.writer.set(sendFrom);
    this.sendFromChange.emit(sendFrom);
  }

  /**
   * Who says the line in the box, as shown: a piece by its name, or a crowd by what its kind is called;
   * null while the box holds the writer's own.
   */
  protected readonly lineOwnerName = computed(() => {
    const owner = this.lentLine.owner();
    if (owner === null) return null;
    this.objectChange.versionOf(owner)();
    this.objectChange.trackMyCursor();
    const piece = this.objectStore.get(owner);
    if (!(piece instanceof GameCharacter)) return '';
    const name = this.names.shown(piece);
    return this.lentLine.owners().length > 1
      ? this.t('feature.chat.palette.sayAsAllOf', { name: crowdKindOf(name) })
      : name;
  });

  /** What the writer has written: what is in the box, or what was put by for a piece's line in it. */
  readonly writerText = computed(() => this.lentLine.draft() ?? this._text());

  /** Whether the box holds a piece's line, put in it with {@link putLine}. */
  readonly holdsLentLine = computed(() => this.lentLine.owner() !== null);

  /**
   * Whether whose line it is has to be told in place of who writes, in a window of palettes: not where they are
   * the same, as in one that speaks as whichever piece it is turned to.
   */
  protected readonly tellsLineOwner = computed(() => {
    const owners = this.lentLine.owners();
    return owners.length > 0 && (owners.length > 1 || owners[0] !== this.writer());
  });

  /** Whether a line of a palette sent before was brought back into the box, until the box is emptied. */
  private readonly broughtBack = signal(false);

  /** Whether the box holds a line of a palette, whatever was added to it, rather than one typed. */
  private readonly holdsPaletteLine = computed(() => this.holdsLentLine() || this.broughtBack());

  /**
   * Puts a line of a palette in the box, to be said as its piece, or as each of the pieces told where
   * they are more than one, whoever writes in the box. What was being written is put by, and comes back with the writer once the line is sent or put
   * away; what the writer is answering or quoting waits for it as well.
   */
  putLine(owners: readonly string[], text: string): void {
    if (owners.length < 1) return;
    // Held at the height it had, so that what a line is pressed in is not pushed from under the pointer.
    if (this.heldHeight() === null) this.heldHeight.set(this.richBox()?.nativeElement.offsetHeight || null);
    this.putIn.set(true);
    this.lentLine.lay(owners, this.text);
    this.text = text;
  }

  /**
   * Puts the caret in the box after the command of the line in it, for a figure to be added to the roll:
   * after the name at its end, `+2` would be words and not count.
   */
  caretAfterCommand(): void {
    const field = this.textField();
    if (!field) return;
    const at = commandEndOf(this.text);
    field.focus();
    field.setText(this.text, { from: at, to: at });
  }

  /** Puts a piece's line in the box away unsent, and brings back what was being written. */
  putLineAway(): void {
    const draft = this.lentLine.release();
    if (draft !== null) this.comeBackTo(draft);
  }

  /**
   * Escape puts a piece's line away, where nothing nearer to the caret answered the key. The window the
   * box stands in hands the key on as well, for a line pressed in a palette leaves the keys there.
   */
  putLineAwayByKey(event: Event): void {
    if (event.defaultPrevented || !this.holdsLentLine()) return;
    event.preventDefault();
    event.stopPropagation();
    this.putLineAway();
  }

  /**
   * Has the box hold what was being written before: before a piece's line was put in it, or before a window that
   * puts its box away and gets it out again put it away.
   */
  comeBackTo(draft: string): void {
    this.heldHeight.set(null);
    this.putIn.set(false);
    this.text = draft;
    this.textField()?.setText(draft, undefined, false);
    this.previousWritingLength = draft.length;
    this.kickCalcFitHeight();
  }

  /** Has a line said no longer by a piece that is gone, or that this seat may not speak as, and puts it away with the last. */
  private dropLineOfLostPiece(): void {
    const owners = this.lentLine.owners();
    const left = owners.filter(
      (owner) => this.objectStore.get(owner) instanceof GameCharacter && this.speakers.maySpeakAs(owner)
    );
    if (left.length === owners.length) return;
    if (left.length > 0) this.lentLine.narrowTo(left);
    else this.putLineAway();
  }

  readonly sendToInput = input('', { alias: 'sendTo' });
  readonly sendToChange = output<string>();
  private readonly _sendTo = linkedSignal(() => this.sendToInput());
  /**
   * The peer cursors being whispered to, as `writeRecipients` writes them, or empty for everyone;
   * setting it reports through `sendToChange`.
   */
  get sendTo(): string {
    return this._sendTo();
  }
  set sendTo(sendTo: string) {
    this._sendTo.set(sendTo);
    this.sendToChange.emit(sendTo);
  }

  readonly autoCompleteListLen = input(-1);

  readonly textChange = output<string>();
  private readonly _text = signal('');
  /** Whether anything is written, so a palette's box keeps room for the mark on findings beside it. */
  protected readonly hasText = computed(() => this._text().length > 0);
  /**
   * Whether the box holds a piece's line as it was put in, rather than what is typed in it since. It
   * then keeps the height it had as the line came in, so that the palette the line was pressed in holds
   * still; what is typed grows it as before.
   */
  readonly putIn = signal(false);
  /** The height the box is held at while it holds a line put into it; null to fit its line. */
  protected readonly heldHeight = signal<number | null>(null);
  private readonly richBox = viewChild<ElementRef<HTMLElement>>('richBox');
  /** The box the reader has sized by its corner, whose height is then theirs and left alone. */
  private sizedBox: HTMLElement | null = null;
  /** The box a height was last written on, and the height as the box then read it back. */
  private written: { box: HTMLElement; height: string } | null = null;
  /** The line being written; setting it reports through `textChange`. */
  get text(): string {
    return this._text();
  }
  set text(text: string) {
    this._text.set(text);
    if (text.length < 1) {
      this.heldHeight.set(null);
      // A line lent to the box leaves the one put by for it as it was.
      if (!this.holdsLentLine()) this.broughtBack.set(false);
    }
    this.textChange.emit(text);
  }

  readonly chat = output<ChatOutgoing>();

  readonly replyTarget = signal<ChatMessage | null>(null);
  readonly replyToName = computed(() => {
    this.language.currentLang();
    return readableMessageName(this.replyTarget(), this.t);
  });
  readonly replyToText = computed(() => {
    const target = this.replyTarget();
    if (!target) return '';
    this.language.currentLang();
    const text = withoutChatDecoration(readableMessageText(target, this.t)).replace(/\s+/g, ' ').trim();
    return text.length > 80 ? text.slice(0, 80) + '…' : text;
  });

  /** Drops the message being replied to, both here and wherever the asking came from. */
  cancelReply(): void {
    this.replyTarget.set(null);
    if (this.compose) this.compose.clearReply();
    else this.uiSignalService.clearChatReply();
  }

  readonly quoteTarget = signal<ChatMessage | null>(null);
  readonly quoteToName = computed(() => {
    this.language.currentLang();
    return readableMessageName(this.quoteTarget(), this.t);
  });
  readonly quoteToText = computed(() => {
    const target = this.quoteTarget();
    if (!target) return '';
    this.language.currentLang();
    const text = withoutChatDecoration(readableMessageText(target, this.t)).replace(/\s+/g, ' ').trim();
    return text.length > 80 ? text.slice(0, 80) + '…' : text;
  });

  /** Drops the message being quoted, both here and wherever the asking came from. */
  cancelQuote(): void {
    this.quoteTarget.set(null);
    if (this.compose) this.compose.clearQuote();
    else this.uiSignalService.clearChatQuote();
  }

  readonly autoCompleteSwitch = output<number>();

  readonly autoCompleteDo = output<number>();

  constructor() {
    afterNextRender(() => this.toolbarWanted.set(true));
    this.followRowFit();
    this.destroyRef.onDestroy(() => this.closePanel());
    this.objectChange.onObjectChangedForAlias(
      [GameCharacter.aliasName],
      (event) => {
        if (event.identifier !== this.writer()) return;
        const gameCharacter = this.objectStore.get<GameCharacter>(event.identifier);
        if (gameCharacter && !this.maySpeakOn(gameCharacter)) this.giveWay();
      },
      this.destroyRef
    );
    this.speakers.followWhoMaySpeak(() => {
      this.dropLineOfLostPiece();
      if (!this.speakers.maySpeakAs(this.writer())) this.giveWay();
    }, this.destroyRef);
    this.objectChange.peerDisconnect$.subscribe((event) => {
      this.changeSendTo(this.whisperTargets.without(this.sendTo, event.peerId));
    }, this.destroyRef);
    this.objectChange.onObjectChangedForAlias(
      [PeerCursor.aliasName],
      () => this.followWhisperTargets(),
      this.destroyRef
    );
    this.objectChange.objectDeleted$.subscribe((event) => {
      this.dropLineOfLostPiece();
      if (recipientsOf(this.sendTo).includes(event.identifier)) this.followWhisperTargets();
    }, this.destroyRef);
    this.destroyRef.onDestroy(() => {
      this.batchService.remove(this);
      this.kickCalcFitHeight.cancel();
    });
    effect(() => {
      if (this.canSpeak() && this.chatPreferences.richInput()) untracked(() => this.requestEditor());
    });
    effect(() => this.editor.follow());
    // The list of targets stays open as seats are ticked, and grows or shrinks with what stands under them.
    effect(() => {
      this.targets.rows();
      this.targets.keptFromGameMaster();
      const open = untracked(() => this.panel());
      if (open?.which === 'target') afterNextRender(() => open.popover.place(), { injector: this.injector });
    });
    this.refitAcrossLayouts();
    // Written on the box itself rather than bound, so that letting go of it leaves a height the
    // reader gave the box by its corner as it is: a height on the box other than the one last written
    // there was given it by hand, as the browser writes one as the corner is dragged.
    effect(() => {
      const held = this.heldHeight();
      const box = this.richBox()?.nativeElement;
      if (!box || box === this.sizedBox) return;
      if (this.written?.box === box && box.style.height !== this.written.height) {
        this.sizedBox = box;
        return;
      }
      box.style.height = held === null ? '' : `${held}px`;
      this.written = { box, height: box.style.height };
    });
    effect(() => {
      const text = this._text();
      const field = this.richField();
      if (field && untracked(() => field.text()) !== text) untracked(() => field.setText(text));
    });
    effect(() => {
      this.placeholderText();
      untracked(() => this.richField()?.reconfigure());
    });
    let refreshedText: string | null = null;
    let refreshedField: ChatEditorField | null = null;
    effect(() => {
      const session = this.activeSession();
      const field = this.richField();
      if (!session || !field) return;
      const text = this._text();
      if (text.length <= CHAT_HIGHLIGHT_LIMIT) session.annotations();
      this.objectChange.fileVersion();
      untracked(() => {
        if (field === refreshedField && text === refreshedText) field.refreshSoon();
        else field.refresh(field === refreshedField);
      });
      refreshedText = text;
      refreshedField = field;
    });
    afterEveryRender(() => this.richField()?.followRoot());
    this.destroyRef.onDestroy(() => this.editor.destroy());
    effect(() => {
      const req = this.uiSignalService.chatInputTextRequest();
      if (!req) return;
      untracked(() => {
        this.text = (this.text ? this.text + ' ' : '') + req.text;
      });
    });
    effect(() => {
      const req = this.compose ? this.compose.replyRequest() : this.uiSignalService.chatReplyRequest();
      if (!req) {
        this.replyTarget.set(null);
        return;
      }
      untracked(() => {
        const target = this.objectStore.get<ChatMessage>(req.messageIdentifier);
        this.replyTarget.set(target instanceof ChatMessage ? target : null);
        if (!(target instanceof ChatMessage)) return;
        // Kept once the answer is sent or dropped: going back to everyone by itself would say aloud
        // what is written next as the rest of the exchange.
        this.changeSendTo(this.whisperTargets.answering(target) ?? this.sendTo);
        this.focusInput();
      });
    });
    effect(() => {
      if (this.disableQuote()) {
        this.quoteTarget.set(null);
        return;
      }
      const req = this.compose ? this.compose.quoteRequest() : this.uiSignalService.chatQuoteRequest();
      if (!req) {
        this.quoteTarget.set(null);
        return;
      }
      untracked(() => {
        const target = this.objectStore.get<ChatMessage>(req.messageIdentifier);
        this.quoteTarget.set(target instanceof ChatMessage ? target : null);
        if (target instanceof ChatMessage) this.focusInput();
      });
    });
  }

  /**
   * Which of the speaking character's portraits goes with the line.
   *
   * It is kept on the character itself, so choosing one changes it for every peer. It reads 0 and
   * ignores writes when the speaker is not a character.
   */
  get portraitIndex(): number {
    const object = this.objectStore.get(this.sendFrom);
    if (object instanceof GameCharacter) {
      return object.selectedPortraitIndex;
    }
    return 0;
  }

  set portraitIndex(num: number) {
    const object = this.objectStore.get(this.sendFrom);
    if (object instanceof GameCharacter) {
      object.selectedPortraitIndex = num;
    }
  }

  /** The portraits of whoever is speaking, the folder of them in use among what it tells. */
  protected readonly portraitShelf = computed(() => this.portraitShelves.of(this._sendFrom()));
  protected readonly mayKeepPortraits = computed(() => this.portraitShelves.mayKeep(this._sendFrom()));

  /** Turns whoever is speaking to a folder of their portraits, for the room; empty for all of them. */
  protected turnToFolder(folder: string): void {
    this.portraitShelves.use(this._sendFrom(), folder);
  }

  /** Opens the window the speaker's portraits are put in order in. */
  protected arrangePortraits(): void {
    const speaker = this.objectStore.get(this._sendFrom());
    if (speaker instanceof GameCharacter) this.objectPanels.openPortraitArranger(speaker);
  }

  /**
   * Whether the speaker has portraits enough to choose between, so a slider running through them
   * is laid out beside the colours.
   */
  readonly hasPortraitSlider = computed(() => this.portraitShelf().choices.length > 1);

  /** Whether the line is a whisper to the seats chosen rather than a message to everyone. */
  get isDirect(): boolean {
    return this.sendTo != null && this.sendTo.length > 0;
  }

  /** The colours the lines go out in, for whoever is speaking. */
  protected readonly colors: ChatInputColors = new ChatInputColors({
    sendFrom: () => this._sendFrom(),
    sayers: () => (this.lentLine.owners().length > 0 ? this.lentLine.owners() : [this._sendFrom()]),
  });

  /** How the next line is staged, as picked from the staging button's popover; gone once it is sent. */
  protected readonly staging = new ChatInputStaging();

  /** What the staging button says it is, with what is chosen for the next line where anything is. */
  protected readonly stagingTitle = computed(() => {
    const labels = vnEmoteLabels(this.staging.emote(), this.t);
    if (labels.length < 1) return this.t('feature.chat.input.staging');
    return this.t('feature.chat.input.stagingChosen', { labels: labels.join('・') });
  });

  /** Which of the three colour slots the next line is sent in. */
  readonly colorSelectNo = this.colors.selected;

  /** Whether the speaker is a character rather than this seat's own cursor. */
  get isGameCharacter(): boolean {
    const object = this.objectStore.get(this.sendFrom);
    if (object instanceof GameCharacter) {
      return true;
    }
    return false;
  }

  /** The speaking character's chat colour in the given slot; see {@link ChatInputColors.characterColorOf}. */
  characterChatColor(num: number): string {
    return this.colors.characterColorOf(num);
  }

  /** The colour in the slot currently chosen, which the next line is sent in. */
  get selectChatColor(): string {
    return this.colors.selectedColor;
  }

  /**
   * How the line being written will look, in the slot chosen, shown as well while the slots are out to
   * be chosen from. An empty box is drawn as any other field the rest of the time.
   */
  protected readonly lineLook = computed(() =>
    this.hasText() || this.openPanel() === 'colors' ? this.colors.lineLook() : null
  );

  /** The colour the line is sent in, as the colour button draws it; see {@link ChatInputColors.lineInk}. */
  protected readonly lineInk = this.colors.lineInk;

  /** The speaker's chat colour in the given slot; see {@link ChatInputColors.colorOf}. */
  chatColor(num: number): string {
    return this.colors.colorOf(num);
  }

  /** This seat's own chat colour in the given slot. */
  playerChatColor(num: number): string {
    return this.colors.playerColorOf(num);
  }

  /** Has whoever is speaking speak in one of their three colours from now on; see {@link ChatInputColors.select}. */
  setColorNum(num: number): void {
    this.colors.select(num);
  }

  /**
   * The data element of the speaking character's chosen portrait, or null when the speaker has none
   * at that index.
   */
  get selectedPortrait(): DataElement | null {
    const object = this.objectStore.get(this.sendFrom);
    if (object instanceof GameCharacter) {
      if (object.imageDataElement && object.imageDataElement.children.length > this.portraitIndex) {
        return object.imageDataElement.children[this.portraitIndex] ?? null;
      }
    }
    return null;
  }

  /**
   * The picture shown beside the input.
   *
   * The chosen portrait comes first, then the character's own image or the player's icon, and
   * `ImageFile.Empty` when there is none.
   */
  get imageFile(): ImageFile {
    if (this.selectedPortrait) {
      const image = this.imageStorage.get(this.selectedPortrait.value as string);
      return image ? image : ImageFile.Empty;
    }

    const object = this.objectStore.get(this.sendFrom);
    let image: ImageFile | null = null;
    if (object instanceof GameCharacter) {
      image = object.imageFile;
    } else if (object instanceof PeerCursor) {
      image = object.image;
    }
    return image ? image : ImageFile.Empty;
  }

  /**
   * Who speaks, as the top of a docked input shows them: the name, the picture beside the line, the
   * first letter of the name for a speaker without one, the colour the letter stands on, and the
   * colour the name is drawn in: the line's own where it reads on the page, the page's text colour
   * where it does not.
   */
  protected readonly speakerLook = computed(() => {
    const identifier = this._sendFrom();
    this.objectChange.versionOf(identifier)();
    this.objectChange.fileVersion();
    this.objectChange.trackMyCursor();
    const speaker = this.objectStore.get(identifier);
    const name =
      speaker instanceof GameCharacter ? this.names.shown(speaker) : speaker instanceof PeerCursor ? speaker.name : '';
    return {
      name,
      url: this.imageFile.url,
      initial: [...name.trim()][0] ?? '',
      face: this.colors.colorOf(this.colors.selected()),
      ink: this.colors.nameInk() ?? 'var(--ui-text)',
    };
  });

  /** The speakers this seat spoke as lately in the tab, read as the list of speakers opens. */
  private readonly recentSpeakers = signal<string[]>([]);

  private noteRecentSpeakers(): void {
    const tab = this.objectStore.get(this.chatTabidentifier());
    this.recentSpeakers.set(tab instanceof ChatTab ? recentSpeakersOf(tab.chatMessages) : []);
  }

  /**
   * The speakers a docked input lists to pick from, with their faces: those spoken as lately first,
   * then the other characters, then this seat itself where it may speak as itself here.
   */
  protected readonly speakerChoices = computed<ChatPickRow[]>(() => {
    this.language.currentLang();
    this.objectChange.fileVersion();
    this.objectChange.trackMyCursor();
    const rows: ChatPickRow[] = this.gameCharacters().map((character) => ({
      id: character.identifier,
      name: this.names.shown(character),
      face: { url: character.imageFile?.url ?? '', ink: chatInkOf(character) },
    }));
    const me = this.myPeer;
    rows.push({
      id: me.identifier,
      name: me.name,
      note: this.t('feature.chat.input.you'),
      face: { url: me.image?.url ?? '', ink: this.colors.ownInk() },
    });
    return speakerRows(rows, this.recentSpeakers(), {
      recent: this.t('feature.chat.input.recentSpeakers'),
      others: this.t('feature.chat.input.otherSpeakers'),
    });
  });

  /** Whom the line goes to, as its button says it and its list offers it. */
  protected readonly targets = new ChatTargetChoices({
    chosen: () => this._sendTo(),
    choose: (chosen) => (this.sendTo = chosen),
  });

  /** What the button that chooses whom the line goes to says: everyone, or a whisper and to whom. */
  protected readonly targetLabel = computed(() => {
    this.language.currentLang();
    const everyone = this.docked() && this.docked() !== 'palettes' ? 'toEveryone' : 'everyone';
    return this.targets.whisperLabel() || this.t(`feature.chat.input.${everyone}`);
  });

  /** Speaks as the one picked from the list, and goes back to the box. */
  protected pickSpeaker(identifier: string): void {
    this.closePanel();
    this.sendFrom = identifier;
    this.focusInput();
  }

  /** Sends the line to everyone, the one seat or the group picked from the list, and goes back to the box. */
  protected pickTarget(chosen: string): void {
    this.closePanel();
    this.sendTo = chosen;
    this.focusInput();
  }

  /**
   * The characters this seat may speak as. A piece the room keeps this seat from speaking as is left
   * out, the one chosen as well, which gives way. A piece on the table it cannot see is left out, so
   * the list does not name what the dark or the fog is keeping back; the one already chosen stays.
   * Where the silent ones are listed, as beside a palette, a piece whose contents this seat may not
   * view is left out too, as its palette may not be opened. A piece whose name is kept from this seat is
   * left out, as the list would name it.
   */
  readonly gameCharacters = computed(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const kept = new Map<string, Signal<boolean>>();
    const listed: GameCharacter[] = [];
    for (const character of this.objectStore.getObjects<GameCharacter>(GameCharacter)) {
      const identifier = character.identifier;
      const speaks =
        kept.get(identifier) ?? this.speaksAsPiece.get(identifier) ?? computed(() => this.listsToSpeakAs(identifier));
      kept.set(identifier, speaks);
      if (speaks()) listed.push(character);
    }
    this.speaksAsPiece = kept;
    return listed;
  });

  /**
   * Whether each piece is listed, as `gameCharacters` last worked it out, so a piece moving is asked
   * again and the rest are left as they were.
   */
  private speaksAsPiece = new Map<string, Signal<boolean>>();

  /** Whether a piece is listed among those this seat may speak as; see {@link gameCharacters}. */
  private listsToSpeakAs(identifier: string): boolean {
    this.objectChange.versionOf(identifier)();
    this.objectChange.trackMyCursor();
    const character = this.objectStore.get<GameCharacter>(identifier);
    if (!(character instanceof GameCharacter)) return false;
    const ignoreNonTalk = this.listsSilent();
    const chosen = this.writer();
    // The one chosen stays listed, so the select does not go blank where it is kept from view since.
    return (
      allowsChat(character, this.myPeer.peerId, ignoreNonTalk) &&
      this.speakers.maySpeakAs(identifier) &&
      (identifier === chosen ||
        (this.vision.mayBeNamed(character) && (!ignoreNonTalk || this.disclosure.canView(character))))
    );
  }

  /** Lets the one chosen to speak give way to this seat itself, as one that may no longer be spoken as does. */
  private giveWay(): void {
    this.sendFrom = this.myPeer.identifier;
  }

  /**
   * Whether the character chosen to speak may go on being spoken as: one that may speak from where
   * it is, and not one the game master has since put out of sight of this seat.
   */
  private maySpeakOn(character: GameCharacter): boolean {
    if (!allowsChat(character, this.myPeer.peerId, this.listsSilent())) return false;
    return !isPutOutOfSight(character) || this.vision.mayBeListed(character);
  }

  /** This box's typing notices, which rest a while after each (`WRITING_NOTICE_REST_MS`). */
  private readonly writingNotice = new WritingNotice(inject(WRITING_NOTICE_SEND));
  private previousWritingLength: number = 0;

  private readonly diceBotCatalog = inject(DiceBotCatalogService);

  /** The game systems offered in the dice bot selector. */
  get diceBotInfos() {
    return this.diceBotCatalog.infos();
  }
  /** How the dice bot selector finds a game system from what is typed into it. */
  readonly searchDiceBot = matchesDiceBotSearch;
  /** This seat's own peer cursor. */
  get myPeer(): PeerCursor {
    return PeerCursor.myCursor;
  }

  /**
   * Moves the whisper onto the cursors its targets came back on, as after a target opened the page
   * again, so that the choice shows who it still goes to.
   */
  private followWhisperTargets(): void {
    this.changeSendTo(this.whisperTargets.followed(this.sendTo));
  }

  /** Changes whom the line goes to where that is not whom it goes to already. */
  private changeSendTo(chosen: string): void {
    if (chosen !== this.sendTo) this.sendTo = chosen;
  }

  /**
   * Tells the other peers this seat is typing, and grows the text area to fit.
   *
   * The notice goes out at most once every 200ms and only while the text is getting longer. A
   * whisper only notifies the peers being whispered to.
   */
  onInput() {
    this.openUp();
    if (!this.writingNotice.resting && this.previousWritingLength <= this.text.length) {
      this.writingNotice.tell(this.chatTabidentifier(), writingNoticePeersOf(this.sendTo), this.sendFrom);
    }
    this.previousWritingLength = this.text.length;
    this.calcFitHeight();
  }

  /**
   * Replaces the draft with an earlier or later line from this input's history, on Ctrl+Up and
   * Ctrl+Down.
   */
  moveHistory(event: Event | null, direction: number) {
    if (event) event.preventDefault();
    this.putLineAway();
    const { text, ofPalette } = this.chatHistory.navigate(direction);
    this.text = text;
    this.broughtBack.set(ofPalette);
    this.previousWritingLength = this.text.length;
    this.kickCalcFitHeight();
  }

  /**
   * Asks the parent to move the auto-complete highlight, on the arrow keys.
   *
   * The caret keeps moving as usual unless there is more than one suggestion to step through.
   */
  selectAutoComplete(event: Event, direction: number) {
    if (this.autoCompleteListLen() > 1) {
      if (event) event.preventDefault();
    }
    this.autoCompleteSwitch.emit(direction);
  }

  /**
   * Sends the draft, from the Enter key or the send button.
   *
   * It does nothing for a seat that may not speak, for an empty draft, or while an IME is
   * composing. While a suggestion is highlighted it asks the parent to apply that instead. The
   * message is emitted under the game system the dice bot hands over for the line, which does not
   * wait for the system's code when the line cannot be a secret roll; the draft, reply and quote are
   * cleared at once. The box itself is emptied as well, since an Enter that comes before what was
   * typed has been drawn leaves the binding holding the empty draft from before, with nothing to change.
   */
  sendChat(event: Event | null) {
    if (event) event.preventDefault();

    if (!this.canSpeak()) return;
    if (!this.text.length) return;
    if (event && (event as KeyboardEvent).key !== 'Enter') return;
    if (event && (event as KeyboardEvent).isComposing) return;

    if (this.autoCompleteIndex() >= 0) {
      this.autoCompleteDo.emit(this.autoCompleteIndex());
      return;
    }

    const lone = this.loneStamp();
    if (lone) {
      this.chatHistory.push(this.text);
      this.text = '';
      this.textField()?.setText('', undefined, false);
      this.previousWritingLength = 0;
      this.kickCalcFitHeight();
      this.forEachSayer(() => this.sendStamp(lone));
      this.putLineAway();
      return;
    }
    this.sendDraft();
  }

  /**
   * The stamp a line is made of, where it is one stamp alone with nothing said, no reply and no quote:
   * such a line goes out as a stamp sent on its own, drawn large by every version.
   */
  private loneStamp(): string | null {
    if (!this.holdsLentLine() && (this.replyTarget() || this.quoteTarget())) return null;
    const stamps = inlineStampsAlone(this.text);
    if (stamps?.length !== 1) return null;
    const [stampId] = stamps;
    return this.stampRules.allows('line', stampId) && stampOf(stampId) ? stampId : null;
  }

  /** Does what sends a line once for whoever the box speaks as, or for each of the pieces its line is said as in turn. */
  private forEachSayer(send: () => void): void {
    const owners = this.lentLine.owners();
    if (owners.length < 2) {
      send();
      return;
    }
    for (const owner of owners) {
      this.lentLine.narrowTo([owner]);
      send();
    }
  }

  /**
   * Sends what the box holds, with the number to beat the reader picked for it where they picked
   * one and the staging picked for it, and clears the box, the reply, the quote, the pick and the
   * staging.
   */
  private sendDraft(): void {
    if (!this.sendFrom.length) this.sendFrom = this.myPeer.identifier;
    const lent = this.holdsLentLine();
    const ofPalette = this.holdsPaletteLine();

    this.chatHistory.push(this.text, ofPalette);

    const said = {
      text: this.text,
      sendTo: this.sendTo,
      replyTo: lent ? '' : (this.replyTarget()?.identifier ?? ''),
      quoteOf: lent ? '' : (this.quoteTarget()?.identifier ?? ''),
      toTicker: this.showsTickerSwitch() && this.sendsToTicker(),
      targetNumber: this.lintSession.targetNumber()?.chosen?.total,
      vnEmote: this.staging.code(),
      ofPalette,
    };
    this.forEachSayer(() => {
      const draft = {
        ...said,
        sendFrom: this.sendFrom,
        portraitIndex: this.portraitIndex,
        color: this.selectChatColor,
        bubbles: this.colors.selectedBubbles,
      };
      DiceBot.gameSystemForLineAsync(this.gameType, draft.text)
        .then((gameSystem) => this.chat.emit(composeChatOutgoing({ ...draft, gameSystem })))
        .catch((reason: unknown) => Logger.error('[ChatInput] 発言を送れませんでした', reason));
    });
    this.whisperTargets.noteWhispered(this.sendTo);
    this.chosenTargetNumber.set('');
    this.staging.reset();
    this.text = '';
    this.textField()?.setText('', undefined, false);
    this.previousWritingLength = this.text.length;
    this.kickCalcFitHeight();
    if (lent) {
      this.putLineAway();
      return;
    }
    this.cancelReply();
    this.cancelQuote();
  }

  /** Opens the stamps over their button in the bar, the one picked going in at the caret. */
  protected openStamps(anchor: EventTarget | null): void {
    if (!isElementNode(anchor)) return;
    this.stampPicker.toggle(anchor, 'line', (stampId) => this.putStamp(stampId), 'end', 'up');
  }

  /**
   * Puts a stamp in at the caret, as an emoji is, to go out with the words round it, where the room
   * lets it be sent: a chip in the editor, its written form in the plain box. One that cannot be
   * written into a line, as a picture known by an address with an at mark in it, goes out as a line
   * of its own.
   */
  private putStamp(stampId: string): void {
    if (!this.canSpeak() || !this.stampRules.allows('line', stampId)) return;
    if (!isInlineStampId(stampId)) {
      this.sendStamp(stampId);
      return;
    }
    const label = stampLabel(stampId, this.t, (imageIdentifier) => this.stampPacks.nameOf(imageIdentifier));
    this.writeIntoField((field) =>
      field.insertChip({ kind: 'stamp', id: stampId, label, raw: inlineStampToken(label, stampId) }, 'caret')
    );
  }

  /**
   * Sends a stamp as a line of its own, from whoever the box speaks as and to whoever it speaks to,
   * in its colour and with the staging picked, as a line made of one stamp alone goes out, and clears
   * the staging.
   */
  sendStamp(stampId: string): void {
    if (!this.canSpeak() || !this.stampRules.allows('line', stampId)) return;
    const words = stampWords(stampId, this.t, (imageIdentifier) => this.stampPacks.nameOf(imageIdentifier));
    if (words.length < 1) return;
    if (!this.sendFrom.length) this.sendFrom = this.myPeer.identifier;
    this.whisperTargets.noteWhispered(this.sendTo);
    this.chat.emit(
      composeStampOutgoing(
        {
          sendFrom: this.sendFrom,
          sendTo: this.sendTo,
          portraitIndex: this.portraitIndex,
          color: this.selectChatColor,
          bubbles: this.colors.selectedBubbles,
          vnEmote: this.staging.code(),
        },
        stampId,
        words
      )
    );
    this.staging.reset();
  }

  /**
   * Refits the box on the next task, after the new text has reached the DOM; repeated calls before
   * then run it once.
   */
  readonly kickCalcFitHeight = coalesce(() => this.calcFitHeight(), 0);

  /**
   * Lets a palette's box fit what it holds again, as something is typed in it or it is pressed: not as
   * it is focused, which picking the number to beat does too, without the reader touching it.
   */
  protected openUp(): void {
    if (!this.putIn() && this.heldHeight() === null) return;
    this.putIn.set(false);
    this.heldHeight.set(null);
    this.kickCalcFitHeight();
  }

  /**
   * Takes a press on the rich box as the box being taken up to be written in, but for one by a mouse
   * or a pen on its resize corner, its bottom-right 16 pixels, which sizes it by hand instead.
   */
  protected onRichBoxPointerDown(event: PointerEvent): void {
    const rect = this.richBox()?.nativeElement.getBoundingClientRect();
    const onCorner = rect && event.clientX > rect.right - 16 && event.clientY > rect.bottom - 16;
    if (onCorner && event.pointerType !== 'touch') return;
    this.openUp();
  }

  /**
   * Grows or shrinks the box to its content, unless the user has resized it by hand. A palette's box
   * keeps its height while it holds a line picked into it (see {@link putIn}).
   */
  calcFitHeight() {
    if (this.putIn() && this.text.length > 0) return;
    this.textField()?.refit();
  }

  /**
   * Fits the box to its line again as the dense layout is turned on or off. The height the plain box
   * was fitted to is written on the box itself, and would hold it at the height of the layout it was
   * fitted in until something is typed. The box is left as it is when the input is first drawn.
   */
  private refitAcrossLayouts(): void {
    let wasDense: boolean | null = null;
    effect(() => {
      const dense = this.denseLayout.active();
      if (wasDense !== null && wasDense !== dense) untracked(() => this.kickCalcFitHeight());
      wasDense = dense;
    });
  }

  /**
   * Notes when the user grabs the box's resize corner, so its height is left to them from then on.
   */
  onTextAreaPointerDown(event: PointerEvent) {
    this.plainField()?.notePointerDown(event);
    this.openUp();
  }

  /** Starts fetching the dice bot for the game system just picked in the selector. */
  loadDiceBot(gameType: string) {
    this.dicebotHelper.load(gameType);
  }

  /** The dice bot chosen, by the name it is listed under. */
  protected diceBotName(): string {
    return this.diceBotInfos.find(({ id }) => id === this.gameType)?.name ?? this.gameType;
  }

  /**
   * Whether the current game system is in the dice bot catalogue; when it is not, the input warns
   * that no dice bot was found.
   */
  isGameTypeInList(): boolean {
    return this.dicebotHelper.isGameTypeInList(this.gameType, this.diceBotInfos);
  }

  /** Opens the help for the current game system's dice bot, from the ? button. */
  showDicebotHelp() {
    this.dicebotHelper.showHelp(this.gameType);
  }

  /** Opens the chat colour settings for the speaker, or closes them; see {@link ChatInputColors.openSetting}. */
  showColorSetting(): void {
    this.colors.openSetting();
  }
}
