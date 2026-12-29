import { computed, Injectable, signal } from '@angular/core';
import type { PaletteRow } from '@axe/domain/chat/palette-rows';

/** The palettes a window had out, as another window goes on with them. */
export interface ChatPaletteState {
  readonly pieces: readonly string[];
  readonly turnedTo: string;
  /** The crowds a line is said as every one of, by what they are called. */
  readonly saidByAll: readonly string[];
  /** The piece a game master speaks as by its palette being turned to; none while they speak as anyone else. */
  readonly spokenAs?: string;
  /** Whether the window had a box of its own beside that of the chat; not told by one that is a chat itself. */
  readonly ownBox?: boolean;
  /** What is being written in that box, with the tab it is for and whom to, for the same window moved elsewhere alone. */
  readonly writing?: PaletteBoxWriting;
}

/** What is being written in the box of a window of palettes, the chat tab it is to be said in, and whom to. */
export interface PaletteBoxWriting {
  readonly text: string;
  readonly tab: string;
  /** Those whispered to, as `writeRecipients` writes them; empty for everyone. */
  readonly sendTo: string;
}

/** A line of a palette picked out, and the pieces it is said as: the one whose palette it is, or a crowd of its kind. */
export interface PaletteLinePicked {
  readonly sayers: readonly string[];
  readonly row: PaletteRow;
  /** Whether a finger pressed it, which leaves the caret out of the box, as it would bring the keyboard up. */
  readonly byTouch?: boolean;
}

/** What the lines of a palette drawn apart from the box they are said from are handed to. */
export interface PaletteLineTaker {
  /** Puts a line pressed in the box, and sends it from there on a second press. */
  press(line: PaletteLinePicked): void;
  /** Says a line at one press. */
  say(line: PaletteLinePicked): void;
  /** Puts a line taken by key in the box, with the caret in it. */
  take(line: PaletteLinePicked): void;
  /** The chat tab the lines are said in, by its identifier. */
  tab(): string;
  /** The identifier of whoever speaks there: a piece, or this seat's own cursor. */
  speaker(): string;
  /** Has it speak as a piece, or as this seat itself. */
  speakAs(identifier: string): void;
  /** Has it speak as a piece turned to, without asking for its box to be written in. */
  speakAlong(identifier: string): void;
  /** Whether lines may be said there now: whether this seat may speak in that tab. */
  mayTake(): boolean;
  /** Puts a line in the box away unsent, as Escape asks for wherever the keys are. */
  putLineAwayByKey(event: Event): void;
  /** Turns to the chat tab beside the one shown, as Ctrl and an arrow ask for wherever the keys are. */
  switchTabByKey(event: Event, direction: number): void;
}

/** A window that shows chat palettes, as the bars and menus that get one out know it. */
export interface ChatPaletteHandle {
  /** A chat window, a window of palettes let out of it, or novel mode. */
  readonly kind: 'chat' | 'palette' | 'novel';
  /** Gets the palette of a piece out in the window. False where this seat may not have it. */
  openPalette(identifier: string): boolean;
  /** Whether the palette of a piece is out in the window, and in view. */
  showsPalette(identifier: string): boolean;
  /**
   * Whether the window goes along with a piece chosen elsewhere to act with: one with palettes in view
   * turns to its palette, and novel mode speaks as it.
   */
  goesAlong(): boolean;
  /** Goes along with a piece chosen elsewhere, where that is less than getting its palette out. */
  goAlong?(identifier: string): void;
  /** Takes the palettes out of view. */
  putPaletteAway(): void;
  /** Brings the window in front of the others. */
  bringForward(): void;
  /** Goes on with the palettes another window had out; only a chat window takes any. */
  takeOver?(state: ChatPaletteState): void;
  /** Takes the lines of palettes let out of it, for its own box to say; only a chat window does. */
  readonly lines?: PaletteLineTaker;
}

/**
 * The windows open that show chat palettes, the one used last first, for whatever gets the palette of
 * a piece out from elsewhere, as the bar of NPCs does, to have it come where the reader is.
 */
@Injectable({ providedIn: 'root' })
export class ChatPaletteRegistryService {
  /** The windows open, the one used last at the end. */
  private readonly handles = signal<readonly ChatPaletteHandle[]>([]);

  /** The window used last, or null while none is open. */
  readonly active = computed<ChatPaletteHandle | null>(() => this.handles().at(-1) ?? null);

  /** The chat window used last, or null while none is open. */
  readonly chat = computed<ChatPaletteHandle | null>(
    () =>
      this.handles()
        .filter((handle) => handle.kind === 'chat')
        .at(-1) ?? null
  );

  /** The window of palettes let out of the chat used last, or null while none is open. */
  readonly apart = computed<ChatPaletteHandle | null>(
    () =>
      this.handles()
        .filter((handle) => handle.kind === 'palette')
        .at(-1) ?? null
  );

  /** Another window of palettes let out of the chat besides one, the one used last, or null for none. */
  beside(handle: ChatPaletteHandle): ChatPaletteHandle | null {
    return (
      this.handles()
        .filter((one) => one.kind === 'palette' && one !== handle)
        .at(-1) ?? null
    );
  }

  /** The window used last of those that go along with a piece chosen elsewhere, or null for none. */
  readonly goingAlong = computed<ChatPaletteHandle | null>(
    () =>
      this.handles()
        .filter((handle) => handle.goesAlong())
        .at(-1) ?? null
  );

  /** The window the palette of a piece is in view in, the one used last before others, or null for none. */
  showing(identifier: string): ChatPaletteHandle | null {
    return (
      this.handles()
        .filter((handle) => handle.showsPalette(identifier))
        .at(-1) ?? null
    );
  }

  /** Whether a chat window stands with palettes in view. */
  shownInChat(): boolean {
    return this.handles().some((handle) => handle.kind === 'chat' && handle.goesAlong());
  }

  /** What the chat window closed last had out, until a chat window goes on with it. */
  private left: ChatPaletteState | null = null;

  /**
   * Keeps what a chat window had out as it closes, for the next one opened to go on with, for as long as
   * the page is open: closing the chat, or sending it to a window of its own, puts no palette away.
   */
  leave(state: ChatPaletteState): void {
    this.left = state.pieces.length > 0 ? state : null;
  }

  /** Hands over what the chat window closed last had out, once; null where there is none. */
  takeLeft(): ChatPaletteState | null {
    const left = this.left;
    this.left = null;
    return left;
  }

  /** Records a window that has opened, as the one used last. */
  register(handle: ChatPaletteHandle): void {
    this.handles.update((handles) => [...handles.filter((other) => other !== handle), handle]);
  }

  /** Notes a window as the one used last, as the reader presses in it or takes it up by key. */
  use(handle: ChatPaletteHandle): void {
    if (this.active() !== handle && this.handles().includes(handle)) this.register(handle);
  }

  /** Forgets a window that has closed; the one used before it is then the one used last. */
  unregister(handle: ChatPaletteHandle): void {
    this.handles.update((handles) => handles.filter((other) => other !== handle));
  }
}
