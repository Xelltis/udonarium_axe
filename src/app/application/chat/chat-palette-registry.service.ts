import { computed, Injectable, signal } from '@angular/core';

/** The palettes a window had out, as another window goes on with them. */
export interface ChatPaletteState {
  readonly pieces: readonly string[];
  readonly turnedTo: string;
  readonly sideBySide: boolean;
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
  /** Takes the palettes out of view. */
  putPaletteAway(): void;
  /** Brings the window in front of the others. */
  bringForward(): void;
  /** Goes on with the palettes another window had out; only a chat window takes any. */
  takeOver?(state: ChatPaletteState): void;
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
