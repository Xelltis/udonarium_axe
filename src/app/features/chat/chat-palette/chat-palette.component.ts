import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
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
  type PaletteLinePicked,
  type PaletteLineTaker,
} from '@axe/application/chat/chat-palette-registry.service';
import { VisibleChatTabsService } from '@axe/application/chat/visible-chat-tabs.service';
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
import { ChatComposeService } from '@axe/features/chat/chat-compose.service';
import { ChatInputComponent } from '@axe/features/chat/chat-input/chat-input.component';
import { editsTextInPlace } from '@axe/features/chat/chat-input/chat-input-helpers';
import { ChatPalettePaneComponent } from '@axe/features/chat/chat-palette/chat-palette-pane.component';
import { PaletteDesk, type PaletteOut } from '@axe/features/chat/chat-palette/palette-desk';
import { PaletteLinePicker, paletteLineText } from '@axe/features/chat/chat-palette/palette-line-picker';
import { ChatSendService } from '@axe/features/chat/chat-send.service';
import { ChatTabStripComponent } from '@axe/features/chat/chat-tab-strip/chat-tab-strip.component';
import { injectPanelBodyFit } from '@axe/ui/components/ui-panel/panel-body';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The palettes let out of the chat into a window of their own, to stand wherever the reader has room for
 * them. The lines pressed in it go into the box of the chat window in use, so that there is one box to
 * write in, one speaker and one tab however many windows stand open.
 *
 * With no chat window open, or none this seat may speak in now, it has a box, a tab and a listener of its
 * own, the chat window's own parts, for the lines to be said all the same.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-palette',
  templateUrl: './chat-palette.component.html',
  host: {
    class: 'flex h-full min-h-0 flex-col outline-none',
    tabindex: '-1',
    '(keydown.control.arrowleft)': 'switchTabByKey($event, -1)',
    '(keydown.control.arrowright)': 'switchTabByKey($event, 1)',
    '(keydown.escape)': 'putLineAwayByKey($event)',
    '(pointerdown)': 'registry.use(handle)',
    '(focusin)': 'registry.use(handle)',
  },
  imports: [ChatInputComponent, ChatPalettePaneComponent, ChatTabStripComponent, TranslocoModule],
  // One of these to a window, so its input answers what was asked of it and nobody else's.
  providers: [ChatComposeService],
})
export class ChatPaletteComponent {
  protected readonly isCompact = inject(ViewportService).isCompact;
  protected readonly bodyFit = injectPanelBodyFit();
  protected readonly registry = inject(ChatPaletteRegistryService);
  private readonly names = inject(PieceNameService);
  private readonly chatMessageService = inject(ChatMessageService);
  private readonly panelService = inject(PanelService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly chatSend = inject(ChatSendService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly t = inject(TRANSLATE_FN);

  /** The window's own box, drawn while no chat window takes its lines. */
  readonly chatInputComponent = viewChild<ChatInputComponent>('chatInput');

  /** What the lines are handed to: the chat window used last, while this seat may speak in its tab; null for none. */
  protected readonly chat = computed<PaletteLineTaker | null>(() => {
    const lines = this.registry.chat()?.lines;
    return lines?.mayTake() ? lines : null;
  });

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
    effect(() => {
      const voice = this.desk.voice();
      const chat = voice ? this.chat() : null;
      if (voice) untracked(() => chat?.speakAs(voice));
    });
    this.destroyRef.onDestroy(() => {
      this.registry.unregister(this.handle);
      this.linePicker.cancel();
      this.told?.(this.desk.state());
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
      else this.panelService.close();
    }, this.destroyRef);
  }

  /** Closes the window with the last palette put away from it, as an empty one is of no use. */
  protected close(): void {
    this.panelService.close();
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

  /** Goes on with the palettes a chat window had out, let out into this one. */
  takeOver(state: ChatPaletteState): void {
    this.desk.takeOver(state);
  }

  private told: ((state: ChatPaletteState) => void) | null = null;

  /** Has what this window holds told as it goes, for the window that takes its place to go on with. */
  keep(told: (state: ChatPaletteState) => void): void {
    this.told = told;
  }

  /** Whether a chat window stands open, for the palettes to go back into. */
  protected readonly mayGoBack = computed(() => this.registry.chat() !== null);

  /** Hands the palettes back to the chat window in use, and goes. */
  protected goBackToChat(): void {
    const chat = this.registry.chat();
    if (!chat?.takeOver) return;
    chat.takeOver(this.desk.state());
    chat.bringForward();
    this.panelService.close();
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
