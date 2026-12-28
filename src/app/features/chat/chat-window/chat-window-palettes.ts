import {
  afterNextRender,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { ActiveCharacterService } from '@axe/application/character/active-character.service';
import {
  type ChatPaletteHandle,
  ChatPaletteRegistryService,
  type PaletteLinePicked,
} from '@axe/application/chat/chat-palette-registry.service';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { clamp } from '@axe/core/util/clamp';
import { type ObservedSize, observeSize } from '@axe/core/util/observe-size';
import { GameCharacter } from '@axe/domain/character/game-character';
import { isOwnedByUser } from '@axe/domain/character/owned-characters';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { ChatInputComponent } from '@axe/features/chat/chat-input/chat-input.component';
import type { PalettesInStrip } from '@axe/features/chat/chat-palette/chat-palette-strip.component';
import { ChatPaletteStripService } from '@axe/features/chat/chat-palette/chat-palette-strip.service';
import { PaletteDesk } from '@axe/features/chat/chat-palette/palette-desk';
import { PaletteLinePicker, paletteLineText } from '@axe/features/chat/chat-palette/palette-line-picker';
import {
  BOX_BESIDE_LEAST_PX,
  BOX_BESIDE_LEAST_TOUCH_PX,
  LOG_BESIDE_GOOD_PX,
  PALETTE_BESIDE_PX,
  PALETTE_EDGE_PX,
  PALETTE_STACKED_MOST,
  palettePlaceOf,
  paletteWidthBeside,
} from '@axe/features/chat/chat-window/chat-window-layout';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';

/** What a floating frame stands wider than the content in it, in px. */
const FRAME_SIDES_PX = 18;

/** How far a window of palettes let out reaches to the left of its button and above it, in px. */
const LET_OUT_REACH = { x: 350, y: 34 };

/** What the palettes ask of the chat window they stand in. */
export interface ChatWindowPalettesHost {
  /** The window's own element, which is measured. */
  element(): HTMLElement;
  /** The kind of edge the window is docked at, or null while it floats. */
  docked(): 'column' | 'band' | null;
  /** Whether this seat may speak in the tab shown. */
  canSpeak(): boolean;
  /** The chat tab shown, by its identifier. */
  tab(): string;
  /** The identifier of whoever the window speaks as. */
  speaker(): string;
  /** The window's box, while it is drawn. */
  box(): ChatInputComponent | undefined;
  /** Turns to the tab beside the one shown; see `ChatWindowComponent.switchTabByKey`. */
  switchTabByKey(event: Event, direction: number): void;
  /** Has the window speak as a piece from here on, as choosing it from the list of speakers does. */
  speakAs(identifier: string): void;
}

/**
 * The palettes a chat window has out: which, whether they are in view and where, and how a line
 * pressed in one reaches the window's box.
 *
 * A line is said as its own piece whoever the window speaks as, so a game master goes on writing as
 * themselves while they press the lines of one piece after another. A player speaks as the piece whose
 * palette they turn to (see `PaletteDesk.voice`).
 *
 * Made where services can be injected, as a field of the window, which calls {@link follow} once it is
 * itself set up.
 */
export class ChatWindowPalettes implements PalettesInStrip {
  private readonly chatPrefs = inject(ChatPreferencesService);
  private readonly panelService = inject(PanelService);
  private readonly objectPanels = inject(ObjectPanelService);
  private readonly windows = inject(ChatPaletteRegistryService);
  private readonly dock = inject(PanelDockService);
  private readonly speakers = inject(ChatSpeakerService);
  private readonly strip = inject(ChatPaletteStripService);
  private readonly activeCharacter = inject(ActiveCharacterService);
  private readonly mobileLayout = inject(MobileLayoutService);
  private readonly viewport = inject(ViewportService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  constructor(private readonly host: ChatWindowPalettesHost) {}

  /** How large the window's content is drawn, in px, or was when it was last in front; 0 until it is measured. */
  readonly size = signal<ObservedSize>({ width: 0, height: 0 });

  /** Whether the window's content is drawn: not while it is folded, nor behind another tab of its frame. */
  private readonly inFront = signal(false);

  /** The pieces whose palettes this window has out. */
  readonly desk = new PaletteDesk();

  /** Where the window has its palettes, by the room it has; see {@link palettePlaceOf}. */
  readonly place = computed(() =>
    palettePlaceOf({
      width: this.size().width,
      docked: this.host.docked(),
      compact: this.viewport.isCompact(),
    })
  );

  /** How often the settings had been changed as the window opened, to tell a change made since. */
  private readonly timesAsOpened = untracked(this.chatPrefs.paletteShownInAll);

  /** Whether it opened beside another chat window with palettes in view. */
  private readonly besideAnother = untracked(() => this.windows.shownInChat());

  /**
   * Whether this window has its palettes out: as the last window was left at first, then by its own button,
   * and by the reader's settings, which reach every window. On a phone it opens on its log alone, and so
   * does a second window beside one with the palettes, as one opened to read another tab.
   */
  private readonly out = linkedSignal({
    source: this.chatPrefs.paletteShownInAll,
    computation: (times) =>
      untracked(() => {
        const alone = times !== this.timesAsOpened || !this.besideAnother;
        return alone && !this.viewport.isCompact() && this.chatPrefs.paletteShown();
      }),
  });

  /**
   * Whether the palettes keep their place with none to show, telling how to get one out: once the reader
   * has asked for them here or in the settings, and not as a window opens with them left out, which goes
   * without until there is one, for its log to have the room.
   */
  private readonly keepsPlace = linkedSignal({
    source: this.chatPrefs.paletteShownInAll,
    computation: (times) => times !== this.timesAsOpened,
  });

  /** Whether the palettes are in view, in a tab this seat may speak in, as there is a box to press lines into there. */
  readonly shown = computed(
    () => this.host.canSpeak() && this.out() && (this.keepsPlace() || this.desk.pieces().length > 0)
  );

  /** Whether the palettes stand in the window, rather than in the strip under the table. */
  readonly inWindow = computed(() => this.shown() && this.place() !== 'under');

  /** Whether they stand down the other side of the log, over the box for writing. */
  readonly beside = computed(() => this.shown() && this.place() === 'beside');

  /**
   * Whether the box is short of height beside or under the palettes: stacked under the log, or in a window
   * made low. Until the reader writes in it, it is folded to one row then, for the palettes to have its room.
   */
  readonly tight = computed(() => {
    const { height } = this.size();
    if (!this.shown()) return false;
    const least = this.viewport.isTouch() ? BOX_BESIDE_LEAST_TOUCH_PX : BOX_BESIDE_LEAST_PX;
    return this.place() === 'stacked' || (this.place() === 'beside' && height > 0 && height < least);
  });
  private readonly writing = linkedSignal({ source: this.tight, computation: () => false });
  readonly boxFolded = computed(() => this.tight() && !this.writing());

  /** Unfolds the box to write in it, with the caret in it. */
  unfoldBox(): void {
    this.writing.set(true);
    afterNextRender(() => this.host.box()?.focusInput(), { injector: this.injector });
  }

  /** Folds the box again once what was written in it is sent, where it is short of height. */
  foldBox(): void {
    this.writing.set(false);
  }

  /** How wide the reader has drawn the palettes beside the log, in px. */
  private readonly asked = signal(this.chatPrefs.paletteWidth() ?? PALETTE_BESIDE_PX);
  /** The share of the window the palettes stacked under the log take. */
  private readonly share = signal(this.viewport.isCompact() ? PALETTE_STACKED_MOST : 0.5);

  /** The size the palettes are drawn at beside or under the log, or null where the layout gives it. */
  readonly drawnSize = computed<{ width?: string; height?: string }>(() => {
    const place = this.place();
    if (place === 'stacked') return { height: `${this.share() * 100}%` };
    if (place !== 'beside') return {};
    const room = this.size().width;
    return { width: `${room > 0 ? paletteWidthBeside(this.asked(), room) : this.asked()}px` };
  });

  /** Whether the box keeps the room of the bar telling a `{目標値}`; see `PaletteDesk.usesTargetNumber`. */
  readonly usesTargetNumber = computed(() => this.shown() && !this.boxFolded() && this.desk.usesTargetNumber());

  /** Whether the box keeps the place of the portraits a line may bring; see `PaletteDesk.usesPortraits`. */
  readonly usesPortraits = computed(() => this.shown() && !this.boxFolded() && this.desk.usesPortraits());

  /** The line last pressed, picked out in the palette it stands in. */
  readonly pressed = signal<PaletteLinePicked | null>(null);

  /**
   * Puts a line of a piece's palette pressed into this window's box, for that piece to say, and sends
   * it from there on a second press. It goes through all that a line written in the window goes
   * through, and leaves who writes in the window and what they were writing as they were (see
   * `ChatInputComponent.putLine`).
   */
  private readonly lines = new PaletteLinePicker({
    text: () => this.host.box()?.text ?? '',
    put: (text, sayers) => this.host.box()?.putLine(sayers, text),
    send: () => this.host.box()?.sendChat(null),
  });

  /**
   * Picks out a line of a palette pressed, with the caret after its command for a figure to be added to it;
   * see {@link lines}. Not under a finger, where the caret would bring the keyboard up over the palette.
   */
  press(line: PaletteLinePicked): void {
    this.pressed.set(line);
    this.lines.press(line.row.text, line.sayers);
    this.bringBoxForward(() => {
      if (!line.byTouch) this.host.box()?.caretAfterCommand();
    });
  }

  /** Has the box seen before `then`, with the window behind another tab as one of its lines is pressed in the strip. */
  private bringBoxForward(then: () => void): void {
    if (this.inFront()) return then();
    this.panelService.bringForward();
    afterNextRender(then, { injector: this.injector });
  }

  /** Says a line of a palette at one press, from the mark at its end, with the keys left in the box. */
  say(line: PaletteLinePicked): void {
    this.pressed.set(line);
    this.lines.cancel();
    this.host.box()?.putLine(line.sayers, paletteLineText(line.row.text));
    this.host.box()?.sendChat(null);
    if (!line.byTouch) this.host.box()?.focusInput();
  }

  /** The identifier of whoever the window speaks as. */
  speaker(): string {
    return this.host.speaker();
  }

  /** Has the window go on speaking as the piece whose palette was turned to, leaving the keys where they are. */
  speakAlong(identifier: string): void {
    this.host.speakAs(identifier);
  }

  /** Has the window speak as a piece, or as this seat itself, with the keys in the box for it, but under a finger. */
  speakAs(identifier: string): void {
    this.host.speakAs(identifier);
    this.bringBoxForward(() => {
      if (!this.viewport.isTouch()) this.host.box()?.focusInput();
    });
  }

  /** Puts a line taken from a search with Enter in the box, with the caret after its command. */
  take(line: PaletteLinePicked): void {
    this.pressed.set(line);
    this.host.box()?.putLine(line.sayers, paletteLineText(line.row.text));
    this.bringBoxForward(() => this.host.box()?.caretAfterCommand());
  }

  /** The chat tab the lines are said in, which is the one shown. */
  tab(): string {
    return this.host.tab();
  }

  /** Whether lines may be said there now. */
  mayTake(): boolean {
    return this.host.canSpeak();
  }

  /** Puts a line in the box away unsent; see `ChatInputComponent.putLineAwayByKey`. */
  putLineAwayByKey(event: Event): void {
    this.host.box()?.putLineAwayByKey(event);
  }

  /** Turns to the chat tab beside the one shown, from the keys of a palette standing apart from the window. */
  switchTabByKey(event: Event, direction: number): void {
    this.host.switchTabByKey(event, direction);
  }

  /** Brings the palettes into view, or takes them out of it, from their button. */
  toggle(): void {
    if (this.shown()) this.hide();
    else this.show();
  }

  /**
   * Brings the palettes into view: under the table where the chat is docked, and beside the log where it
   * floats; on a phone, with the chat raised over the table, for the log to keep what it had. With none out
   * yet, the piece this seat is most likely to speak for is got out.
   */
  private show(were = this.shown()): void {
    if (this.desk.pieces().length === 0) this.openLikeliest();
    this.chatPrefs.setPalettesApart(false);
    if (this.mobileLayout.isActive()) this.mobileLayout.raiseChat();
    if (were) return;
    this.asksWidth = true;
    this.keepsPlace.set(true);
    this.leave(true);
  }

  /** Takes the palettes out of view. */
  hide(): void {
    if (this.mobileLayout.isActive()) this.mobileLayout.lowerChat();
    this.leave(false);
  }

  /** Has this window's palettes out or not, for the next window opened to be so as well. */
  private leave(out: boolean): void {
    this.out.set(out);
    if (!this.viewport.isCompact()) this.chatPrefs.keepPaletteShown(out);
  }

  /** Whether the palettes were asked for just now, for which the log is to stay as wide as it stands. */
  private asksWidth = false;

  /**
   * Has a floating window stand wider for the palettes beside its log for as long as they do, by whatever
   * way they came to: got out, left out as the window opens or is unfolded, or with it taken off an edge.
   * Got out by the reader, the log stays as wide as it is; by themselves, the window grows where the log
   * would be left narrow, and one wide enough stays as it was left.
   */
  private widenForPalettes(): void {
    let widened = false;
    effect(
      () => {
        const afloat = this.shown() && !this.host.docked() && !this.viewport.isCompact();
        const { width } = this.size();
        if (!afloat) {
          if (widened) this.panelService.widenRequest$.emit(null);
          widened = false;
          return;
        }
        if (widened || width === 0) return;
        widened = true;
        const more = PALETTE_BESIDE_PX + PALETTE_EDGE_PX;
        const asked = this.asksWidth || width - more < LOG_BESIDE_GOOD_PX;
        this.asksWidth = false;
        if (asked) this.panelService.widenRequest$.emit(width + FRAME_SIDES_PX + more);
      },
      { injector: this.injector }
    );
  }

  /**
   * Gets out the palette this seat is most likely to say a line of: of whoever the window speaks as, or
   * another window does, else the piece the player's tools act for, else its own first piece, one on the table before others.
   */
  private openLikeliest(): void {
    const likely = [this.host.speaker(), this.speakers.current()?.identifier, this.activeCharacter.identifier()];
    if (likely.some((identifier) => identifier && this.desk.open(identifier))) return;
    const own = this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .filter((piece) => isOwnedByUser(piece, PeerCursor.myCursor.userId));
    const first = own.find((piece) => piece.location.name === 'table') ?? own[0];
    if (first) this.desk.open(first.identifier);
  }

  /**
   * Lets the palettes out into a window of their own, which goes on with them, and gives the log its room
   * back. It opens where they were, by the button that let them out, clear of the log.
   */
  letOut(event: Event): void {
    const piece = this.desk.current();
    if (!piece) return;
    const button = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.hide();
    this.chatPrefs.setPalettesApart(true);
    const place = { at: { x: button.right, y: button.top }, offset: LET_OUT_REACH };
    this.objectPanels.openChatPalette(piece, place, undefined, this.desk.state());
  }

  /** This window as the bars and menus that get a palette out know it. */
  private readonly handle: ChatPaletteHandle = {
    kind: 'chat',
    openPalette: (identifier) => {
      const were = this.shown();
      if (!this.desk.open(identifier)) return false;
      this.show(were);
      return true;
    },
    showsPalette: (identifier) => this.shown() && this.desk.current()?.identifier === identifier,
    goesAlong: () => this.shown(),
    putPaletteAway: () => this.hide(),
    bringForward: () => this.panelService.bringForward(),
    takeOver: (state) => {
      const were = this.shown();
      this.desk.takeOver(state);
      this.show(were);
    },
    lines: this,
  };

  /** Moves the edge between the log and the palettes with the pointer, or by a step with the arrow keys. */
  dragEdge(event: PointerEvent): void {
    const edge = event.currentTarget as HTMLElement;
    event.preventDefault();
    edge.setPointerCapture(event.pointerId);
    const stacked = this.place() === 'stacked';
    const start = stacked ? event.clientY : event.clientX;
    const from = this.edgeFrom();
    const move = (moved: PointerEvent) => this.moveEdge(from, start - (stacked ? moved.clientY : moved.clientX));
    const done = () => {
      edge.removeEventListener('pointermove', move);
      this.keepEdge();
    };
    edge.addEventListener('pointermove', move);
    edge.addEventListener('pointerup', done, { once: true });
    edge.addEventListener('pointercancel', done, { once: true });
  }

  stepEdge(event: Event, direction: number): void {
    event.preventDefault();
    event.stopPropagation();
    this.moveEdge(this.edgeFrom(), direction * 24);
    this.keepEdge();
  }

  /** How large the palettes are drawn now, in px along the way their edge moves. */
  private edgeFrom(): number {
    const pane = this.host.element().querySelector<HTMLElement>('chat-palette-pane');
    return (this.place() === 'stacked' ? pane?.offsetHeight : pane?.offsetWidth) ?? PALETTE_BESIDE_PX;
  }

  private moveEdge(from: number, by: number): void {
    const { width } = this.size();
    if (this.place() === 'stacked') {
      const pane = this.host.element().querySelector<HTMLElement>('chat-palette-pane');
      const room = pane?.parentElement?.offsetHeight ?? 0;
      if (room > 0) this.share.set(clamp((from + by) / room, 0.25, PALETTE_STACKED_MOST));
    } else if (width > 0) {
      this.asked.set(paletteWidthBeside(from + by, width));
    }
  }

  private keepEdge(): void {
    if (this.place() === 'beside') this.chatPrefs.setPaletteWidth(this.asked());
  }

  /**
   * Whether the window is there to say lines from: not while it is folded, nor its column put away. Behind
   * another tab of its column it is, for a line to be said with the order of turns in front.
   */
  private readonly atHand = computed(() => {
    const side = this.panelService.dockedAt();
    return !this.panelService.folded() && !(side && this.dock.isStowed(side));
  });

  /** Notes the window as the one used last, for the next palette got out from elsewhere to come here. */
  use(): void {
    this.windows.use(this.handle);
  }

  /** Follows the room the window has, and tells the bars and menus that get a palette out of the window while it stands. */
  follow(): void {
    const stop = observeSize(this.host.element(), (size) => {
      const drawn = size.width > 0 && size.height > 0;
      if (drawn) this.size.set(size);
      this.inFront.set(drawn);
    });
    const left = this.besideAnother ? null : this.windows.takeLeft();
    if (left) this.desk.takeOver(left);
    this.windows.register(this.handle);
    this.destroyRef.onDestroy(() => {
      stop();
      if (this.keepsPlace()) this.windows.leave(this.desk.state());
      this.lines.cancel();
      this.windows.unregister(this.handle);
      this.strip.leave(this);
    });
    effect(
      () => {
        const under = this.shown() && this.place() === 'under' && this.atHand();
        // Asked for as the window comes to the front, over another chat of its column that has the strip.
        if (!under) untracked(() => this.strip.leave(this));
        else if (this.inFront()) untracked(() => this.strip.show(this));
      },
      { injector: this.injector }
    );
    this.widenForPalettes();
    // Left out as the window opens, they are of whoever is likeliest to be spoken for, once there is one.
    effect(
      () => {
        if (this.shown()) this.keepsPlace.set(true);
        else if (this.out() && !this.keepsPlace()) untracked(() => this.openLikeliest());
        this.objectChange.collectionOf(GameCharacter.aliasName)();
      },
      { injector: this.injector }
    );
    effect(
      () => {
        const voice = this.out() ? this.desk.voice() : null;
        if (voice && untracked(this.host.speaker) !== voice) untracked(() => this.host.speakAs(voice));
      },
      { injector: this.injector }
    );
  }
}
