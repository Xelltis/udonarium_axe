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
} from '@axe/application/chat/chat-palette-registry.service';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { clamp } from '@axe/core/util/clamp';
import { type ObservedSize, observeSize } from '@axe/core/util/observe-size';
import { GameCharacter } from '@axe/domain/character/game-character';
import { isOwnedByUser } from '@axe/domain/character/owned-characters';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { ChatInputComponent } from '@axe/features/chat/chat-input/chat-input.component';
import type {
  ChatPalettePaneComponent,
  PaletteLinePicked,
} from '@axe/features/chat/chat-palette/chat-palette-pane.component';
import { PALETTE_COLUMN_LEAST_PX, PaletteDesk } from '@axe/features/chat/chat-palette/palette-desk';
import { PaletteLinePicker, paletteLineText } from '@axe/features/chat/chat-palette/palette-line-picker';
import {
  LOG_BESIDE_LEAST_PX,
  PALETTE_BESIDE_PX,
  type PalettePlace,
  palettePlaceOf,
  paletteWidthBeside,
} from '@axe/features/chat/chat-window/chat-window-layout';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';

/** What a floating frame stands wider than the content in it, in px. */
const FRAME_SIDES_PX = 18;

/** What the palettes ask of the chat window they stand in. */
export interface ChatWindowPalettesHost {
  /** The window's own element, which is measured. */
  element(): HTMLElement;
  /** The kind of edge the window is docked at, or null while it floats. */
  docked(): 'column' | 'band' | null;
  /** Whether it is laid out as a floating window made low is. */
  low(): boolean;
  /** Whether this seat may speak in the tab shown. */
  canSpeak(): boolean;
  /** The identifier of whoever the window speaks as. */
  speaker(): string;
  /** The window's box, while it is drawn. */
  box(): ChatInputComponent | undefined;
  /** The pane the palettes are drawn in, while they are. */
  pane(): ChatPalettePaneComponent | undefined;
}

/**
 * The palettes a chat window has out: which, whether they are in view and where, and how a line
 * pressed in one reaches the window's box.
 *
 * Whose palettes are out is apart from whom the window speaks as. A line is said as its own piece, so
 * a game master goes on writing as themselves while they press the lines of one piece after another.
 *
 * Made where services can be injected, as a field of the window, which calls {@link follow} once it is
 * itself set up.
 */
export class ChatWindowPalettes {
  private readonly chatPrefs = inject(ChatPreferencesService);
  private readonly panelService = inject(PanelService);
  private readonly objectPanels = inject(ObjectPanelService);
  private readonly windows = inject(ChatPaletteRegistryService);
  private readonly activeCharacter = inject(ActiveCharacterService);
  private readonly mobileLayout = inject(MobileLayoutService);
  private readonly viewport = inject(ViewportService);
  private readonly objectStore = inject(ObjectStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  constructor(private readonly host: ChatWindowPalettesHost) {}

  /** How large the window's content is drawn, in px; 0 until it is measured. */
  private readonly size = signal<ObservedSize>({ width: 0, height: 0 });

  /** The pieces whose palettes this window has out. */
  readonly desk = new PaletteDesk();

  /** Where the window has its palettes, by the room it has; see {@link palettePlaceOf}. */
  readonly place = computed(() =>
    palettePlaceOf({
      ...this.size(),
      docked: this.host.docked(),
      low: this.host.low(),
      compact: this.viewport.isCompact(),
    })
  );

  /**
   * Whether this window has its palettes out where it has the room: as the last window was left at first,
   * then by its own button, and by the reader's settings, which reach every window.
   */
  private readonly out = linkedSignal({
    source: this.chatPrefs.paletteShownInAll,
    computation: () => untracked(this.chatPrefs.paletteShown),
  });

  /**
   * Whether the palettes stand in the log's place where there is room for one of the two. A window made
   * so small goes on with the palettes it showed; one opened so small opens on its log.
   */
  private readonly swappedIn = linkedSignal<{ place: PalettePlace; measured: boolean }, boolean>({
    source: () => ({ place: this.place(), measured: this.size().width > 0 }),
    equal: (a, b) => a === b,
    computation: ({ place }, previous) => {
      if (place !== 'swapped') return false;
      if (previous?.source.place === 'swapped') return previous.value;
      return previous?.source.measured === true && untracked(this.out);
    },
  });

  /** Whether the palettes are in view, in a tab this seat may speak in, as there is a box to press lines into there. */
  readonly shown = computed(() => {
    // Read whatever the place is, for it to know what the window showed before it was made small.
    const swappedIn = this.swappedIn();
    return this.host.canSpeak() && (this.place() === 'swapped' ? swappedIn : this.out());
  });

  /**
   * The pieces whose faces the box offers to speak as: of the palettes in view, or of the one turned to
   * alone where the window is too narrow for a row of them.
   */
  readonly faces = computed<readonly GameCharacter[]>(() => {
    if (!this.shown()) return [];
    const current = this.desk.current();
    return this.place() === 'swapped' ? (current ? [current] : []) : this.desk.pieces();
  });

  /** Whether the palettes stand in the log's place just now. */
  readonly inLogsPlace = computed(() => this.place() === 'swapped' && this.shown());

  /**
   * Whether the reader writes in the box while palettes stand in the log's place. Until they do the
   * box is folded to one row, for the palettes to have its room.
   */
  private readonly writing = linkedSignal({ source: this.inLogsPlace, computation: () => false });
  readonly boxFolded = computed(() => this.inLogsPlace() && !this.writing());

  /** Unfolds the box to write in it, with the caret in it. */
  unfoldBox(): void {
    this.writing.set(true);
    afterNextRender(() => this.host.box()?.focusInput(), { injector: this.injector });
  }

  /** Folds the box again once what was written in it is sent, where palettes stand in the log's place. */
  foldBox(): void {
    this.writing.set(false);
  }

  /** Whether the text of a palette is being written, which then has the log's place as well. */
  readonly editing = computed(() => this.shown() && this.desk.written() !== null);

  /** Whether the palettes keep the log out of view: in its place, or being written with its room. */
  readonly hidesLog = computed(() => this.inLogsPlace() || (this.editing() && this.place() !== 'own'));

  /**
   * Brings the log back into view where the palettes keep it out, for whatever is about to be shown in
   * it. A palette being written goes on being so, in the room it has beside the log.
   */
  showLog(): void {
    if (this.inLogsPlace()) this.hide();
    else if (this.hidesLog()) this.desk.written.set(null);
  }

  /** How wide the reader has drawn the palettes beside the log, in px. */
  private readonly asked = signal(this.chatPrefs.paletteWidth() ?? PALETTE_BESIDE_PX);
  /** The share of the column the palettes under the log take. */
  private readonly share = signal(0.46);

  /** The size the palettes are drawn at beside or under the log, or null where the layout gives it. */
  readonly drawnSize = computed<{ width?: string; height?: string }>(() => {
    if (this.editing()) return {};
    const place = this.place();
    if (place === 'stacked') return { height: `${this.share() * 100}%` };
    if (place !== 'beside') return {};
    const room = this.size().width;
    const { pieces, sideBySide } = this.desk;
    const asked = sideBySide() ? Math.max(this.asked(), pieces().length * PALETTE_COLUMN_LEAST_PX) : this.asked();
    return { width: `${room > 0 ? paletteWidthBeside(asked, room) : asked}px` };
  });

  /** Whether the box keeps the room of the bar telling a `{目標値}`; see `PaletteDesk.usesTargetNumber`. */
  readonly usesTargetNumber = computed(() => this.shown() && !this.boxFolded() && this.desk.usesTargetNumber());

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
    put: (text, owner) => this.host.box()?.putLine(owner, text),
    send: () => this.host.box()?.sendChat(null),
  });

  /** Picks out a line of a palette pressed; see {@link lines}. */
  press(line: PaletteLinePicked): void {
    this.pressed.set(line);
    this.lines.press(line.row.text, line.piece.identifier);
  }

  /** Puts a line taken from a search with Enter in the box, with the caret after it. */
  take(line: PaletteLinePicked): void {
    this.pressed.set(line);
    this.host.box()?.putLine(line.piece.identifier, paletteLineText(line.row.text));
    if (this.boxFolded()) this.unfoldBox();
    else this.host.box()?.focusInput();
  }

  /** Brings the palettes into view, or takes them out of it, from their button. */
  toggle(): void {
    if (this.shown()) this.hide();
    else this.show();
  }

  /**
   * Brings the palettes into view: in the log's place where there is room for one, on a phone with the
   * chat raised over the table for them to show as much as they can; else beside it, the
   * window growing by their width where the screen has it. With none out yet, the piece this seat is
   * most likely to speak for is got out.
   */
  private show(): void {
    const place = this.place();
    if (this.desk.pieces().length === 0) this.openLikeliest();
    this.chatPrefs.setPalettesApart(false);
    if (place === 'swapped') {
      this.swappedIn.set(true);
      if (this.mobileLayout.isActive()) this.mobileLayout.raiseChat();
      return;
    }
    if (this.out()) return;
    this.leave(true);
    if (place === 'beside') this.askRoom(PALETTE_BESIDE_PX);
  }

  /** Takes the palettes out of view, and gives back the width the window grew by for them. */
  private hide(): void {
    if (this.place() === 'swapped') {
      this.swappedIn.set(false);
      return;
    }
    this.leave(false);
    this.panelService.widenRequest$.emit(null);
  }

  /** Has this window's palettes out or not, for the next window opened to be so as well. */
  private leave(out: boolean): void {
    this.out.set(out);
    this.chatPrefs.keepPaletteShown(out);
  }

  /** Asks the frame to stand wider by so many px than its content is, where it floats and was measured. */
  private askRoom(more: number): void {
    const { width } = this.size();
    if (width > 0 && !this.host.docked()) this.panelService.widenRequest$.emit(width + FRAME_SIDES_PX + more);
  }

  /** Grows the window for palettes set side by side, as many as are out up to three. */
  makeRoomFor(sideBySide: boolean): void {
    if (!sideBySide || this.place() !== 'beside') return;
    const columns = Math.min(3, this.desk.pieces().length) * PALETTE_COLUMN_LEAST_PX;
    const short = LOG_BESIDE_LEAST_PX + columns - this.size().width;
    if (short > 0) this.askRoom(short);
  }

  /**
   * Gets out the palette this seat is most likely to say a line of: of whoever the window speaks as,
   * else the piece the player's tools act for, else its own first piece, one on the table before others.
   */
  private openLikeliest(): void {
    const acting = this.activeCharacter.identifier();
    if (this.desk.open(this.host.speaker()) || (acting !== null && this.desk.open(acting))) return;
    const own = this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .filter((piece) => isOwnedByUser(piece, PeerCursor.myCursor.userId));
    const first = own.find((piece) => piece.location.name === 'table') ?? own[0];
    if (first) this.desk.open(first.identifier);
  }

  /** Lets the palettes out into a window of their own, which goes on with them, and gives the log its room back. */
  letOut(): void {
    const piece = this.desk.current();
    if (!piece) return;
    this.hide();
    this.chatPrefs.setPalettesApart(true);
    this.objectPanels.openChatPalette(piece, {}, undefined, this.desk.state());
  }

  /** This window as the bars and menus that get a palette out know it. */
  private readonly handle: ChatPaletteHandle = {
    kind: 'chat',
    openPalette: (identifier) => {
      if (!this.desk.open(identifier)) return false;
      this.show();
      return true;
    },
    showsPalette: (identifier) =>
      this.shown() && (this.host.pane()?.shown() ?? []).some((piece) => piece.identifier === identifier),
    goesAlong: () => this.shown(),
    putPaletteAway: () => this.hide(),
    bringForward: () => this.panelService.bringForward(),
    takeOver: (state) => {
      this.desk.takeOver(state);
      this.show();
    },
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
      if (room > 0) this.share.set(clamp((from + by) / room, 0.25, 0.75));
    } else if (width > 0) {
      this.asked.set(paletteWidthBeside(from + by, width));
    }
  }

  private keepEdge(): void {
    if (this.place() === 'beside') this.chatPrefs.setPaletteWidth(this.asked());
  }

  /** Notes the window as the one used last, for the next palette got out from elsewhere to come here. */
  use(): void {
    this.windows.use(this.handle);
  }

  /** Follows the room the window has, and tells the bars and menus that get a palette out of the window while it stands. */
  follow(): void {
    const stop = observeSize(this.host.element(), (size) => this.size.set(size));
    this.windows.register(this.handle);
    this.destroyRef.onDestroy(() => {
      stop();
      this.lines.cancel();
      this.windows.unregister(this.handle);
    });
    let wasOut = false;
    effect(
      () => {
        const out = this.inLogsPlace();
        if (wasOut && !out) untracked(() => this.mobileLayout.lowerChat());
        wasOut = out;
      },
      { injector: this.injector }
    );
    // A palette out of view is no longer being written: what was written in it went into it as it went.
    effect(
      () => {
        if (!this.shown()) untracked(() => this.desk.written.set(null));
      },
      { injector: this.injector }
    );
    // Shown as the window opens, as this reader left them, they are of whoever is likeliest to be spoken for.
    effect(
      () => {
        if (this.shown() && untracked(this.desk.pieces).length === 0) untracked(() => this.openLikeliest());
      },
      { injector: this.injector }
    );
  }
}
