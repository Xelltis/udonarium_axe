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
import {
  ChatPalettePaneComponent,
  type PaletteLinePicked,
} from '@axe/features/chat/chat-palette/chat-palette-pane.component';
import { PaletteDesk } from '@axe/features/chat/chat-palette/palette-desk';
import { PaletteLinePicker, paletteLineText } from '@axe/features/chat/chat-palette/palette-line-picker';
import { ChatSendService } from '@axe/features/chat/chat-send.service';
import { ChatTabStripComponent } from '@axe/features/chat/chat-tab-strip/chat-tab-strip.component';
import { injectPanelBodyFit } from '@axe/ui/components/ui-panel/panel-body';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The palettes let out of the chat into a window of their own, with a box, a tab and a listener of its
 * own to say their lines in: for a palette kept away from the log, or said into another tab than the
 * one being read.
 *
 * The pane of palettes, the box and the way a line is sent are the chat window's own parts, so a line
 * comes out the same from either.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-palette',
  templateUrl: './chat-palette.component.html',
  host: {
    class: 'flex h-full min-h-0 flex-col',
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

  private readonly pane = viewChild.required(ChatPalettePaneComponent);
  readonly chatInputComponent = viewChild.required<ChatInputComponent>('chatInput');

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
    if (this.desk.open(identifier)) this.sendFrom.set(identifier);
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
    text: () => this.chatInputComponent().text,
    put: (text, owner) => this.chatInputComponent().putLine(owner, text),
    send: () => this.chatInputComponent().sendChat(null),
  });

  /** This window as the bars and menus that get a palette out know it. */
  protected readonly handle: ChatPaletteHandle = {
    kind: 'palette',
    openPalette: (identifier) => this.desk.open(identifier),
    showsPalette: (identifier) =>
      this.pane()
        .shown()
        .some((piece) => piece.identifier === identifier),
    goesAlong: () => true,
    putPaletteAway: () => this.panelService.close(),
    bringForward: () => this.panelService.bringForward(),
  };

  constructor() {
    this.registry.register(this.handle);
    this.destroyRef.onDestroy(() => {
      this.registry.unregister(this.handle);
      this.linePicker.cancel();
      this.told?.(this.desk.state());
    });
    // The title names the pieces as this seat is told them, so it follows them and the seat's role.
    effect(() => {
      const pieces = this.desk.pieces();
      const current = this.desk.current();
      if (current) this.objectChange.versionOf(current.identifier)();
      this.objectChange.trackMyCursor();
      untracked(() => {
        this.panelService.title = this.titleOf(current, pieces.length);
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

  private titleOf(current: GameCharacter | null, count: number): string {
    if (!current) return this.t('feature.chat.palette.panelTitle');
    const name = this.names.shown(current);
    return count > 1
      ? this.t('feature.chat.palette.panelTitleMany', { name, count: count - 1 })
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
    if (editsTextInPlace(event.target)) return;
    event.preventDefault();
    const next = tabBeside(this.visibleChatTabs(), this.chatTabidentifier(), direction);
    if (next) this.pickTab(next.identifier);
  }

  /** Escape anywhere in the window puts a piece's line in its box away; see `ChatInputComponent.putLineAwayByKey`. */
  protected putLineAwayByKey(event: Event): void {
    this.chatInputComponent().putLineAwayByKey(event);
  }

  /** Picks out a line pressed and puts it in the box, sending it on a second press. */
  protected pressLine(line: PaletteLinePicked): void {
    this.pressed.set(line);
    this.linePicker.press(line.row.text, line.piece.identifier);
  }

  /** Puts a line taken from a search with Enter in the box, with the caret after it. */
  protected takeLine(line: PaletteLinePicked): void {
    this.pressed.set(line);
    this.chatInputComponent().putLine(line.piece.identifier, paletteLineText(line.row.text));
    this.chatInputComponent().focusInput();
  }

  /** Sends what the box submitted, as every chat box does (see `ChatSendService.send`). */
  sendChat(value: ChatOutgoing): void {
    this.chatSend.send(this.objectStore.get<ChatTab>(this.chatTabidentifier()), value);
  }
}
