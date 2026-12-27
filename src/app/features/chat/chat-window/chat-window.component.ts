import { NgClass, NgTemplateOutlet } from '@angular/common';
import {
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
  type TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AlarmService } from '@axe/application/alarm/alarm.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { ActiveChatTabService } from '@axe/application/chat/active-chat-tab.service';
import { ChatDraftService } from '@axe/application/chat/chat-draft.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { ChatTabNameService } from '@axe/application/chat/chat-tab-name.service';
import { ScenarioTextService } from '@axe/application/chat/scenario-text.service';
import { VisibleChatTabsService } from '@axe/application/chat/visible-chat-tabs.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { type PanelHeaderControl, PanelOption, PanelService } from '@axe/application/ui/panel.service';
import { sheetPanelBox } from '@axe/application/ui/sheet-panel';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { VoteService } from '@axe/application/vote/vote.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { coalesce } from '@axe/core/util/debounce';
import { delay } from '@axe/core/util/delay';
import { observeSize } from '@axe/core/util/observe-size';
import { withoutChatDecoration } from '@axe/domain/chat/chat-decoration';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatOutgoing } from '@axe/domain/chat/chat-outgoing';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { type HeldTab, keptTabOf, NOTHING_HELD, tabBeside } from '@axe/domain/chat/chat-tab-cycle';
import { canSpeakInTab } from '@axe/domain/chat/chat-tab-permission';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ScenarioText, scenarioTextsMatching } from '@axe/domain/scenario-text/scenario-text';
import { isDockBand } from '@axe/domain/ui/panel-dock';
import { ChatBookmarkService } from '@axe/features/chat/chat-bookmark.service';
import { ChatBookmarkListComponent } from '@axe/features/chat/chat-bookmark/chat-bookmark-list.component';
import { ChatComposeService } from '@axe/features/chat/chat-compose.service';
import { ChatInputComponent } from '@axe/features/chat/chat-input/chat-input.component';
import { editsTextInPlace } from '@axe/features/chat/chat-input/chat-input-helpers';
import { CHAT_INPUT_ATTR } from '@axe/features/chat/chat-input/chat-text-field';
import { isChatTextHidden, readableChatText } from '@axe/features/chat/chat-message/chat-readable-text';
import { ChatMessageSettingComponent } from '@axe/features/chat/chat-message-setting/chat-message-setting.component';
import { ChatPalettePaneComponent } from '@axe/features/chat/chat-palette/chat-palette-pane.component';
import { ChatPortraitComponent } from '@axe/features/chat/chat-portrait/chat-portrait.component';
import { ChatSearchBarComponent } from '@axe/features/chat/chat-search/chat-search-bar.component';
import { ChatSendService } from '@axe/features/chat/chat-send.service';
import { ChatStreamPanelService } from '@axe/features/chat/chat-stream/chat-stream-panel.service';
import { ChatTabComponent } from '@axe/features/chat/chat-tab/chat-tab.component';
import { ChatTabReadersBandComponent } from '@axe/features/chat/chat-tab-readers-band/chat-tab-readers-band.component';
import { ChatTabSettingComponent } from '@axe/features/chat/chat-tab-setting/chat-tab-setting.component';
import { ChatTabStripComponent } from '@axe/features/chat/chat-tab-strip/chat-tab-strip.component';
import { buildChatSettingsMenu } from '@axe/features/chat/chat-window/chat-settings-menu';
import { ChatWindowPalettes } from '@axe/features/chat/chat-window/chat-window-palettes';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { injectPanelBodyFit } from '@axe/ui/components/ui-panel/panel-body';
import { FindKeysDirective } from '@axe/ui/directives/find-keys.directive';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The strip at the foot of the log that who-is-typing hangs over.
 *
 * It is held open whether or not anybody is typing, since the whole point is that the log
 * does not move when somebody starts.
 */
const WRITING_STRIP_PX = 32;

const NEAR_BOTTOM_THRESHOLD_PX = 350;
const AT_BOTTOM_THRESHOLD_PX = 8;
/** The icon of the title bar's button that opens the stream chat widget, as novel mode's does. */
const STREAM_CONTROL_ICON = 'forum';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-window',
  templateUrl: './chat-window.component.html',
  imports: [
    NgClass,
    TextTooltipDirective,
    ChatTabComponent,
    FormsModule,
    NgTemplateOutlet,
    ChatPortraitComponent,
    ChatInputComponent,
    SafePipe,
    TranslocoModule,
    ChatTabStripComponent,
    ChatTabReadersBandComponent,
    ChatSearchBarComponent,
    ChatBookmarkListComponent,
    ChatPalettePaneComponent,
  ],
  host: {
    class: 'block h-full min-h-0 min-w-0 @container/chat',
    tabindex: '-1',
    '(keydown.control.arrowleft)': 'switchTabByKey($event, -1)',
    '(keydown.control.arrowright)': 'switchTabByKey($event, 1)',
    '(keydown.escape)': 'putLineAwayByKey($event)',
    '(pointerdown)': 'palettes.use()',
    '(focusin)': 'palettes.use()',
  },
  // Ctrl+F opens the window's search in place of the browser's find, which cannot see the lines of
  // a long log that are not drawn.
  hostDirectives: [FindKeysDirective],
  // One of these to a window, so answering a line in this one puts the caret in this one.
  providers: [ChatComposeService],
})
export class ChatWindowComponent {
  chatMessageService = inject(ChatMessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly drafts = inject(ChatDraftService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly panelService = inject(PanelService);
  private readonly roomPanels = inject(RoomPanelService);
  private readonly uiSignal = inject(UiSignalService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly chatStreamPanel = inject(ChatStreamPanelService);
  private readonly objectStore = inject(ObjectStore);
  private readonly chatPrefs = inject(ChatPreferencesService);
  private readonly activeChatTab = inject(ActiveChatTabService);
  private readonly tabletopService = inject(TabletopService);
  private readonly chatSend = inject(ChatSendService);
  private readonly chatSpeaker = inject(ChatSpeakerService);
  private readonly chatBookmarks = inject(ChatBookmarkService);
  private readonly votes = inject(VoteService);
  private readonly alarms = inject(AlarmService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly language = inject(LanguageService);
  private readonly tabNames = inject(ChatTabNameService);
  private readonly hostElement = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  /** How the panel the chat is drawn in is laid out: narrow, it writes in the box laid out for a slim window. */
  protected readonly bodyFit = injectPanelBodyFit();

  /**
   * The kind of edge the window is docked at, which it is laid out for as no floating window is: a
   * column at a side, its tabs in a row of their own under the head, or a band at the top or the
   * foot, its tabs in the head and the writing beside the log where the band is wide enough. Null
   * while it floats, or fills a small screen.
   */
  protected readonly docked = computed<'column' | 'band' | null>(() => {
    const side = this.panelService.dockedAt();
    if (!side || this.isCompact()) return null;
    return isDockBand(side) ? 'band' : 'column';
  });

  /**
   * Whether the window is laid out as a floating window made low is: the writing beside the log, the
   * tabs and the buttons in a column of their own before it. Never while it is docked.
   */
  protected readonly floatsLow = computed(() => this.bodyFit().low && !this.docked());

  /** The tabs as the head of a chat docked in a band draws them (see `PanelService.headContent`). */
  private readonly headTabs = viewChild<TemplateRef<unknown>>('headTabs');

  /** Bumped as a line comes into any tab, so that the count of lines not seen yet is counted again. */
  private readonly linesArrived = signal(0);

  /**
   * How many lines the tabs this reader may read hold that they have not seen yet, which the head of
   * a docked chat counts, folded or not.
   */
  private readonly unseenLines = computed(() => {
    this.linesArrived();
    const tabs = this.visibleChatTabs();
    for (const tab of tabs) this.objectChange.versionOf(tab.identifier)();
    return tabs.reduce((sum, tab) => sum + tab.unreadLength, 0);
  });

  private readonly _sendFrom = signal('Guest');
  get sendFrom(): string {
    return this._sendFrom();
  }
  /**
   * Choosing who to speak as tells the rest of the room; a window opening does not. A piece chosen has
   * its palette turned to as well, and one's own seat leaves the palettes as they are.
   */
  set sendFrom(sendFrom: string) {
    this._sendFrom.set(sendFrom);
    this.chatSpeaker.set(sendFrom);
    this.palettes.desk.open(sendFrom);
  }

  /**
   * The dice bot system chat lines are rolled with, shared through the chat message service;
   * 'DiceBot' when none is chosen.
   */
  get gameType(): string {
    return !this.chatMessageService.gameType ? 'DiceBot' : this.chatMessageService.gameType;
  }
  set gameType(gameType: string) {
    this.chatMessageService.gameType = gameType;
  }

  /**
   * The tab this window shows, moved off one gone away or out of view and back onto it once it is
   * back, and off the system tab it fell back on once a tab to talk in comes; see {@link keptTabOf}.
   */
  private readonly _chatTabidentifier = linkedSignal<ChatTab[], string>({
    source: () => this.visibleChatTabs(),
    computation: (visible, previous) => {
      const kept = keptTabOf(visible, previous?.value ?? '', this.heldTab);
      this.heldTab = kept.held;
      return kept.tab;
    },
  });
  /** The tab the active-tab service, the title and the scroll were last told of. */
  private shownTab = '';
  /**
   * The identifier of the chat tab this window shows.
   *
   * Changing it tells the active-tab service, retitles the panel and, when the tab really changed,
   * scrolls the log to the bottom.
   */
  get chatTabidentifier(): string {
    return this._chatTabidentifier();
  }
  set chatTabidentifier(chatTabidentifier: string) {
    this.heldTab = NOTHING_HELD;
    this.show(chatTabidentifier);
  }

  /**
   * What this window keeps in mind of the tabs it was moved off (`HeldTab`): the tab it was showing
   * when that went away or out of view, gone back to once it is back, as a tab a join sets aside comes
   * back once the room hands it over, and whether it fell back on the system tab, left for a tab to
   * talk in once one comes, as the room's tabs come after a window opened on a join. Forgotten once
   * the reader picks a tab.
   */
  private heldTab: HeldTab = NOTHING_HELD;

  /** Shows a tab, as the reader picking it does, but for forgetting a tab lost. */
  private show(chatTabidentifier: string): void {
    const hasChanged: boolean = this.shownTab !== chatTabidentifier;
    this.shownTab = chatTabidentifier;
    if (untracked(this._chatTabidentifier) !== chatTabidentifier) this._chatTabidentifier.set(chatTabidentifier);
    this.activeChatTab.set(chatTabidentifier);
    this.updatePanelTitle();
    if (hasChanged) this.scrollToBottom(true);
  }

  /** Tells the rest of the window of the tab shown, once the tabs in view have moved it. */
  private settleTab(): void {
    const next = untracked(this._chatTabidentifier);
    if (next !== this.shownTab) this.show(next);
  }

  private readonly logScroll = viewChild.required<ElementRef<HTMLDivElement>>('logScroll');
  private readonly chatInput = viewChild(ChatInputComponent);
  protected readonly names = inject(PieceNameService);
  protected readonly isCompact = inject(ViewportService).isCompact;

  private readonly pane = viewChild(ChatPalettePaneComponent);

  /** The palettes the window has out, and where they stand. */
  protected readonly palettes = new ChatWindowPalettes({
    element: () => this.hostElement.nativeElement,
    docked: () => this.docked(),
    low: () => this.floatsLow(),
    canSpeak: () => this.canSpeakCurrentTab(),
    speaker: () => this._sendFrom(),
    box: () => this.chatInput(),
    pane: () => this.pane(),
  });

  /** Whether the log is in view, so that what comes in it is read: not while the window is folded or palettes keep it out. */
  private readonly logInView = computed(() => !this.panelService.folded() && !this.palettes.hidesLog());

  /**
   * The latest line of the tab this reader is shown in the log, told in one row while palettes stand in
   * the log's place, with what the log keeps from them of it kept here as well: a whisper to others or a
   * line taken back is passed over, and a secret roll tells no more than that it is one.
   */
  protected readonly latestLine = computed(() => {
    if (!this.palettes.inLogsPlace()) return '';
    this.linesArrived();
    this.language.currentLang();
    this.objectChange.trackMyCursor();
    const tab = this.chatTab();
    if (tab) this.objectChange.versionOf(tab.identifier)();
    const lines = tab?.chatMessages ?? [];
    let at = lines.length - 1;
    while (at >= 0 && !lines[at].isShownInChat) at--;
    if (at < 0) return '';
    const line = lines[at];
    this.objectChange.versionOf(line.identifier)();
    if (isChatTextHidden(line, this.rolePermission.canSeeHidden())) return this.t('feature.chat.message.secretDice');
    return readableChatText(line, false, this.t).replace(/\s+/g, ' ');
  });

  /** How many lines of the tab this reader has not seen, told on the way back to the log. */
  protected readonly unseenInTab = computed(() => {
    this.linesArrived();
    const tab = this.chatTab();
    if (tab) this.objectChange.versionOf(tab.identifier)();
    return tab?.unreadLength ?? 0;
  });

  private readonly suggestionList = viewChild<ElementRef<HTMLSelectElement>>('suggestionBox');
  private readonly scenarioTexts = inject(ScenarioTextService);

  /** What is being typed into the chat, followed for the scenario texts it brings up. */
  protected readonly typed = signal('');

  /** Follows what the reader is writing, a piece's line put in the box over it left out (see `ChatInputComponent.writerText`). */
  protected followTyped(text: string): void {
    this.typed.set(this.chatInput()?.writerText() ?? text);
  }

  /** The words of scenario texts with their decoration taken off, kept so that each key does not strip them all again. */
  private readonly plainWords = new Map<string, string>();

  /**
   * The game master's scenario texts that what is being typed matches, offered over the input as
   * the palette offers its lines; picking one puts its words in the input, to be said as whoever
   * is speaking. Nobody else is offered any.
   */
  protected readonly textSuggestions = computed(() => {
    if (!this.scenarioTexts.canUse() || this.chatInput()?.holdsLentLine()) return [];
    this.objectChange.collectionOf(ScenarioText.aliasName)();
    const texts = ScenarioText.all();
    for (const text of texts) this.objectChange.versionOf(text.identifier)();
    if (this.plainWords.size > texts.length * 2 + 16) this.plainWords.clear();
    const plainOf = (words: string) => {
      let plain = this.plainWords.get(words);
      if (plain === undefined) this.plainWords.set(words, (plain = withoutChatDecoration(words)));
      return plain;
    };
    return scenarioTextsMatching(texts, this.typed(), plainOf).map((text) => {
      const plain = plainOf(`${text.text ?? ''}`)
        .replace(/\s+/g, ' ')
        .trim();
      return {
        identifier: text.identifier,
        label: `${text.title.trim() || this.t('feature.scenarioText.untitled')}: ${plain.slice(0, 40)}`,
        words: `${text.text ?? ''}`,
      };
    });
  });

  /** The suggestion highlighted, or -1 while none is or the list is closed. */
  protected suggestionIndex(): number {
    return this.suggestionList()?.nativeElement.selectedIndex ?? -1;
  }

  /** Moves the highlight among the suggestions, as the chat input asks with the arrow keys. */
  protected stepSuggestion(direction: number): void {
    const list = this.suggestionList()?.nativeElement;
    if (!list) return;
    const next = list.selectedIndex + direction;
    if (next < 0) return;
    list.selectedIndex = Math.min(next, list.length - 1);
  }

  /** Puts the words of the suggestion at an index in the input, in place of what was typed. */
  protected takeSuggestion(index: number): void {
    const picked = this.textSuggestions()[index];
    const input = this.chatInput();
    if (!picked || !input) return;
    input.text = picked.words;
    this.typed.set('');
  }
  readonly chatTabRef = viewChild(ChatTabComponent);
  private readonly searchBar = viewChild(ChatSearchBarComponent);
  private readonly bookmarkList = viewChild(ChatBookmarkListComponent);

  /** Whether the box that finds words in the tab is open. */
  readonly searchOpen = signal(false);

  /** Whether the list of the room's marks on chat lines is open. */
  readonly bookmarksOpen = signal(false);

  /** How many marks this reader can see, shown on the button that opens their list. */
  readonly bookmarkCount = computed(() => this.chatBookmarks.entries().length);

  /**
   * Brings a line into view, through the tab drawing the log, as the search, a mark or the line a reply came
   * from asks. The log lets go of its foot first, as turning to a tab sends it there a task later, which would
   * take the line out of sight again wherever that task came after the line had been found.
   */
  readonly revealLine = (message: ChatMessage): Promise<HTMLElement | null> => {
    this.letGoOfFoot();
    return this.chatTabRef()?.reveal(message) ?? Promise.resolve(null);
  };

  /** Opens the search, or puts the caret back in it with what is typed picked out. */
  openSearch(): void {
    this.palettes.showLog();
    this.bookmarksOpen.set(false);
    const bar = this.searchBar();
    if (bar) {
      bar.focus();
      return;
    }
    this.searchOpen.set(true);
    afterNextRender(() => this.searchBar()?.focus(), { injector: this.injector });
  }

  /** Closes the search, takes its marks away, and hands the keyboard back to the chat input. */
  closeSearch(): void {
    this.searchOpen.set(false);
    const host = this.hostElement.nativeElement;
    (host.querySelector<HTMLElement>(`[${CHAT_INPUT_ATTR}]`) ?? host).focus();
  }

  /** Opens the search from its button, or closes it when it is open. */
  toggleSearch(): void {
    if (this.searchOpen()) this.closeSearch();
    else this.openSearch();
  }

  /**
   * Opens the stream chat widget on this tab, at the top right of the screen where it covers no
   * chat window, or puts it away; the tab's menu does the same.
   */
  toggleStream(): void {
    const tab = this.chatTab();
    if (tab) this.chatStreamPanel.toggle(tab);
  }

  /** Opens the list of marks from its button, in place of the search, or closes it when it is open. */
  toggleBookmarks(): void {
    if (this.bookmarksOpen()) {
      this.closeBookmarks();
      return;
    }
    this.palettes.showLog();
    this.searchOpen.set(false);
    this.bookmarksOpen.set(true);
    afterNextRender(() => this.bookmarkList()?.focus(), { injector: this.injector });
  }

  /** Closes the list of marks and hands the keyboard back to the chat input. */
  closeBookmarks(): void {
    this.bookmarksOpen.set(false);
    const host = this.hostElement.nativeElement;
    (host.querySelector<HTMLElement>(`[${CHAT_INPUT_ATTR}]`) ?? host).focus();
  }

  /**
   * Goes to the line a mark is on: the window turns to its tab, the log is drawn around it however
   * far up it is, and the line is flashed. The list closes, so it does not stand over the line.
   */
  async jumpToBookmark(message: ChatMessage): Promise<void> {
    this.bookmarksOpen.set(false);
    await this.openLine(message);
  }

  /** Turns to the tab a line is in, with its log in view, brings the line into sight and flashes it. */
  private async openLine(message: ChatMessage): Promise<void> {
    const tab = message.parent;
    if (!(tab instanceof ChatTab)) return;
    const elsewhere = this.chatTabidentifier !== tab.identifier;
    const hidden = this.palettes.hidesLog();
    if (elsewhere) this.chatTabidentifier = tab.identifier;
    this.palettes.showLog();
    if (elsewhere || hidden) {
      await delay();
      await new Promise<void>((resolve) => afterNextRender(() => resolve(), { injector: this.injector }));
    }
    const line = await this.revealLine(message);
    if (line) this.chatTabRef()?.flash(message);
  }

  /**
   * Bound to the window rather than to the input: a tab nobody may speak in renders no textarea,
   * so a shortcut living on that textarea would leave no way back out of such a tab by keyboard.
   * Focus follows to the window when the input goes away.
   */
  switchTabByKey(event: Event, direction: number): void {
    if (editsTextInPlace(event.target)) return;
    event.preventDefault();
    this.chatTabSwitchRelative(direction);
    if (!this.canSpeakCurrentTab()) this.hostElement.nativeElement.focus();
  }

  /** Escape anywhere in the window puts a piece's line in its box away; see `ChatInputComponent.putLineAwayByKey`. */
  protected putLineAwayByKey(event: Event): void {
    this.chatInput()?.putLineAwayByKey(event);
  }

  /**
   * Moves to the next or previous tab the reader may view, wrapping around at either end; does
   * nothing when the current tab is not among them.
   */
  chatTabSwitchRelative(direction: number) {
    const next = tabBeside(this.visibleChatTabs(), this.chatTabidentifier, direction);
    if (next) this.chatTabidentifier = next.identifier;
  }

  readonly chatTab = computed(() => {
    this.objectChange.versionOf(this.chatTabidentifier)();
    this.objectChange.collectionOf('chat-tab')();
    return this.objectStore.get<ChatTab>(this.chatTabidentifier) ?? null;
  });

  /** The tabs this reader's role may read, which the tab strip offers. */
  readonly visibleChatTabs = inject(VisibleChatTabsService).tabs;

  /**
   * Whether this reader may call a vote and set an alarm, as {@link VoteService.mayCall} and
   * {@link AlarmService.maySet} say: never as a guest, among peers as on a room server.
   */
  readonly mayCallVoteOrAlarm = computed(() => this.votes.mayCall() && this.alarms.maySet());

  readonly canSpeakCurrentTab = computed(() => {
    const tab = this.chatTab();
    if (!tab) return false;
    this.objectChange.trackMyCursor();
    this.objectChange.versionOf(tab.identifier)();
    return canSpeakInTab(tab, PeerCursor.mySeat);
  });

  private isAutoScroll = true;
  /** How many lines have arrived in the tab shown, counted against those a follow was asked for. */
  private linesHeard = 0;
  /** How many of {@link linesHeard} had arrived as the follow waiting in {@link settleAtBottom} was last asked for. */
  private linesFollowed = 0;
  readonly hasNewMessage = signal(false);
  readonly isNearBottom = signal(true);
  readonly writingStripPx = WRITING_STRIP_PX;
  readonly newMessageCount = signal(0);

  private scrollListener: (() => void) | null = null;

  /** Whether the log stood at its foot as it was last scrolled, before anything gave it another size. */
  private standsAtFoot = true;

  /**
   * Has the log stay at its foot where it stood there as it is given another size: another width, by
   * palettes put beside it or the window drawn wider, breaks its lines anew, and what was its foot is not
   * any longer; and made lower, as a band drawn low is, it would have its latest lines slip out below.
   */
  private keepFootAcrossSizes(): void {
    const log = this.logScroll().nativeElement;
    let wide = 0;
    const stop = observeSize(log, ({ width }) => {
      if (width > 0 && wide > 0 && this.standsAtFoot) {
        if (width !== wide) this.scrollToBottom(true);
        else log.scrollTop = log.scrollHeight;
      }
      if (width > 0) wide = width;
    });
    this.destroyRef.onDestroy(stop);
  }

  constructor() {
    inject(FindKeysDirective).find.subscribe(() => this.openSearch());
    // Opening a window is nobody's choice of speaker: a second one would otherwise put back
    // the reader's own name over the character the first one is speaking as.
    this._sendFrom.set(PeerCursor.myCursor.identifier);
    this.palettes.follow();
    // The stream chat widget shows the chat another way, as opening it in a window of its own does,
    // so its button stands after that one in the title bar. The panel's own buttons are given to it
    // once it is built, so it goes on after that.
    afterNextRender(() => {
      this.panelService.panelControls.update((controls) =>
        controls.some((control) => control.icon === STREAM_CONTROL_ICON)
          ? controls
          : [
              ...controls,
              {
                icon: STREAM_CONTROL_ICON,
                label: this.t('feature.chat.stream.openWidget'),
                press: () => this.toggleStream(),
              },
            ]
      );
    });
    this.show(this._chatTabidentifier());
    this.followDock();
    effect(() => {
      const request = this.uiSignal.chatOpenRequest();
      if (!request) return;
      untracked(() => {
        this.uiSignal.clearChatOpen();
        const line = this.objectStore.get(request.messageIdentifier);
        if (line instanceof ChatMessage) void this.openLine(line);
      });
    });
    this.objectChange.messageAdded$.subscribe((event) => {
      this.linesArrived.update((count) => count + 1);
      if (event.tabIdentifier !== this.chatTabidentifier) return;
      this.linesHeard++;
      const message = this.objectStore.get<ChatMessage>(event.messageIdentifier);
      if (message && message.isSendFromSelf) {
        this.isAutoScroll = true;
        this.hasNewMessage.set(false);
        this.newMessageCount.set(0);
      } else {
        this.checkAutoScroll();
        if (!this.isAutoScroll) {
          this.hasNewMessage.set(true);
        }
        this.newMessageCount.update((c) => c + 1);
      }
      if (this.isAutoScroll && untracked(this.logInView)) this.chatTab()?.markForRead();
    }, this.destroyRef);
    this.objectChange.writingMessage$.subscribe((event) => {
      if (event.isSendFromSelf || event.tabIdentifier !== this.chatTabidentifier) return;
      const distance = this.distanceFromBottom();
      if (distance == null || distance > AT_BOTTOM_THRESHOLD_PX) return;
      if (!this.chatPrefs.autoFollowScroll()) return;
      void delay().then(() => {
        const panel = this.panelService.scrollablePanel;
        if (!panel) return;
        panel.scrollTop = panel.scrollHeight;
      });
    }, this.destroyRef);
    this.objectChange.objectDeleted$.subscribe((event) => {
      if (event.aliasName !== 'chat-tab') return;
      if (this._chatTabidentifier() === event.identifier) this.settleTab();
    }, this.destroyRef);
    // The title carries a count where the reader asked for one, so it is retitled as lines come
    // and go rather than only as the tab is switched. Nothing is watched while none is asked
    // for: a room saying a hundred lines an hour would be retitling a title that never changes.
    // It is in the reader's language, the system tab's name with it, so a switch retitles it too.
    effect(() => {
      this.language.currentLang();
      const counts = this.chatPrefs.showMessageCount();
      const tab = this.chatTab();
      if (counts && tab) {
        this.objectChange.collectionOf(ChatMessage.aliasName)();
        this.objectChange.versionOf(tab.identifier)();
      }
      untracked(() => this.updatePanelTitle());
    });
    effect(() => {
      this.chatTab();
      this.visibleChatTabs();
      this._chatTabidentifier();
      untracked(() => this.settleTab());
    });
    afterNextRender({
      write: () => {
        this.panelService.claimScrollablePanel(this.logScroll().nativeElement);
      },
    });
    afterNextRender(() => {
      this.takeDraftBack();
      this.keepFootAcrossSizes();
      queueMicrotask(() => this.scrollToBottom(true));
      if (this.panelService.scrollablePanel) {
        this.scrollListener = () => this.onScrollPositionChange();
        this.panelService.scrollablePanel.addEventListener('scroll', this.scrollListener, { passive: true });
      }
    });
    this.panelService.activated$.subscribe(() => this.onPanelShown(), this.destroyRef);
    this.destroyRef.onDestroy(() => {
      this.drafts.keep(this.chatTabidentifier, this.typed());
      if (this.scrollListener && this.panelService.scrollablePanel) {
        this.panelService.scrollablePanel.removeEventListener('scroll', this.scrollListener);
      }
    });
  }

  /**
   * Follows the edge the window is docked at, as no floating window does: the chat's buttons in the
   * head of a docked chat (see `dockedControls`), its tabs there in a band, the count of lines not
   * seen yet on it, and the lines that came while the log was out of view marked read once it is back
   * at its foot. Docked, the chat runs to the edges of its frame, drawn flat on the island.
   */
  private followDock(): void {
    this.panelService.flushWhenDocked.set(true);
    effect(() => {
      const docked = this.docked();
      const controls = docked ? this.dockedControls() : [];
      untracked(() => this.panelService.headerControls.set(controls));
    });
    effect(() => {
      const tabs = this.docked() === 'band' ? (this.headTabs() ?? null) : null;
      untracked(() => this.panelService.headContent.set(tabs));
    });
    effect(() => {
      const unseen = this.docked() ? this.unseenLines() : 0;
      untracked(() => this.panelService.unseen.set(unseen));
    });
    let wasInView = untracked(this.logInView);
    effect(() => {
      const inView = this.logInView();
      if (!wasInView && inView) {
        afterNextRender(() => (this.isNearBottom() ? this.scrollToBottom(true) : this.refreshNearBottom()), {
          injector: this.injector,
        });
      }
      wasInView = inView;
    });
  }

  /**
   * The chat's buttons as the head of a docked chat draws them, in place of the row of its tabs:
   * search, the marks on lines with how many there are, a vote and an alarm for whoever may call
   * them, and the settings.
   */
  private readonly dockedControls = computed<readonly PanelHeaderControl[]>(() => [
    {
      icon: 'search',
      label: this.t('feature.chat.search.open'),
      active: this.searchOpen(),
      press: () => this.toggleSearch(),
    },
    {
      icon: 'bookmarks',
      label: this.t('feature.chat.bookmark.open'),
      active: this.bookmarksOpen(),
      count: this.bookmarkCount(),
      press: () => this.toggleBookmarks(),
    },
    ...(this.mayCallVoteOrAlarm()
      ? [
          {
            icon: 'group',
            label: this.t('feature.chat.window.voteButton'),
            active: false,
            press: () => this.showVoteMenu(),
          },
          {
            icon: 'alarm',
            label: this.t('feature.chat.window.alarmButton'),
            active: false,
            press: () => this.showAlarmMenu(),
          },
        ]
      : []),
    {
      icon: 'menu_book',
      label: this.t('feature.chat.window.palette'),
      active: this.palettes.shown(),
      press: () => this.palettes.toggle(),
    },
    {
      icon: 'settings',
      label: this.t('feature.chat.window.settingsTooltip'),
      active: false,
      press: (button?: HTMLElement) => this.openSettingsMenu(button),
    },
  ]);

  /** Opens the chat's settings as a menu hanging from the button pressed, or at the pointer without one. */
  private openSettingsMenu(button?: HTMLElement): void {
    const box = button?.getBoundingClientRect();
    const at = box ? { x: box.left, y: box.bottom } : this.pointerDeviceService.pointers[0];
    const menu = buildChatSettingsMenu(
      {
        onTabSetting: () => this.showTabSetting(),
        onDiceTableSetting: () => this.showDiceTableSetting(),
        onChatSetting: () => this.showChatSetting(),
      },
      this.t
    );
    this.contextMenuService.open(at, menu, this.t('feature.chat.window.settingsTooltip'));
  }

  /**
   * Puts back in the input the line a window showing the same tab was closed with half written
   * (see `ChatDraftService`), unless something is in it already.
   */
  private takeDraftBack(): void {
    const input = this.chatInput();
    if (!input || input.text) return;
    const draft = this.drafts.take(this.chatTabidentifier);
    if (draft) input.text = draft;
  }

  /**
   * Measures the log again once the window is being looked at.
   *
   * A window drawn behind another in the same frame has no height, so how far it was from the
   * bottom, and how many lines it had room to draw, both read as nothing while it waited.
   */
  private onPanelShown(): void {
    if (!this.panelService.scrollablePanel) return;
    if (this.isNearBottom()) this.scrollToBottom(true);
    else this.refreshNearBottom();
  }

  private distanceFromBottom(): number | null {
    const panel = this.panelService.scrollablePanel;
    if (!panel) return null;
    return panel.scrollHeight - panel.clientHeight - panel.scrollTop;
  }

  private refreshNearBottom() {
    const distance = this.distanceFromBottom();
    if (distance == null) return;
    this.isNearBottom.set(distance <= NEAR_BOTTOM_THRESHOLD_PX);
  }

  private onScrollPositionChange() {
    const distance = this.distanceFromBottom();
    if (distance == null) return;
    this.standsAtFoot = distance <= AT_BOTTOM_THRESHOLD_PX;
    this.isNearBottom.set(distance <= NEAR_BOTTOM_THRESHOLD_PX);
    if (distance <= AT_BOTTOM_THRESHOLD_PX) {
      this.hasNewMessage.set(false);
      this.newMessageCount.set(0);
    }
  }

  /**
   * Follows the log down when the chat tab adds a message, and rechecks how near the bottom it sits
   * when auto-follow is off.
   */
  onAddMessage() {
    this.scrollToBottom();
    if (!this.chatPrefs.autoFollowScroll()) this.refreshNearBottom();
  }

  /** Jumps the log to the newest message and clears the new-message notice, from its button. */
  onClickScrollToBottom() {
    this.hasNewMessage.set(false);
    this.newMessageCount.set(0);
    this.scrollToBottom(true);
  }

  /**
   * Scrolls the log to the newest message and marks the tab as read.
   *
   * Without force it acts only while the log is following new messages, and moves the scroll only
   * when auto-follow is on in the chat preferences. The scroll waits a tick, and calls within that
   * tick are merged into one, which follows every line arrived by the last of them and moves the log
   * if any of them asked it to.
   */
  scrollToBottom(isForce: boolean = false) {
    if (isForce) this.isAutoScroll = true;
    if (!this.isAutoScroll) return;
    if (!this.panelService.scrollablePanel) return;
    const shouldMoveScroll = isForce || this.chatPrefs.autoFollowScroll();
    // `scrollToBottom$` makes the chat tab draw its newest lines, so it is not emitted when the
    // scroll is not going to move.
    if (shouldMoveScroll) this.panelService.scrollToBottom$.emit();
    this.linesFollowed = this.linesHeard;
    if (this.settleAtBottom.pending()) {
      this.movesScrollOnSettle ||= shouldMoveScroll;
      return;
    }
    this.movesScrollOnSettle = shouldMoveScroll;
    this.settleAtBottom();
  }

  /** Stops following the foot of the log, marking the tab read at once where a move there was still to come. */
  private letGoOfFoot(): void {
    if (this.settleAtBottom.pending()) {
      this.movesScrollOnSettle = false;
      this.settleAtBottom.flush();
    }
    this.linesFollowed = this.linesHeard;
    this.isAutoScroll = false;
  }

  /** Whether the scroll waiting in {@link settleAtBottom} moves the log, as the call that asked for it decided. */
  private movesScrollOnSettle = false;

  /**
   * Marks the tab read and, where asked, moves the log to its foot, once for every ask of one tick.
   * The log stops following once it has followed every line arrived; a line arrived since the follow
   * was asked for is followed in turn, as its own drawing asks.
   */
  private readonly settleAtBottom = coalesce(() => {
    const movesScroll = this.movesScrollOnSettle;
    if (untracked(this.logInView)) this.chatTab()?.markForRead();
    this.objectChange.notifyChanged(this.chatTabidentifier);
    if (this.linesFollowed === this.linesHeard) this.isAutoScroll = false;
    if (movesScroll && this.panelService.scrollablePanel) {
      this.panelService.scrollablePanel.scrollTop = this.panelService.scrollablePanel.scrollHeight;
    }
    if (movesScroll) this.newMessageCount.set(0);
  }, 0);

  /**
   * Decides whether the log keeps following new messages: it does while scrolled to the bottom, and
   * while it owes a follow to lines that arrived as it followed, whose drawing pushes the bottom down
   * before the follow is made.
   */
  checkAutoScroll() {
    const distance = this.distanceFromBottom();
    if (distance == null) return;
    const owesFollow = this.isAutoScroll && this.linesFollowed < this.linesHeard;
    this.isAutoScroll = distance <= AT_BOTTOM_THRESHOLD_PX || owesFollow;
  }

  /**
   * Titles the panel after the current tab and hands the tab to the panel; falls back to the plain
   * chat window title without one.
   */
  updatePanelTitle() {
    const tab = this.chatTab();
    if (!tab) {
      this.panelService.title = this.t('common.panel.chatWindow');
      this.panelService.chatTab = null;
      return;
    }
    const title = this.t('feature.chat.window.titleWithTab', { tab: this.tabNames.nameOf(tab) });
    this.panelService.title = this.chatPrefs.showMessageCount()
      ? this.t('feature.chat.window.titleWithCount', { title, count: tab.countDisplayableMessages() })
      : title;
    this.panelService.chatTab = tab;
  }

  /** Opens the chat tab settings panel near the pointer, with the current tab selected. */
  showTabSetting() {
    const coordinate = this.pointerDeviceService.pointers[0];
    const option: PanelOption = {
      title: this.t('feature.chat.tabSetting.panelTitle'),
      ...sheetPanelBox(coordinate, 500, 380),
    };
    const component = this.panelService.open<ChatTabSettingComponent>(ChatTabSettingComponent, option);
    component.selectedTab.set(this.chatTab());
  }

  /** Opens the dice table settings panel near the pointer, loading it on first use. */
  showDiceTableSetting() {
    const coordinate = this.pointerDeviceService.pointers[0];
    this.roomPanels.open('diceTableSetting', { left: coordinate.x + 50, top: coordinate.y - 450 });
  }

  /** Opens the chat message settings panel near the pointer for the current tab. */
  showChatSetting() {
    const coordinate = this.pointerDeviceService.pointers[0];
    const option: PanelOption = {
      title: this.t('feature.chat.window.chatSetting'),
      left: coordinate.x + 50,
      top: coordinate.y - 300,
      width: 340,
      height: 320,
    };
    const component = this.panelService.open<ChatMessageSettingComponent>(ChatMessageSettingComponent, option);
    component.chatTabidentifier = this.chatTabidentifier;
  }

  /** Opens the vote menu near the pointer for the current tab, loading it on first use. */
  showVoteMenu() {
    const coordinate = this.pointerDeviceService.pointers[0];
    const option: PanelOption = {
      title: this.t('feature.vote.panelTitle'),
      left: coordinate.x + 50,
      top: coordinate.y - 450,
      width: 650,
      height: 400,
    };
    this.panelService.openLazy(
      () => import('@axe/features/vote/vote-menu/vote-menu.component').then((m) => m.VoteMenuComponent),
      option,
      (component) => (component.chatTabidentifier = this.chatTabidentifier)
    );
  }

  /** Opens the alarm menu near the pointer, loading it on first use. */
  showAlarmMenu() {
    const coordinate = this.pointerDeviceService.pointers[0];
    const option: PanelOption = {
      title: this.t('feature.alarm.panelTitle'),
      left: coordinate.x + 50,
      top: coordinate.y - 450,
      width: 650,
      height: 400,
    };
    this.panelService.openLazy(
      () => import('@axe/features/alarm/alarm-menu/alarm-menu.component').then((m) => m.AlarmMenuComponent),
      option
    );
  }

  /** Sends a line from the chat input to the current tab; see {@link ChatSendService.send}. */
  sendChat(value: ChatOutgoing) {
    this.chatSend.send(this.chatTab(), value);
    this.palettes.foldBox();
  }
}
