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
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { CharacterMacroService } from '@axe/application/chat/character-macro.service';
import { ChatLintService } from '@axe/application/chat/chat-lint.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ChatPaletteRegistryService } from '@axe/application/chat/chat-palette-registry.service';
import { ChatPaletteWriteService } from '@axe/application/chat/chat-palette-write.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { PaletteFoldService } from '@axe/application/chat/palette-fold.service';
import { VisibleChatTabsService } from '@axe/application/chat/visible-chat-tabs.service';
import { DiceBotCatalogService } from '@axe/application/dice/dice-bot-catalog.service';
import { HotbarFillService } from '@axe/application/hotbar/hotbar-fill.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { clamp } from '@axe/core/util/clamp';
import { debounce } from '@axe/core/util/debounce';
import { splitSearchTerms } from '@axe/core/util/text-search';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatOutgoing } from '@axe/domain/chat/chat-outgoing';
import { ChatPalette } from '@axe/domain/chat/chat-palette';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { keptTabOf, tabBeside } from '@axe/domain/chat/chat-tab-cycle';
import { canRoleSpeakTab } from '@axe/domain/chat/chat-tab-permission';
import { headingsOverLine, paletteHeadingKeys, rowsUnfolded } from '@axe/domain/chat/palette-fold';
import { PaletteRow, paletteRowsOf, paletteTabsOf } from '@axe/domain/chat/palette-rows';
import { holdsTargetNumber } from '@axe/domain/chat/target-number';
import { DataElement } from '@axe/domain/data/data-element';
import { emptyHotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ChatComposeService } from '@axe/features/chat/chat-compose.service';
import { CHAT_HIGHLIGHT_LIMIT } from '@axe/features/chat/chat-editor/chat-editor-loader';
import { ChatInputComponent } from '@axe/features/chat/chat-input/chat-input.component';
import { editsTextInPlace } from '@axe/features/chat/chat-input/chat-input-helpers';
import { ChatSyntaxSourceService } from '@axe/features/chat/chat-input/chat-syntax-source.service';
import { PaletteSearchResult, searchPaletteRows } from '@axe/features/chat/chat-palette/chat-palette-search';
import { ChatPaletteTabService } from '@axe/features/chat/chat-palette/chat-palette-tab.service';
import { PaletteEditorMount } from '@axe/features/chat/chat-palette/palette-editor-mount';
import { ChatTabStripComponent } from '@axe/features/chat/chat-tab-strip/chat-tab-strip.component';
import { ChatTickerSelectionService } from '@axe/features/chat/chat-ticker-selection.service';
import { GameDataElementComponent } from '@axe/features/data-element/game-data-element/game-data-element.component';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { ComposingMarkDirective } from '@axe/ui/directives/composing-mark.directive';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The attribute the editor a palette is written in is found by, apart from the chat input's: the
 * keys that switch tabs from the input move the caret in here, as they do in any other text.
 */
const PALETTE_TEXT_ATTR = 'data-chat-palette-text';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-palette',
  templateUrl: './chat-palette.component.html',
  host: {
    class: 'block h-full',
    tabindex: '-1',
    '(keydown.control.arrowleft)': 'switchTabByKey($event, -1)',
    '(keydown.control.arrowright)': 'switchTabByKey($event, 1)',
  },
  imports: [
    ComposingMarkDirective,
    TextTooltipDirective,
    FormsModule,
    ChatInputComponent,
    ChatTabStripComponent,
    GameDataElementComponent,
    UiEmptyStateComponent,
    TranslocoModule,
  ],
  // One of these to a palette, so its input answers what was asked of it and nobody else's.
  providers: [ChatComposeService],
})
export class ChatPaletteComponent {
  protected readonly isCompact = inject(ViewportService).isCompact;
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly paletteWrite = inject(ChatPaletteWriteService);
  private readonly names = inject(PieceNameService);
  private readonly hotbarFill = inject(HotbarFillService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  chatMessageService = inject(ChatMessageService);
  private readonly panelService = inject(PanelService);
  private readonly objectStore = inject(ObjectStore);
  private readonly disclosure = inject(DisclosureService);
  private readonly speakers = inject(ChatSpeakerService);
  private readonly characterMacro = inject(CharacterMacroService);
  private readonly chatTickerSelection = inject(ChatTickerSelectionService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly language = inject(LanguageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly chatPaletteRegistry = inject(ChatPaletteRegistryService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly tabMemory = inject(ChatPaletteTabService);
  private readonly folds = inject(PaletteFoldService);

  readonly rootElementRef = viewChild.required<ElementRef<HTMLElement>>('root');
  readonly chatInputComponent = viewChild.required<ChatInputComponent>('chatInput');
  readonly paletteListRef = viewChild<ElementRef<HTMLDivElement>>('paletteList');
  readonly completeSelectRef = viewChild<ElementRef<HTMLSelectElement>>('completeSelect');
  readonly editTextRef = viewChild<ElementRef<HTMLTextAreaElement>>('editText');

  private readonly syntaxSource = inject(ChatSyntaxSourceService);
  private readonly paletteEditorHost = viewChild<ElementRef<HTMLElement>>('paletteEditorHost');

  /** The editor the palette's text is written in, fetched and put in the edit area for a reader who has it on. */
  private readonly editor: PaletteEditorMount = new PaletteEditorMount({
    isEditing: () => this.isEdit(),
    place: () => this.paletteEditorHost()?.nativeElement ?? null,
    textArea: () => this.editTextRef()?.nativeElement ?? null,
    text: () => this.editPalette(),
    api: {
      mode: 'palette',
      marker: PALETTE_TEXT_ATTR,
      placeholder: () => this.t('feature.chat.palette.editPlaceholder'),
      changed: (text) => this.editPalette.set(text),
      session: () => this.paletteLint,
      completionWords: () => this.syntaxSource.completionWordsFor(this.character()?.identifier ?? ''),
      language: () => this.syntaxSource.tagLanguage(),
      cutInNames: () => this.syntaxSource.chatCutInNames(),
      portraitImage: (raw) => this.syntaxSource.portraitImage(this.character()?.identifier ?? '', raw),
      translate: (key, params) => this.t(key, params),
      stampHtml: (stampId, key) => this.syntaxSource.stampHtml(stampId, key),
    },
  });

  /** Whether the palette is written in the editor; see {@link PaletteEditorMount.active}. */
  protected readonly editsInEditor = this.editor.active;

  /** What is written in the palette, checked line by line as it will be sent from it. */
  private readonly paletteLint = inject(ChatLintService).watch({
    text: computed(() => this.editPalette()),
    sendFrom: computed(() => this.character()?.identifier ?? ''),
    gameType: computed(() => this.rolledGameType()),
    path: 'palette',
    mode: 'palette',
    tabIdentifier: computed(() => this.chatTabidentifier()),
  });

  readonly character = signal<GameCharacter | null>(null);

  readonly selectedLine = signal<number>(-1);

  readonly paletteRows = computed((): PaletteRow[] => {
    const char = this.character();
    const palette = char?.chatPalette ?? null;
    if (!palette) return [];
    this.objectChange.versionOf(palette.identifier)();
    return paletteRowsOf(palette.getPalette());
  });

  /**
   * Whether a line of the palette, a variable among them, holds a `{目標値}`: the input keeps the room
   * of the bar telling what it comes to for as long as one does, so a line clicked moves no other.
   */
  readonly usesTargetNumber = computed(() =>
    this.paletteRows().some((row) => (row.kind === 'command' || row.kind === 'variable') && holdsTargetNumber(row.text))
  );

  /**
   * The headings, for the list a panel in its own window is given instead of the menu.
   *
   * The menu behind the headings button opens where the pointer is, and the pointer is only
   * followed in the window the app started in, so over there it lands somewhere the reader
   * cannot see. A plain list needs nowhere to be put.
   */
  readonly paletteHeadings = computed((): PaletteRow[] => this.shownRows().filter((row) => row.kind === 'heading'));

  /**
   * A heading's name in the headings menu and list: a sub-heading's set in under the heading it
   * stands under, after the mark it is drawn with in the palette.
   */
  headingIndexName(row: PaletteRow, subheadingBullet: string): string {
    const name = row.headingName ?? '';
    return row.parent ? `\u3000${subheadingBullet}${name}` : name;
  }

  /** The tabs the palette is parted into by its `◆◆name` lines; none for a palette with no such line. */
  readonly paletteTabs = computed(() => paletteTabsOf(this.paletteRows()));

  /** The tab open, kept for each character while the page is; -1 for a palette with no tabs. */
  readonly activeTab = computed(() => {
    const tabs = this.paletteTabs();
    if (tabs.length < 1) return -1;
    return Math.min(this.tabMemory.tabOf(this.character()?.identifier ?? ''), tabs.length - 1);
  });

  /** The rows drawn: those of the tab open, or the whole palette where it has no tabs. */
  readonly shownRows = computed((): PaletteRow[] => {
    const at = this.activeTab();
    return at < 0 ? this.paletteRows() : this.paletteTabs()[at].rows;
  });

  /** The key each heading of the palette is folded by, by its line, over every tab. */
  private readonly headingKeys = computed(() => paletteHeadingKeys(this.paletteRows()));

  /** The keys of the headings this reader keeps folded in this piece's palette. */
  private readonly foldedHeadings = computed(() => this.folds.foldedOf(this.character()?.name ?? ''));

  /** The rows drawn in the list: those of the tab open, with the rows under a folded heading left out. */
  readonly drawnRows = computed((): PaletteRow[] =>
    rowsUnfolded(this.shownRows(), this.headingKeys(), this.foldedHeadings())
  );

  /** Whether a heading of the palette is folded shut. */
  isFolded(row: PaletteRow): boolean {
    return this.foldedHeadings().has(this.headingKeys().get(row.lineIndex) ?? '');
  }

  /** Folds a heading shut, or opens it, for this piece's palette in this browser. */
  toggleFold(row: PaletteRow): void {
    const key = this.headingKeys().get(row.lineIndex);
    if (key === undefined) return;
    this.folds.setFolded(this.character()?.name ?? '', key, !this.isFolded(row));
  }

  /** Folds every heading of the palette shut, or opens them all. */
  private foldAll(folded: boolean): void {
    this.folds.setAllFolded(this.character()?.name ?? '', [...this.headingKeys().values()], folded);
  }

  /** The menu of a heading: folding every heading of the palette, and opening them all. */
  onHeadingMenu(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.contextMenuService.open({ x: event.clientX, y: event.clientY }, [
      { name: this.t('feature.chat.palette.foldAll'), action: () => this.foldAll(true) },
      { name: this.t('feature.chat.palette.unfoldAll'), action: () => this.foldAll(false) },
    ]);
  }

  /** Opens a tab of the palette, and keeps it open for this character while the page is. */
  chooseTab(index: number): void {
    this.tabMemory.choose(this.character()?.identifier ?? '', index);
  }

  readonly searchResultsRef = viewChild<ElementRef<HTMLElement>>('searchResultsList');

  /** What is typed into the search box under the palette. */
  readonly searchQuery = signal('');

  /** Whether any word is searched for, so the results are shown under the palette. */
  readonly isSearching = computed(() => splitSearchTerms(this.searchQuery()).length > 0);

  /** The lines holding what is searched for, in the order they are listed under the palette. */
  readonly searchResults = computed(() => searchPaletteRows(this.paletteRows(), this.searchQuery()));

  /**
   * The result Enter takes into the input, moved with the arrow keys; back on the first whenever the
   * results change.
   */
  readonly activeSearchResult = linkedSignal({ source: this.searchResults, computation: () => 0 });

  /** Whether this palette stands in a window of its own. */
  readonly windowed = this.panelService.windowed;

  /** The selected character's chat palette, or null when no character is selected. */
  get palette(): ChatPalette | null {
    return this.character()?.chatPalette ?? null;
  }

  /** Whether this seat may rewrite the palette and its dice bot, as {@link ChatPaletteWriteService.mayWrite} says. */
  readonly mayEdit = computed(() => this.paletteWrite.mayWrite(this.palette));

  private readonly _gameType = linkedSignal(() => this.character()?.chatPalette?.dicebot ?? '');

  /**
   * The dice bot lines from this palette are rolled with.
   *
   * Setting it also writes the choice to the selected character's palette, so it stays with the
   * character, unless this seat may not rewrite the palette.
   */
  get gameType(): string {
    return this._gameType();
  }

  /** The game system the palette's lines are rolled with, as its input sends them, taken from the input itself. */
  private readonly rolledGameType = computed(() => this.chatInputComponent().rolledGameType());
  set gameType(gameType: string) {
    this._gameType.set(gameType);
    const char = this.character();
    if (char?.chatPalette) this.paletteWrite.setDiceBot(char.chatPalette, gameType);
  }

  /**
   * The identifier of the character the palette speaks as, or empty; setting it selects that
   * character.
   */
  get sendFrom(): string {
    return this.character()?.identifier ?? '';
  }
  set sendFrom(sendFrom: string) {
    this.onSelectedCharacter(sendFrom);
  }

  /**
   * The tab the palette spoke into when it went away or out of view, gone back to once it is back, as
   * a tab a join sets aside comes back once the room hands it over. Forgotten once another is picked.
   */
  private lostTab = '';

  /**
   * The tab the palette speaks into, moved off one gone away or out of view and back onto it once it
   * is back; see {@link keptTabOf}.
   */
  readonly chatTabidentifier = linkedSignal<ChatTab[], string>({
    source: () => this.visibleChatTabs(),
    computation: (visible, previous) => {
      const kept = keptTabOf(visible, previous?.value ?? '', this.lostTab);
      this.lostTab = kept.lost;
      return kept.tab;
    },
  });

  /** Speaks into the tab the reader picked, forgetting any tab lost. */
  protected pickTab(identifier: string): void {
    this.lostTab = '';
    this.chatTabidentifier.set(identifier);
  }
  readonly text = signal<string>('');
  sendTo: string = '';

  readonly autoCompleteListSignal = computed<string[]>(() => {
    const t = this.text();
    if (t.length <= 1) return [];
    const palette = this.character()?.chatPalette ?? null;
    if (!palette) return [];
    this.objectChange.versionOf(palette.identifier)();
    return palette.paletteMatch(t);
  });

  readonly isEdit = signal(false);
  readonly editPalette = signal('');
  readonly viewMode = signal<'palette' | 'character'>('palette');

  /** The tabs this seat's role may read, as the chat window lists them. */
  readonly visibleChatTabs = inject(VisibleChatTabsService).tabs;

  /** Whether this seat's role may speak in the tab lines are sent to. */
  readonly canSpeakCurrentTab = computed(() => {
    const tab = this.visibleChatTabs().find((candidate) => candidate.identifier === this.chatTabidentifier());
    if (!tab) return false;
    return canRoleSpeakTab(tab, PeerCursor.myRole);
  });

  /** The 400ms after a line is clicked in which a second click on it sends it. */
  private readonly secondClickWindow = debounce(() => {}, 400);
  private readonly diceBotCatalog = inject(DiceBotCatalogService);

  /** The dice bots there are to choose from, as listed by the dice bot catalog. */
  get diceBotInfos() {
    return this.diceBotCatalog.infos();
  }

  /** The chat tab lines from the palette are sent to, as picked from the tab pills at the top. */
  get chatTab(): ChatTab {
    return this.objectStore.get<ChatTab>(this.chatTabidentifier())!;
  }
  /** The cursor of the local peer, the player using this palette. */
  get myPeer(): PeerCursor {
    return PeerCursor.myCursor;
  }
  /** Every peer cursor in the room, the local peer's own included. */
  get otherPeers(): PeerCursor[] {
    return this.objectStore.getObjects(PeerCursor);
  }

  /**
   * Switches the palette to a character, for the NPC bar and the owned-character list to call
   * through the palette registry.
   */
  setCharacterById(identifier: string): void {
    this.onSelectedCharacter(identifier);
  }

  constructor() {
    this.chatPaletteRegistry.register(this);
    // The title names the piece as this seat is told it, so it follows the piece and the seat's role.
    effect(() => {
      const character = this.character();
      if (character) this.objectChange.versionOf(character.identifier)();
      this.objectChange.trackMyCursor();
      untracked(() => this.updatePanelTitle());
    });
    this.objectChange.objectDeleted$.subscribe((e) => {
      if (this.character() && this.character()!.identifier === e.identifier) {
        this.panelService.close();
      }
    }, this.destroyRef);
    // A seat that may no longer rewrite the palette leaves an edit it had open, writing nothing.
    effect(() => {
      if (!this.mayEdit() && untracked(this.isEdit)) untracked(() => this.toggleEditMode());
    });
    this.destroyRef.onDestroy(() => {
      this.chatPaletteRegistry.unregister(this);
      this.secondClickWindow.cancel();
      if (this.isEdit() && !this.panelService.isWithdrawn) this.toggleEditMode();
      this.editor.destroy();
    });
    effect(() => this.editor.fetchWhileEditing());
    effect(() => this.editor.follow());
    let refreshedText: string | null = null;
    effect(() => {
      if (!this.editsInEditor()) {
        refreshedText = null;
        return;
      }
      const text = this.editPalette();
      if (text.length <= CHAT_HIGHLIGHT_LIMIT) this.paletteLint.annotations();
      this.objectChange.fileVersion();
      untracked(() => {
        if (text === refreshedText) this.editor.field?.refreshSoon();
        else this.editor.field?.refresh(true);
      });
      refreshedText = text;
    });
    effect(() => {
      this.language.currentLang();
      untracked(() => this.editor.field?.reconfigure());
    });
    afterEveryRender(() => this.editor.field?.followRoot());
  }

  /**
   * Sets the panel title to name the selected character, or to the plain palette title when none is
   * selected.
   */
  updatePanelTitle() {
    this.panelService.title = this.character()
      ? this.t('feature.chat.palette.panelTitleWith', { name: this.names.shown(this.character()!) })
      : this.t('feature.chat.palette.panelTitle');
  }

  /**
   * Switches the palette to the character with this identifier.
   *
   * An open edit is saved first, and the character's dice bot is taken up when it has one. An
   * identifier that is not a character leaves the selection as it was but still refreshes the
   * title. A character whose contents this seat may not view, or that the room does not let it speak
   * as, is not switched to, as its palette may not be opened from its piece either.
   */
  onSelectedCharacter(identifier: string) {
    const object = this.objectStore.get(identifier);
    if (object instanceof GameCharacter && !this.disclosure.canView(object)) return;
    if (!this.speakers.maySpeakAs(identifier)) return;
    if (this.isEdit()) this.toggleEditMode();
    if (object instanceof GameCharacter) {
      this.character.set(object);
      this.panelService.about.set(object);
      const char = this.character()!;
      const gameType = char.chatPalette ? char.chatPalette.dicebot : '';
      if (0 < gameType.length) this.gameType = gameType;
    }
    this.updatePanelTitle();
  }

  /** On the panel rather than on the input, so it keeps working wherever focus sits inside it. */
  switchTabByKey(event: Event, direction: number): void {
    if (editsTextInPlace(event.target)) return;
    event.preventDefault();
    this.chatTabSwitchRelative(direction);
  }

  /**
   * Moves the target chat tab one step either way, wrapping round at the ends; Ctrl+Left and
   * Ctrl+Right call it.
   *
   * Does nothing when the current tab is no longer in the list.
   */
  chatTabSwitchRelative(direction: number) {
    const next = tabBeside(this.visibleChatTabs(), this.chatTabidentifier(), direction);
    if (next) this.pickTab(next.identifier);
  }

  /**
   * Moves the highlight in the autocomplete list up or down when the chat input asks with the arrow
   * keys.
   *
   * It stops at the last entry, and does nothing when it would move above the first or when no list
   * is showing.
   */
  autoCompleteSwitchRelative(direction: number) {
    const selectObj = this.completeSelectRef()?.nativeElement;
    if (!selectObj) {
      return;
    }

    const optionNum = selectObj.length;
    let newIndex = selectObj.selectedIndex;
    newIndex += direction;
    if (newIndex <= -1) {
      return;
    }
    if (newIndex >= optionNum) {
      newIndex = optionNum - 1;
    }
    selectObj.selectedIndex = newIndex;
  }

  /**
   * Takes the highlighted autocomplete entry into the input when the chat input asks for it,
   * provided the index it passes is still the highlighted one.
   */
  autoCompleteDoRelative(index: number) {
    const selectObj = this.completeSelectRef()?.nativeElement;
    if (!selectObj || index !== selectObj.selectedIndex) return;
    this.selectAutoComplete(this.text(), selectObj.value);
  }

  /**
   * Puts a palette line into the input, turning each written `\n` into a real line break, and
   * clears the autocomplete highlight.
   */
  selectPalette(line: string) {
    const multiLine = line.replace(/\\n/g, '\n');
    this.text.set(multiLine);
    const selectObj = this.completeSelectRef()?.nativeElement;
    if (selectObj) {
      selectObj.selectedIndex = -1;
    }
  }

  /**
   * Takes an autocomplete entry into the input and scrolls the palette to the line it matched; does
   * nothing when no list is open.
   */
  selectAutoComplete(text: string, selectText: string) {
    const selectObj = this.completeSelectRef()?.nativeElement;
    if (!selectObj || !this.palette) return;
    const lineNo = this.palette.paletteMatchLine(text, selectObj.selectedIndex);
    this.japmIndex(lineNo);
    this.selectPalette(selectText);
  }

  /**
   * The index highlighted in the autocomplete list, or -1 when nothing is highlighted or the list
   * is closed.
   */
  completeIndex(): number {
    const selectObj = this.completeSelectRef()?.nativeElement;
    return selectObj ? selectObj.selectedIndex : -1;
  }

  /**
   * Puts a clicked palette line into the input, and sends it when the same line is clicked again
   * within 400 ms.
   */
  clickPalette(line: string) {
    const multiLine = line.replace(/\\n/g, '\n');
    if (this.secondClickWindow.pending() && this.text() === multiLine) {
      this.secondClickWindow.cancel();
      this.chatInputComponent().sendChat(null);
    } else {
      this.text.set(multiLine);
      this.secondClickWindow();
    }
  }

  /**
   * Sends what the chat input submitted, as the selected character and through that character's
   * macros.
   *
   * Does nothing without a chat tab, a character or a palette. A line sent with the ticker switch
   * on is shown on the ticker as well. A stamp with nothing said goes as a line of its own, past the
   * macros, with nothing read out of the words standing in for it; a stamp with words goes under
   * them, through the macros as any line does.
   */
  sendChat(value: ChatOutgoing) {
    const character = this.character();
    if (!this.chatTab || !character || !this.palette) return;
    if (this.chatMessageService.sendLoneStamp(this.chatTab, value)) return;

    const sent = this.characterMacro.send(character, value.text, {
      tab: this.chatTab,
      gameSystem: value.gameSystem,
      sendFrom: value.sendFrom,
      sendTo: value.sendTo,
      portraitIndex: value.portraitIndex,
      color: value.messColor,
      replyTo: value.replyTo,
      quoteOf: value.quoteOf,
      bubbles: { light: value.messBubbleLight ?? '', dark: value.messBubbleDark ?? '' },
      stamp: value.stamp,
      targetNumber: value.targetNumber,
    });
    // The palette carries the same input as the chat window, ticker switch and all, so a line
    // sent from it goes to the ticker on the same terms.
    if (sent && value.toTicker) this.chatTickerSelection.showMessage(sent.identifier);
  }

  /**
   * Highlights the command row the user clicked and puts its line into the input, sending it on a
   * second click.
   */
  onClickPaletteRow(row: PaletteRow): void {
    this.selectedLine.set(row.lineIndex);
    this.clickPalette(row.text);
  }

  /**
   * Puts a search result into the input and picks out its line in the palette, sending it on a
   * second click, as a palette row does.
   */
  pickSearchResult(result: PaletteSearchResult): void {
    this.onClickPaletteRow(result.row);
    this.japmIndex(result.row.lineIndex);
  }

  /**
   * The keys of the search box: the arrows move through the results, Enter takes the one picked out
   * into the input without sending it and moves on to the input, and Escape clears the search.
   * Nothing is done while an IME is composing.
   */
  onSearchKeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    const results = this.searchResults();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (results.length === 0) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = clamp(this.activeSearchResult() + step, 0, results.length - 1);
      this.activeSearchResult.set(next);
      this.searchResultsRef()
        ?.nativeElement.querySelectorAll<HTMLElement>('[data-result-line]')
        [next]?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      const result = results[this.activeSearchResult()];
      if (!result) return;
      event.preventDefault();
      this.selectPalette(result.row.text);
      this.japmIndex(result.row.lineIndex);
      this.chatInputComponent().focusInput();
    } else if (event.key === 'Escape') {
      if (this.searchQuery() === '') return;
      event.preventDefault();
      event.stopPropagation();
      this.clearSearch();
    }
  }

  /** Empties the search box, which takes the results away. */
  clearSearch(): void {
    this.searchQuery.set('');
  }

  /**
   * A line worth pressing twice belongs on the bar, where it can be reached without this panel.
   *
   * Only a line that is actually said: a heading names a group and a variable line sets a
   * number, and putting either on the bar would send the palette's own syntax to the room.
   * The browser's own menu is left alone where nothing of ours is offered in its place.
   */
  onPaletteRowMenu(row: PaletteRow, event: MouseEvent): void {
    if (row.kind !== 'command') return;
    if (!this.rolePermission.canEditTabletop()) return;
    event.preventDefault();
    event.stopPropagation();

    const character = this.character();
    this.contextMenuService.open(
      { x: event.clientX, y: event.clientY },
      [
        {
          name: this.t('feature.hotbar.menu.fillFromHere'),
          action: () => {
            const draft = emptyHotbarSlotDraft('chat');
            draft.value = row.text.trim();
            draft.characterIdentifier = character?.identifier ?? '';
            draft.characterName = character?.name ?? '';
            this.hotbarFill.fill(draft);
          },
        },
      ],
      row.text.trim()
    );
  }

  /** Clears the highlight from the palette list. */
  resetPaletteSelect() {
    this.selectedLine.set(-1);
  }

  /**
   * Switches between the palette list and a read-only view of the character's details, saving any
   * open edit first.
   */
  toggleCharacterDataView() {
    if (this.isEdit()) this.toggleEditMode();
    this.viewMode.update((m) => (m === 'palette' ? 'character' : 'palette'));
  }

  readonly characterDetailChildren = computed<DataElement[]>(() => {
    const char = this.character();
    if (!char?.detailDataElement) return [];
    this.objectChange.versionOf(char.detailDataElement.identifier)();
    return [...char.detailDataElement.children];
  });

  /**
   * Opens the palette text for editing, or writes the edited text back to the palette when editing
   * ends.
   *
   * On opening, the edit area is scrolled to about where the list was: the text area once it is
   * drawn, and the editor once it is put in, which may come later. It also runs when the panel
   * closes mid-edit, so an edit is never lost by closing. A seat that may not rewrite the palette
   * opens nothing, and writes nothing back.
   */
  toggleEditMode() {
    if (!this.isEdit() && !this.paletteWrite.mayWrite(this.palette)) return;
    this.isEdit.update((v) => !v);
    if (!this.palette) return;
    if (this.isEdit()) {
      const listEl = this.paletteListRef()?.nativeElement;
      this.editPalette.set(this.palette.value + '');
      this.editor.opened((listEl?.scrollTop ?? 0) / Math.max(1, listEl?.scrollHeight ?? 1));
      afterNextRender(() => this.editor.scrollToList(), { injector: this.injector });
    } else {
      this.editor.closed();
      this.paletteWrite.writeLines(this.palette, this.editPalette());
    }
  }

  /**
   * Highlights a palette line and scrolls it into view; a heading picked from the headings menu or
   * list lands here, and so does a search result, which may stand in a tab other than the one open:
   * that tab is opened first, and the line scrolled to once it is drawn. A heading or sub-heading
   * folded over the line is opened.
   */
  japmIndex(lineNo: number) {
    this.selectedLine.set(lineNo);
    for (const over of headingsOverLine(this.paletteRows(), lineNo)) {
      if (this.isFolded(over)) this.toggleFold(over);
    }
    const tab = this.paletteTabs().findIndex((candidate) => candidate.rows.some((row) => row.lineIndex === lineNo));
    if (tab >= 0 && tab !== this.activeTab()) {
      this.chooseTab(tab);
      afterNextRender(() => this.scrollToLine(lineNo), { injector: this.injector });
      return;
    }
    this.scrollToLine(lineNo);
  }

  private scrollToLine(lineNo: number): void {
    const el = this.paletteListRef()?.nativeElement;
    if (!el) return;
    const row = el.querySelector<HTMLElement>(`[data-line="${lineNo}"]`);
    row?.scrollIntoView({ block: 'nearest' });
  }

  /** Takes the entry the user clicked or moved to in the autocomplete dropdown into the input. */
  onSelectAutoComplete(text: string, event: Event): void {
    this.selectAutoComplete(text, (event.target as HTMLInputElement).value);
  }

  /** Jumps to the heading picked from the list, and takes the list back to its own label. */
  onSelectHeading(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const picked = select.value;
    select.selectedIndex = 0;
    if (picked === '') return;
    this.japmIndex(Number(picked));
  }

  /**
   * Opens the headings menu at the palette's top-left corner, where picking a heading jumps the
   * list to it.
   *
   * Does nothing without a palette.
   */
  indexBtn() {
    if (!this.palette) return;
    const panel: HTMLElement = this.rootElementRef().nativeElement;
    const panelBox = panel.getBoundingClientRect();

    const position = this.pointerDeviceService.pointers[0];
    position.x = panelBox.left - 8;
    position.y = panelBox.top - 8;

    const bullet = this.t('feature.chat.palette.subheadingBullet');
    const index: ContextMenuAction[] = this.paletteHeadings().map((row) => ({
      name: this.headingIndexName(row, bullet),
      line: row.lineIndex,
      action: () => {
        if (!this.destroyRef.destroyed) this.japmIndex(row.lineIndex);
      },
    }));

    this.contextMenuService.open(position, index, this.t('feature.chat.palette.indexTitle'));
  }
}
