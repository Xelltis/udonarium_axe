import { NgTemplateOutlet } from '@angular/common';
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
  signal,
  TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChatGameTypeService } from '@axe/application/chat/chat-game-type.service';
import { ChatLintService } from '@axe/application/chat/chat-lint.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ChatPaletteWriteService } from '@axe/application/chat/chat-palette-write.service';
import { PaletteLookService } from '@axe/application/chat/palette-look.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { clamp } from '@axe/core/util/clamp';
import { splitSearchTerms } from '@axe/core/util/text-search';
import { GameCharacter } from '@axe/domain/character/game-character';
import type { ChatPalette } from '@axe/domain/chat/chat-palette';
import type { PaletteCrowd } from '@axe/domain/chat/palette-crowd';
import { paletteTabAtLine, withPaletteLine } from '@axe/domain/chat/palette-edit';
import { PaletteRow, type PaletteTab, withTabRow } from '@axe/domain/chat/palette-rows';
import { DataElement } from '@axe/domain/data/data-element';
import { PLAIN_GAME_TYPE } from '@axe/domain/dice/room-game-type';
import { CHAT_HIGHLIGHT_LIMIT } from '@axe/features/chat/chat-editor/chat-editor-loader';
import { ChatSyntaxSourceService } from '@axe/features/chat/chat-input/chat-syntax-source.service';
import {
  ChatPaletteListComponent,
  type PaletteLinePress,
} from '@axe/features/chat/chat-palette/chat-palette-list.component';
import {
  highlightSearchTerms,
  PaletteSearchResult,
  searchPaletteRows,
} from '@axe/features/chat/chat-palette/chat-palette-search';
import { ChatPaletteTabService } from '@axe/features/chat/chat-palette/chat-palette-tab.service';
import { ChatPaletteTabsComponent } from '@axe/features/chat/chat-palette/chat-palette-tabs.component';
import {
  PaletteDraft,
  type PaletteEditScope,
  type PaletteRewritten,
} from '@axe/features/chat/chat-palette/palette-draft';
import { PaletteEditorMount } from '@axe/features/chat/chat-palette/palette-editor-mount';
import { PALETTE_FLOW_CLASS, scrollAcrossByWheel } from '@axe/features/chat/chat-palette/palette-flow';
import { PaletteLineCarryDirective } from '@axe/features/chat/chat-palette/palette-line-carry.directive';
import { paletteLineClasses } from '@axe/features/chat/chat-palette/palette-line-look';
import { PaletteLineMenuService } from '@axe/features/chat/chat-palette/palette-line-menu.service';
import { PaletteListView } from '@axe/features/chat/chat-palette/palette-list-view';
import { PaletteLookPanelComponent } from '@axe/features/chat/chat-palette/palette-look-panel.component';
import type { PaletteMenuEntry } from '@axe/features/chat/chat-palette/palette-menu-entry';
import { paletteTabWidthClass } from '@axe/features/chat/chat-palette/palette-tab-width';
import { PaletteTextFind } from '@axe/features/chat/chat-palette/palette-text-find';
import { PaletteWordsDirective } from '@axe/features/chat/chat-palette/palette-words.directive';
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

/**
 * The chat palette of one piece, or of a crowd played from the same one, with what finds a line in it -
 * its headings and a search - and what shows the piece's data and rewrites the palette in the same place.
 *
 * It says nothing by itself: a line pressed is told through {@link picked}, for whoever it stands
 * beside to put in a chat box. It stands for one palette as long as it stands, so that an edit left
 * open is written to that palette as it goes; whoever shows another makes another.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-palette-column',
  templateUrl: './chat-palette-column.component.html',
  host: { class: 'flex min-h-0 min-w-0 flex-col', '(keydown)': 'findByKey($event)' },
  imports: [
    ComposingMarkDirective,
    PaletteLineCarryDirective,
    PaletteLookPanelComponent,
    PaletteWordsDirective,
    TextTooltipDirective,
    FormsModule,
    ChatPaletteListComponent,
    ChatPaletteTabsComponent,
    GameDataElementComponent,
    NgTemplateOutlet,
    UiEmptyStateComponent,
    TranslocoModule,
  ],
})
export class ChatPaletteColumnComponent {
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly lineMenu = inject(PaletteLineMenuService);
  private readonly paletteWrite = inject(ChatPaletteWriteService);
  private readonly panelService = inject(PanelService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly language = inject(LanguageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly chatMessageService = inject(ChatMessageService);
  private readonly gameTypes = inject(ChatGameTypeService);
  private readonly syntaxSource = inject(ChatSyntaxSourceService);
  private readonly tabMemory = inject(ChatPaletteTabService);
  private readonly concealment = inject(ConcealmentService);
  private readonly t = inject(TRANSLATE_FN);
  protected readonly look = inject(PaletteLookService);

  /** The piece whose palette this is. */
  readonly piece = input.required<GameCharacter>();

  /** The chat tab lines from the palette are said in, whose rolls fill in a `{目標値}` being written. */
  readonly tabIdentifier = input('');

  /** The crowd the piece is one of, whose palette is this one for all of them; null for a piece alone. */
  readonly crowd = input<PaletteCrowd<GameCharacter> | null>(null);

  /**
   * Whether the lines run on in columns, as in a strip wider than it is high, whose own row has the head
   * of this palette in it (see {@link head}).
   */
  readonly flows = input(false);

  /**
   * What the menu at the end of the head offers besides how the palette looks, in a window of palettes alone;
   * null for a palette beside or over other things, whose look has a button of its own.
   */
  readonly menu = input<readonly PaletteMenuEntry[] | null>(null);

  /** What whoever shows the palette has stand among the tools of its head. */
  readonly tail = input<TemplateRef<unknown> | null>(null);

  /** The line picked out in the list, or -1 for none. */
  readonly selectedLine = input(-1);

  /** A line to say, pressed in the list or among what a search found. */
  readonly picked = output<PaletteLinePress>();

  /** A line to say at one press, from the mark at its end. */
  readonly said = output<PaletteLinePress>();

  private readonly headTemplate = viewChild.required<TemplateRef<unknown>>('head');
  private readonly headDrawn = signal(false);
  /**
   * What finds a line and rewrites the palette, for whoever draws it in a row of its own rather than over
   * the list; null until the column has been drawn, as it reads the piece it is given by then.
   */
  readonly head = computed(() => (this.headDrawn() ? this.headTemplate() : null));

  private readonly lookPanel = viewChild.required(PaletteLookPanelComponent);
  private readonly paletteList = viewChild(ChatPaletteListComponent);
  private readonly editTextRef = viewChild<ElementRef<HTMLTextAreaElement>>('editText');
  private readonly paletteEditorHost = viewChild<ElementRef<HTMLElement>>('paletteEditorHost');
  private readonly searchBox = viewChild<ElementRef<HTMLInputElement>>('searchBox');
  private readonly searchResultsRef = viewChild<ElementRef<HTMLElement>>('searchResultsList');

  /** Whether the palette stands in a window of its own. */
  protected readonly windowed = this.panelService.windowed;

  /** The palette as its list shows it: its lines, the tab open and the headings folded shut. */
  protected readonly listView = new PaletteListView(
    () => this.piece(),
    () => this.keeper()
  );

  /** The piece what the reader did to the list is kept for: the first of a crowd, whichever of it says the lines. */
  private readonly keeper = computed(() => this.crowd()?.members[0]?.piece ?? this.piece());

  readonly isEdit = signal(false);
  /** What is being written of the palette: the tab open, or all of it. */
  protected readonly draft = new PaletteDraft();
  /** What the edit area holds. */
  readonly editPalette = this.draft.text;
  protected readonly scopes: readonly PaletteEditScope[] = ['tab', 'all'];
  /** What is looked for in what is being written. */
  protected readonly find = new PaletteTextFind(() => this.editPalette());
  private readonly findBox = viewChild<ElementRef<HTMLInputElement>>('findBox');
  readonly viewMode = signal<'palette' | 'character'>('palette');

  /** Whether this seat may rewrite the palette, as {@link ChatPaletteWriteService.mayWrite} says. */
  readonly mayEdit = computed(() => this.paletteWrite.mayWrite(this.piece().chatPalette));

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
      completionWords: () => this.syntaxSource.completionWordsFor(this.piece().identifier),
      language: () => this.syntaxSource.tagLanguage(),
      cutInNames: () => this.syntaxSource.chatCutInNames(),
      portraitImage: (raw) => this.syntaxSource.portraitImage(this.piece().identifier, raw),
      translate: (key, params) => this.t(key, params),
      stampHtml: (stampId, key) => this.syntaxSource.stampHtml(stampId, key),
    },
  });

  /** Whether the palette is written in the editor; see {@link PaletteEditorMount.active}. */
  protected readonly editsInEditor = this.editor.active;

  /** What is written in the palette, checked line by line as it will be sent from it. */
  private readonly paletteLint = inject(ChatLintService).watch({
    text: computed(() => this.editPalette()),
    sendFrom: computed(() => this.piece().identifier),
    gameType: computed(() =>
      this.gameTypes.of(this.piece().identifier, this.chatMessageService.gameType || PLAIN_GAME_TYPE)
    ),
    mode: 'palette',
    tabIdentifier: computed(() => this.tabIdentifier()),
  });

  /** The headings of the tab open, sub-headings among them. */
  readonly paletteHeadings = this.listView.headings;

  /**
   * The headings there are to jump to: none while the whole of the list is in sight, where a jump would lead nowhere.
   */
  private readonly headingsToReach = computed(() => (this.paletteList()?.runsOn() ? this.paletteHeadings() : []));

  /** Those drawn in a row beside or over the list, less those that stand under another where a menu has them. */
  protected readonly headingChips = computed(() =>
    this.headingsToReach().filter((row) => !row.parent || this.windowed())
  );

  /**
   * Whether the headings open from a button: for the sub-headings the row leaves out, and in a strip, whose
   * row shows only as many as the pieces before it leave room for. The menu behind it is drawn in the window the app
   * started in, so a palette in a window of its own has none.
   */
  protected readonly headingsOpen = computed(
    () => !this.windowed() && this.headingsToReach().length > (this.flows() ? 0 : this.headingChips().length)
  );

  /** What is typed into the search box. */
  readonly searchQuery = signal('');

  /** Whether the search box was opened in place of the headings. */
  protected readonly searchOpened = signal(false);

  /** Whether the search box is drawn: opened, or in a head with no headings to leave room for. */
  protected readonly searchDrawn = computed(
    () => this.searchOpened() || (!this.flows() && this.headingChips().length === 0)
  );

  /** Whether any word is searched for, so the results are shown in place of the palette. */
  readonly isSearching = computed(() => splitSearchTerms(this.searchQuery()).length > 0);

  /** The lines holding what is searched for, in the order they are listed. */
  readonly searchResults = computed(() => searchPaletteRows(this.listView.rows(), this.searchQuery()));

  /** Those lines as the list shows them, the name before the command, marked where the words stand in either. */
  protected readonly foundLines = computed(() => {
    const terms = splitSearchTerms(this.searchQuery());
    return this.searchResults().map((result) => {
      const { name, formula } = this.listView.faceOf(result.row);
      return { result, name: highlightSearchTerms(name, terms), formula: highlightSearchTerms(formula, terms) };
    });
  });

  /**
   * The result Enter tells of, moved with the arrow keys; back on the first whenever the results
   * change.
   */
  readonly activeSearchResult = linkedSignal({ source: this.searchResults, computation: () => 0 });

  readonly characterDetailChildren = computed<DataElement[]>(() => {
    const details = this.piece().detailDataElement;
    if (!details) return [];
    this.objectChange.versionOf(details.identifier)();
    return [...details.children];
  });

  constructor() {
    // A seat that may no longer rewrite the palette leaves an edit it had open, writing nothing.
    effect(() => {
      if (!this.mayEdit() && untracked(this.isEdit)) untracked(() => this.toggleEditMode());
    });
    afterNextRender(() => {
      this.headDrawn.set(true);
      this.paletteList()?.scrollBackTo(this.tabMemory.scrollOf(this.keeper().identifier));
    });
    this.destroyRef.onDestroy(() => {
      if (this.isEdit() && !this.panelService.isWithdrawn && this.concealment.isKnownHere(this.piece())) {
        this.toggleEditMode();
      }
      this.editor.destroy();
    });
    effect(() => {
      const [found, current] = this.isEdit() ? [this.find.found(), this.find.current()] : [[], null];
      this.editsInEditor();
      untracked(() => this.editor.mark(found, current));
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

  /** How wide each heading of the row over the list is drawn, as the tabs are. */
  protected readonly headingWidth = computed(() => paletteTabWidthClass(this.look.tabWidth()));

  /** The class of the tools in the head. */
  protected readonly toolClass =
    'text-ui-muted hover:bg-ui-hover hover:text-ui-text aria-pressed:bg-ui-accent-bg aria-pressed:text-ui-accent rounded-ui-sm touch-target relative m-0 flex size-6.5 shrink-0 cursor-pointer items-center justify-center border-none bg-transparent p-0 hover:shadow-none pointer-coarse:h-9 pointer-coarse:w-11 [&_.material-icons]:text-[17px]!';

  /**
   * A heading's name in the headings menu: a sub-heading's set in under the heading it
   * stands under, after the mark it is drawn with in the palette.
   */
  headingIndexName(row: PaletteRow, subheadingBullet: string): string {
    const name = row.headingName ?? '';
    return row.parent ? `\u3000${subheadingBullet}${name}` : name;
  }

  /** Keeps where the list is scrolled to, for the palette to come back there as another piece's gives way to it. */
  protected keepScroll(share: number): void {
    this.tabMemory.noteScroll(this.keeper().identifier, share);
  }

  /** Tells of a search result pressed, and picks out its line in the palette. */
  pickSearchResult(result: PaletteSearchResult, event: MouseEvent): void {
    this.picked.emit({ row: result.row, byTouch: this.byFinger(event) });
    this.goToLine(result.row.lineIndex);
  }

  /** Whether the pointer last put down on a search result was a finger. */
  private finger = false;

  protected notePointer(event: PointerEvent): void {
    this.finger = event.pointerType === 'touch';
  }

  /** Whether a press was a finger's; one made by key is of no presses. */
  protected byFinger(event: MouseEvent): boolean {
    return this.finger && event.detail > 0;
  }

  /** Turned up or down over what a strip shows, the wheel goes across it. */
  protected turnWheel(event: WheelEvent): void {
    if (this.flows()) scrollAcrossByWheel(event.currentTarget as HTMLElement, event);
  }

  protected readonly flowClass = PALETTE_FLOW_CLASS;

  /** The classes the lines found are drawn with, as those of the list are. */
  protected readonly classes = computed(() =>
    paletteLineClasses({ dense: this.look.dense(), wraps: this.look.wraps() }, this.flows())
  );

  /**
   * The keys of the search box: the arrows move through the results, Enter tells of the one picked out
   * and Escape clears the search. Nothing is done while an IME is composing.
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
      this.pickedByKey.emit(result.row);
      this.goToLine(result.row.lineIndex);
    } else if (event.key === 'Escape') {
      if (this.searchQuery() === '' && !this.searchOpened()) return;
      event.preventDefault();
      event.stopPropagation();
      this.clearSearch();
    }
  }

  /** A line taken from the search with Enter, to be put in the chat box with the caret after it and not sent. */
  readonly pickedByKey = output<PaletteRow>();

  /** Empties the search box, which brings the palette back, at the line last picked out, and the headings with it. */
  clearSearch(): void {
    const wasSearching = this.isSearching();
    this.searchQuery.set('');
    this.searchOpened.set(false);
    const line = this.markedLine();
    if (!wasSearching || line < 0) return;
    afterNextRender(() => this.paletteList()?.scrollToLine(line), { injector: this.injector });
  }

  /** Leaves a search for the tab pressed over what it found, which shows from where it was last read. */
  protected leaveSearch(): void {
    this.searchQuery.set('');
    this.searchOpened.set(false);
  }

  /** Opens the search box in place of the headings, or puts it away. */
  protected toggleSearch(): void {
    if (this.searchOpened()) {
      this.clearSearch();
      return;
    }
    this.searchOpened.set(true);
    afterNextRender(() => this.searchBox()?.nativeElement.focus(), { injector: this.injector });
  }

  /**
   * A line worth pressing twice belongs on the bar, where it can be reached without this palette; see
   * {@link PaletteLineMenuService.open}.
   */
  onPaletteRowMenu(row: PaletteRow, event: MouseEvent): void {
    this.lineMenu.open(row, this.piece(), event, this.mayEdit() ? () => this.mendFound(row) : undefined);
  }

  /** Goes from what a search found to the line in its tab, to be mended there. */
  private mendFound(row: PaletteRow): void {
    this.leaveSearch();
    this.goToLine(row.lineIndex);
    afterNextRender(() => this.paletteList()?.mend(row.lineIndex), { injector: this.injector });
  }

  /**
   * Switches between the palette list and a read-only view of the piece's details, saving any open edit
   * first.
   */
  toggleCharacterDataView(): void {
    if (this.isEdit()) this.toggleEditMode();
    this.viewMode.update((mode) => (mode === 'palette' ? 'character' : 'palette'));
  }

  /**
   * Opens the palette to be written, the tab open alone where it has tabs, at the line that was in sight; or writes
   * what was written back, to the palette and to those of its crowd that read as it does, and comes back to the line
   * the reader left off at.
   *
   * It also runs when the column goes mid-edit, so an edit is never lost by closing. A seat that may not rewrite the
   * palette opens nothing, and writes nothing back. Opened with `keys`, it has them at once; see {@link startWriting}.
   */
  toggleEditMode({ keys = false } = {}): void {
    const palette = this.piece().chatPalette;
    if (!this.isEdit() && !this.paletteWrite.mayWrite(palette)) return;
    const line = this.isEdit() ? this.editor.lineAtCaret() : (this.paletteList()?.lineInView(this.markedLine()) ?? 0);
    this.isEdit.update((v) => !v);
    if (!palette) return;
    const now = `${palette.value}`;
    if (this.isEdit()) {
      this.find.query.set('');
      this.editor.startAt(this.draft.open(now, this.listView.activeTab(), line));
      this.startWriting(keys);
      return;
    }
    const written = this.draft.rewritten(now, line);
    this.editor.closed();
    this.rewrite(
      palette,
      (text) => this.draft.rewritten(text, line).text,
      (text) => this.draft.isOf(text)
    );
    this.comeBackTo(written, written.text !== now);
  }

  /** Goes on writing the tab the caret is in alone, or the whole of the palette, at the same line. */
  protected turnEditTo(scope: PaletteEditScope, keys: boolean): void {
    if (scope === this.draft.scope()) return;
    const line = this.draft.turnTo(scope, this.editor.lineAtCaret());
    this.editor.put(this.editPalette(), line);
    this.startWriting(keys);
  }

  /**
   * Shows the line writing starts at once the edit area holds the text, and gives the area the keys for a reader with a
   * keyboard of their own: on a phone one would come up over what they opened it to read.
   */
  private startWriting(keys: boolean): void {
    const start = () => {
      this.editor.showStart();
      if (keys) this.editor.focus();
    };
    afterNextRender(start, { injector: this.injector });
  }

  /** Shows the list at a line of what was written, in the tab it stands in, picked out where it was written anew. */
  private comeBackTo({ text, line }: PaletteRewritten, picksOut: boolean): void {
    if (this.destroyRef.destroyed) return;
    const tab = paletteTabAtLine(text.split('\n'), line);
    if (tab >= 0) this.listView.chooseTab(tab);
    afterNextRender(
      () => {
        if (picksOut) this.goToLine(line);
        else this.paletteList()?.scrollToLine(line);
      },
      { injector: this.injector }
    );
  }

  /** Looks for other words in what is being written, and shows the first of them. */
  protected lookFor(query: string): void {
    this.find.query.set(query);
    this.showFound();
  }

  /** The keys of the box to look for words in: Enter on to the next, with Shift back, and Escape back to writing. */
  protected onFindKeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      this.find.step(event.shiftKey ? -1 : 1);
      this.showFound();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.editor.focus();
    }
  }

  private showFound(): void {
    const current = this.find.current();
    if (current) this.editor.reveal(current);
  }

  /**
   * Ctrl+F looks for words in what is being written, and in a window of palettes alone for a line of the one it
   * shows. Beside a log, it is the log's while nothing is being written.
   */
  protected findByKey(event: KeyboardEvent): void {
    const isFind = event.key.toLowerCase() === 'f' && (event.ctrlKey || event.metaKey);
    if (!isFind || event.altKey || event.shiftKey || this.viewMode() !== 'palette') return;
    if (!this.isEdit() && !this.menu()) return;
    event.preventDefault();
    event.stopPropagation();
    if (!this.isEdit()) this.searchOpened.set(true);
    if (!this.takeKeysToFind()) afterNextRender(() => this.takeKeysToFind(), { injector: this.injector });
  }

  /** Puts the keys in the box that finds words, for what is typed next to go into it. Answers whether it is drawn. */
  private takeKeysToFind(): boolean {
    const box = (this.isEdit() ? this.findBox() : this.searchBox())?.nativeElement;
    box?.focus();
    box?.select();
    return !!box;
  }

  /** Writes a line mended in the list back to the palette, and to those of its crowd. */
  protected writeMended({ row, text }: { row: PaletteRow; text: string }): void {
    const palette = this.piece().chatPalette;
    if (!palette) return;
    const anew = (now: string) => withPaletteLine(now.split('\n'), row.lineIndex, row.text, text)?.join('\n') ?? now;
    this.rewrite(palette, anew);
    this.wentTo.set(row.lineIndex);
  }

  /**
   * Writes the palette anew, and those of its crowd that read as it does, or that are told to be of it all the same,
   * each from what it reads by now.
   */
  private rewrite(palette: ChatPalette, anew: (now: string) => string, isOfIt = (_text: string) => false): void {
    const textOf = (one: ChatPalette) => `${one.value}`;
    const before = textOf(palette);
    const shared = (this.crowd()?.members ?? []).flatMap(({ piece }) => piece.chatPalette ?? []);
    const same = shared.filter((one) => one !== palette && (textOf(one) === before || isOfIt(textOf(one))));
    for (const one of [palette, ...same]) {
      const text = anew(textOf(one));
      if (text !== textOf(one)) this.paletteWrite.writeLines(one, text);
    }
  }

  /**
   * The menu of a tab, which has it stand first in a row of its own or back in the row of the one before
   * it, for whoever may rewrite the palette. The first of them all stands first already.
   */
  protected openTabMenu(tab: PaletteTab, event: MouseEvent): void {
    const palette = this.piece().chatPalette;
    if (!palette || !this.mayEdit() || this.listView.tabs()[0]?.lineIndex === tab.lineIndex) return;
    event.preventDefault();
    event.stopPropagation();
    this.contextMenuService.open(
      { x: event.clientX, y: event.clientY },
      [
        {
          name: this.t(`feature.chat.palette.${tab.startsRow ? 'endTabRow' : 'startTabRow'}`),
          action: () => {
            // Read again, as the palette may have been rewritten with the menu open.
            const now = this.listView.tabs().find((one) => one.lineIndex === tab.lineIndex && one.name === tab.name);
            if (!now || this.destroyRef.destroyed) return;
            this.rewrite(palette, (text) => withTabRow(text.split('\n'), now, !tab.startsRow).join('\n'));
          },
        },
      ],
      tab.name
    );
  }

  /**
   * Scrolls a palette line into view; a heading picked from the row or the menu of them lands here, and
   * so does a search result, which may stand in a tab other than the one open: that tab is opened
   * first, and the line scrolled to once it is drawn. A heading or sub-heading folded over the line is
   * opened.
   */
  goToLine(lineNo: number, block?: 'start'): void {
    this.wentTo.set(lineNo);
    if (this.listView.openTo(lineNo)) {
      afterNextRender(() => this.paletteList()?.scrollToLine(lineNo, block), { injector: this.injector });
      return;
    }
    this.paletteList()?.scrollToLine(lineNo, block);
  }

  /** The line last gone to from the headings or the search, picked out in the list until another is pressed. */
  private readonly wentTo = linkedSignal({ source: this.selectedLine, computation: () => -1 });
  /** The line picked out in the list: the one last gone to, else the one last pressed. */
  readonly markedLine = computed(() => (this.wentTo() >= 0 ? this.wentTo() : this.selectedLine()));

  /** Tells of a line pressed in the list. */
  protected press(line: PaletteLinePress): void {
    this.wentTo.set(-1);
    this.picked.emit(line);
  }

  /** Lists what the window of the palette offers under its button, with how the palette looks at the end of it. */
  protected openMore(button: HTMLElement, entries: readonly PaletteMenuEntry[]): void {
    const look = () => this.lookPanel().toggle(button);
    if (this.windowed()) {
      look();
      return;
    }
    const box = button.getBoundingClientRect();
    this.contextMenuService.open({ x: box.left, y: box.bottom }, [
      ...entries.map(({ name, act }) => ({ name, action: act })),
      { name: this.t('feature.chat.palette.look.open'), action: look },
    ]);
  }

  /** Opens the headings menu from the foot of its button, where picking a heading jumps the list to it. */
  openHeadings(event: Event): void {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const bullet = this.t('feature.chat.palette.subheadingBullet');
    this.contextMenuService.open(
      { x: box.left, y: box.bottom },
      this.paletteHeadings().map((row) => ({
        name: this.headingIndexName(row, bullet),
        line: row.lineIndex,
        action: () => {
          if (!this.destroyRef.destroyed) this.goToLine(row.lineIndex, 'start');
        },
      })),
      this.t('feature.chat.palette.indexTitle')
    );
  }
}
