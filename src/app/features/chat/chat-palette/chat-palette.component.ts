import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import {
  type ChatPaletteHandle,
  ChatPaletteRegistryService,
  type ChatPaletteState,
  type PaletteBoxWriting,
  type PaletteLinePicked,
  type PaletteLineTaker,
} from '@axe/application/chat/chat-palette-registry.service';
import { PaletteLookService } from '@axe/application/chat/palette-look.service';
import { VisibleChatTabsService } from '@axe/application/chat/visible-chat-tabs.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatOutgoing } from '@axe/domain/chat/chat-outgoing';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { type HeldTab, keptTabOf, NOTHING_HELD, tabBeside } from '@axe/domain/chat/chat-tab-cycle';
import { canSpeakInTab } from '@axe/domain/chat/chat-tab-permission';
import { PLAIN_GAME_TYPE } from '@axe/domain/dice/room-game-type';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { isDockBand } from '@axe/domain/ui/panel-dock';
import { ChatComposeService } from '@axe/features/chat/chat-compose.service';
import { ChatInputComponent } from '@axe/features/chat/chat-input/chat-input.component';
import { editsTextInPlace } from '@axe/features/chat/chat-input/chat-input-helpers';
import { ChatPalettePaneComponent } from '@axe/features/chat/chat-palette/chat-palette-pane.component';
import { PaletteDesk, type PaletteOut } from '@axe/features/chat/chat-palette/palette-desk';
import { PaletteLinePicker, paletteLineText } from '@axe/features/chat/chat-palette/palette-line-picker';
import type { PaletteMenuEntry } from '@axe/features/chat/chat-palette/palette-menu-entry';
import { ChatSendService } from '@axe/features/chat/chat-send.service';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { TranslocoModule } from '@jsverse/transloco';

/** How high the foot of a window without a box is, in px, for one that opens with a box and has not stood without. */
const BARE_FOOT_PX = 41;

/**
 * The palettes let out of the chat into a window of their own, to stand wherever the reader has room for
 * them. The lines pressed in it go into the box of the chat window in use, or into a box of its own where
 * the reader has it have one, with a speaker, a tab, a listener and a draft of its own, for a piece to be played from
 * the one window.
 *
 * With no chat window open, or none this seat may speak in now, it has the box whatever the reader chose, for the
 * lines to be said all the same. Made low, it has the lines give way to the box (`--palette-least`), rather than run on
 * out of reach behind it.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-palette',
  templateUrl: './chat-palette.component.html',
  host: {
    class: 'flex h-full min-h-0 outline-none [--palette-least:--spacing(8)]',
    '[class.flex-col]': '!inBand()',
    tabindex: '-1',
    '(keydown.control.arrowleft)': 'switchTabByKey($event, -1)',
    '(keydown.control.arrowright)': 'switchTabByKey($event, 1)',
    '(keydown.escape)': 'putLineAwayByKey($event)',
    '(pointerdown)': 'registry.use(handle)',
    '(focusin)': 'registry.use(handle)',
  },
  imports: [ChatInputComponent, ChatPalettePaneComponent, TextTooltipDirective, TranslocoModule],
  // One of these to a window, so its input answers what was asked of it and nobody else's.
  providers: [ChatComposeService],
})
export class ChatPaletteComponent {
  protected readonly isCompact = inject(ViewportService).isCompact;
  /**
   * Whether the window is docked along the top or the foot of the table, much wider than it is high: its lines then run
   * on in columns, as those of the strip under the table do, with the box beside them rather than under.
   */
  protected readonly inBand = computed(() => {
    const side = this.panelService.dockedAt();
    return !!side && isDockBand(side) && !this.isCompact();
  });
  protected readonly registry = inject(ChatPaletteRegistryService);
  private readonly names = inject(PieceNameService);
  private readonly chatMessageService = inject(ChatMessageService);
  private readonly panelService = inject(PanelService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly chatSend = inject(ChatSendService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly language = inject(LanguageService);
  private readonly look = inject(PaletteLookService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly footButtonClass =
    'border-ui-border-panel bg-ui-input text-ui-text hover:bg-ui-hover aria-pressed:border-ui-accent aria-pressed:text-ui-accent rounded-ui-sm m-0 flex h-7 shrink-0 cursor-pointer items-center gap-1 border border-solid px-2 py-0 text-[12px] whitespace-nowrap hover:shadow-none pointer-coarse:h-10 [&_.material-icons]:text-[16px]!';

  /** The window's own box, drawn while no chat window takes its lines. */
  readonly chatInputComponent = viewChild<ChatInputComponent>('chatInput');

  /** The chat window used last, as one that takes lines, while this seat may speak in its tab; null for none. */
  private readonly taker = computed<PaletteLineTaker | null>(() => {
    const lines = this.registry.chat()?.lines;
    return lines?.mayTake() ? lines : null;
  });

  /** Whether the reader has this window have a box of its own, though a chat window could take its lines. */
  private readonly ownBox = signal(this.look.ownBox());

  /** What the lines are handed to: a chat window, or null while the box of this window takes them. */
  protected readonly chat = computed<PaletteLineTaker | null>(() => (this.ownBox() ? null : this.taker()));

  /** Whom the box of this window whispers to, kept while no box is drawn; empty for everyone. */
  protected readonly sendTo = signal('');

  /** What is being written in the box of this window, kept while none is drawn, for the next one to go on with. */
  private written = '';
  private box: ChatInputComponent | undefined;

  /** Keeps up with what is written in the box, and has one just drawn go on with what was in the one before. */
  private followWriting(box: ChatInputComponent | undefined): void {
    if (box && box !== this.box) untracked(() => this.written && box.comeBackTo(this.written));
    this.box = box;
    if (box) this.written = box.writerText();
  }

  /**
   * Goes, with its palettes gone elsewhere, put away or deleted; but stays without them, its box in sight, where
   * something is written in it: the tab it is for, and whom to, are this window's alone, so no other box is handed it.
   */
  protected goUnlessWriting(): void {
    if (this.written.trim() === '') {
      this.panelService.close();
      return;
    }
    this.desk.putAllAway();
    this.panelService.about.set(null);
    this.ownBox.set(true);
  }

  /** Gives this window a box of its own or puts it away, and has the next one let out open the same. */
  protected setOwnBox(ownBox: boolean): void {
    if (ownBox) this.speakWhereChatDoes();
    this.ownBox.set(ownBox);
    this.look.setOwnBox(ownBox);
  }

  /** Has the box of this window say its lines in the tab the chat window shows, to go on from there. */
  private speakWhereChatDoes(): void {
    const tab = this.taker()?.tab();
    if (tab && this.visibleChatTabs().some((one) => one.identifier === tab)) this.pickTab(tab);
  }

  /** What the menu of the window offers: its box, where a chat window could take its lines, and the way back into the chat. */
  protected readonly menu = computed<PaletteMenuEntry[]>(() => {
    this.language.currentLang();
    const said = (key: string) => this.t(`feature.chat.palette.${key}`);
    const boxed = this.ownBox();
    return [
      ...(this.taker()
        ? [{ name: said(boxed ? 'putBoxAway' : 'showBox'), icon: 'keyboard', act: () => this.setOwnBox(!boxed) }]
        : []),
      ...(this.registry.beside(this.handle)
        ? [{ name: said('joinWindow'), icon: 'merge_type', act: () => this.joinBeside() }]
        : []),
      ...(this.mayGoBack() ? [{ name: said('backToChat'), icon: 'login', act: () => this.goBackToChat() }] : []),
    ];
  });

  private readonly foot = viewChild.required<ElementRef<HTMLElement>>('foot');
  /** Whether the foot held a box as it was last drawn, and how high it stood without one; null before it is drawn. */
  private boxed: boolean | null = null;
  private bareFootPx = BARE_FOOT_PX;

  /**
   * Has the window grow by what a box takes of it as one comes to stand at its foot, for as many lines to be in sight
   * as before, and gives the size back as it goes. A window its reader sized in between stays as they left it, and so
   * does one docked or in a window of its own; one in a band, whose box takes nothing of the lines, once it is let out.
   */
  private makeRoomForBox(boxed: boolean): void {
    if (this.inBand()) return;
    const height = this.foot().nativeElement.offsetHeight;
    const wasBoxed = this.boxed;
    this.boxed = boxed;
    if (!boxed) this.bareFootPx = height;
    if (boxed === (wasBoxed ?? false) || this.isCompact()) return;
    this.panelService.resizeRequest$.emit(
      boxed ? { width: this.panelService.width, height: this.panelService.height + height - this.bareFootPx } : null
    );
  }

  /** The pieces whose palettes are out in this window. */
  readonly desk = new PaletteDesk();

  /** The line last pressed, picked out in the palette it stands in. */
  protected readonly pressed = signal<PaletteLinePicked | null>(null);

  /**
   * Who writes in the box: the piece turned to, as a palette opened for a piece is spoken from as it,
   * until the reader chooses someone else, who then stays whichever piece is turned to.
   */
  readonly sendFrom = linkedSignal<GameCharacter | null, string>({
    source: () => this.desk.current(),
    computation: (piece, previous) => {
      const chosen = previous && previous.value !== (previous.source?.identifier ?? PeerCursor.myCursor.identifier);
      return chosen ? previous.value : (piece?.identifier ?? PeerCursor.myCursor.identifier);
    },
  });

  /** Writes as someone the reader chose; a piece has its palette turned to as well. */
  protected speakAs(identifier: string): void {
    this.sendFrom.set(identifier);
    if (this.desk.turnToSpeaker(identifier)) this.sendFrom.set(identifier);
  }

  /** Has the box the lines go into speak as a piece or as this seat, whichever window's it is. */
  protected speak(identifier: string): void {
    const chat = this.chat();
    if (chat) chat.speakAs(identifier);
    else this.sendFrom.set(identifier);
  }

  /** Has the box the lines go into go on speaking as the piece turned to; see `ChatPalettePaneComponent.speaksAlong`. */
  protected speakAlong(identifier: string): void {
    const chat = this.chat();
    if (chat) chat.speakAlong(identifier);
    else this.sendFrom.set(identifier);
  }

  /** The dice bot this seat holds for its own lines, shared with the chat window. */
  get gameType(): string {
    return this.chatMessageService.gameType || PLAIN_GAME_TYPE;
  }
  set gameType(gameType: string) {
    this.chatMessageService.gameType = gameType;
  }

  /**
   * What the window keeps in mind of the tabs it was moved off (`HeldTab`): the tab it spoke into when
   * that went away or out of view, gone back to once it is back, as a tab a join sets aside comes back
   * once the room hands it over, and whether it fell back on the system tab, left for a tab to talk in
   * once one comes. Forgotten once another is picked.
   */
  private heldTab: HeldTab = NOTHING_HELD;

  /** The tabs this seat's role may read, as the chat window lists them. */
  readonly visibleChatTabs = inject(VisibleChatTabsService).tabs;

  /**
   * The tab the window speaks into, moved off one gone away or out of view and back onto it once it
   * is back, and off the system tab it fell back on once a tab to talk in comes; see {@link keptTabOf}.
   */
  readonly chatTabidentifier = linkedSignal<ChatTab[], string>({
    source: () => this.visibleChatTabs(),
    computation: (visible, previous) => {
      const kept = keptTabOf(visible, previous?.value ?? '', this.heldTab);
      this.heldTab = kept.held;
      return kept.tab;
    },
  });

  /** Speaks into the tab the reader picked, forgetting what it kept in mind of the tabs. */
  protected pickTab(identifier: string): void {
    this.heldTab = NOTHING_HELD;
    this.chatTabidentifier.set(identifier);
  }

  /** Whether this seat's role may speak in the tab lines are sent to. */
  readonly canSpeakCurrentTab = computed(() => {
    const tab = this.visibleChatTabs().find((candidate) => candidate.identifier === this.chatTabidentifier());
    return tab ? canSpeakInTab(tab, PeerCursor.mySeat) : false;
  });

  /** Puts a line pressed into the box for its piece to say, and sends it from there on a second press. */
  private readonly linePicker = new PaletteLinePicker({
    text: () => this.chatInputComponent()?.text ?? '',
    put: (text, sayers) => this.chatInputComponent()?.putLine(sayers, text),
    send: () => this.chatInputComponent()?.sendChat(null),
  });

  /** This window as the bars and menus that get a palette out know it. */
  protected readonly handle: ChatPaletteHandle = {
    kind: 'palette',
    openPalette: (identifier) => this.desk.open(identifier),
    showsPalette: (identifier) => this.desk.current()?.identifier === identifier,
    goesAlong: () => true,
    putPaletteAway: () => this.panelService.close(),
    bringForward: () => this.panelService.bringForward(),
  };

  constructor() {
    this.registry.register(this.handle);
    this.panelService.flush.set(true);
    if (this.ownBox()) this.speakWhereChatDoes();
    effect(() => this.followWriting(this.chatInputComponent()));
    afterRenderEffect({ read: () => this.makeRoomForBox(this.chat() === null) });
    effect(() => {
      const voice = this.desk.voice();
      const chat = voice ? this.chat() : null;
      if (voice) untracked(() => chat?.speakAs(voice));
    });
    this.destroyRef.onDestroy(() => {
      this.registry.unregister(this.handle);
      this.linePicker.cancel();
      const writing = { text: this.written, tab: this.chatTabidentifier(), sendTo: this.sendTo() };
      this.told?.({ ...this.desk.state(), ownBox: this.ownBox(), writing });
    });
    // The title names the pieces as this seat is told them, so it follows them and the seat's role.
    effect(() => {
      const pieces = this.desk.pieces();
      const turned = this.desk.turned();
      if (turned) this.objectChange.versionOf(turned.piece.identifier)();
      this.objectChange.trackMyCursor();
      untracked(() => {
        this.panelService.title = this.titleOf(turned, pieces.length);
        // About one piece, the window goes as this seat may no longer know of it; with more out, that one goes alone.
        if (pieces.length > 0) this.panelService.about.set(pieces.length === 1 ? pieces[0] : null);
      });
    });
    this.objectChange.objectDeleted$.subscribe((event) => {
      const { pieces } = this.desk.state();
      if (!pieces.includes(event.identifier)) return;
      const left = pieces.some((piece) => piece !== event.identifier && this.objectStore.get(piece));
      if (left) this.desk.putAway(event.identifier);
      else this.goUnlessWriting();
    }, this.destroyRef);
  }

  private titleOf(turned: PaletteOut | null, count: number): string {
    if (!turned) return this.t('feature.chat.palette.panelTitle');
    const { piece, crowd } = turned;
    const name = crowd ? `${crowd.name} ×${crowd.members.length}` : this.names.shown(piece);
    const others = count - (crowd?.members.length ?? 1);
    return others > 0
      ? this.t('feature.chat.palette.panelTitleMany', { name, count: others })
      : this.t('feature.chat.palette.panelTitleWith', { name });
  }

  /** Gets the palette of a piece out in this window, for whoever opens it. */
  open(piece: GameCharacter): void {
    this.desk.open(piece.identifier);
  }

  /** Goes on with what was being written, in the tab it was for and to whom it was. */
  private goOnWriting({ text, tab, sendTo }: PaletteBoxWriting): void {
    this.written = text;
    this.sendTo.set(sendTo);
    if (this.visibleChatTabs().some((one) => one.identifier === tab)) this.pickTab(tab);
    if (text) this.box?.comeBackTo(text);
  }

  /** Goes on with the palettes a chat window had out, let out into this one, or with what this window itself held. */
  takeOver(state: ChatPaletteState): void {
    if (state.ownBox !== undefined) this.ownBox.set(state.ownBox);
    if (state.writing) this.goOnWriting(state.writing);
    this.desk.takeOver(state);
  }

  private told: ((state: ChatPaletteState) => void) | null = null;

  /** Has what this window holds told as it goes, for the window that takes its place to go on with. */
  keep(told: (state: ChatPaletteState) => void): void {
    this.told = told;
  }

  /** Whether a chat window stands open, for the palettes to go back into. */
  protected readonly mayGoBack = computed(() => this.registry.chat() !== null);

  /** Has the palettes go over to the other window of palettes used last, and goes. */
  private joinBeside(): void {
    const other = this.registry.beside(this.handle);
    if (!other) return;
    const { pieces, turnedTo } = this.desk.state();
    for (const piece of [...pieces, turnedTo]) if (piece) other.openPalette(piece);
    other.bringForward();
    this.goUnlessWriting();
  }

  /** Hands the palettes back to the chat window in use, and goes. */
  protected goBackToChat(): void {
    const chat = this.registry.chat();
    if (!chat?.takeOver) return;
    chat.takeOver(this.desk.state());
    chat.bringForward();
    this.goUnlessWriting();
  }

  /** On the window rather than on the input, so it keeps working wherever focus sits inside it. */
  switchTabByKey(event: Event, direction: number): void {
    const chat = this.chat();
    if (chat) {
      chat.switchTabByKey(event, direction);
      return;
    }
    if (editsTextInPlace(event.target)) return;
    event.preventDefault();
    const next = tabBeside(this.visibleChatTabs(), this.chatTabidentifier(), direction);
    if (next) this.pickTab(next.identifier);
  }

  /** Escape anywhere in the window puts a piece's line in its box away; see `ChatInputComponent.putLineAwayByKey`. */
  protected putLineAwayByKey(event: Event): void {
    (this.chat() ?? this.chatInputComponent())?.putLineAwayByKey(event);
  }

  /** Picks out a line pressed and puts it in the box, sending it on a second press. */
  protected pressLine(line: PaletteLinePicked): void {
    this.pressed.set(line);
    const chat = this.chat();
    if (chat) {
      chat.press(line);
      return;
    }
    this.linePicker.press(line.row.text, line.sayers);
    if (!line.byTouch) this.chatInputComponent()?.caretAfterCommand();
  }

  /** Says a line at one press, from the mark at its end. */
  protected sayLine(line: PaletteLinePicked): void {
    this.pressed.set(line);
    const chat = this.chat();
    if (chat) {
      chat.say(line);
      return;
    }
    this.linePicker.cancel();
    this.chatInputComponent()?.putLine(line.sayers, paletteLineText(line.row.text));
    this.chatInputComponent()?.sendChat(null);
  }

  /** Puts a line taken from a search with Enter in the box, with the caret after its command. */
  protected takeLine(line: PaletteLinePicked): void {
    this.pressed.set(line);
    const chat = this.chat();
    if (chat) {
      chat.take(line);
      return;
    }
    this.chatInputComponent()?.putLine(line.sayers, paletteLineText(line.row.text));
    this.chatInputComponent()?.caretAfterCommand();
  }

  /** Sends what the box submitted, as every chat box does (see `ChatSendService.send`). */
  sendChat(value: ChatOutgoing): void {
    this.chatSend.send(this.objectStore.get<ChatTab>(this.chatTabidentifier()), value);
  }
}
