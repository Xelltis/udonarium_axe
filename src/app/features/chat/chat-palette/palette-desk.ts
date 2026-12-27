import { computed, inject, linkedSignal, signal } from '@angular/core';
import type { ChatPaletteState } from '@axe/application/chat/chat-palette-registry.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { paletteRowsOf } from '@axe/domain/chat/palette-rows';
import { holdsTargetNumber } from '@axe/domain/chat/target-number';

/**
 * The pieces whose palettes a window has out, the one it is turned to, and whether they stand side by
 * side: a game master moves many, and turns from one to the next without choosing who speaks.
 *
 * Whose palettes are out is this window's alone and lasts as long as it does. A piece this seat may no
 * longer see into, or speak as, is off the desk for as long as that holds.
 *
 * Made where services can be injected, as a field of the window it belongs to.
 */
export class PaletteDesk {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly disclosure = inject(DisclosureService);
  private readonly speakers = inject(ChatSpeakerService);
  private readonly concealment = inject(ConcealmentService);

  private readonly held = signal<readonly string[]>([]);
  private readonly turnedTo = signal('');

  /**
   * The piece whose palette's text is being written, by its identifier, which has the room of the others
   * meanwhile; null while none is, and once the piece is off the desk.
   */
  readonly written = linkedSignal<readonly GameCharacter[], string | null>({
    source: () => this.pieces(),
    computation: (pieces, previous) =>
      previous && pieces.some((piece) => piece.identifier === previous.value) ? previous.value : null,
  });

  /** Whether the palettes stand side by side, as many as the window has the width for. */
  readonly sideBySide = signal(false);

  /** Whether this seat may have the palette of a piece out: one it knows of, may see into and may speak as. */
  mayOpen(piece: GameCharacter): boolean {
    return (
      this.concealment.isKnownHere(piece) &&
      this.disclosure.canView(piece) &&
      this.speakers.maySpeakAs(piece.identifier)
    );
  }

  /** The pieces whose palettes are out, in the order they were. */
  readonly pieces = computed<GameCharacter[]>(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    this.objectChange.trackMyCursor();
    return this.held().flatMap((identifier) => {
      this.objectChange.fieldsVersionOf(identifier)();
      const piece = this.objectStore.get(identifier);
      return piece instanceof GameCharacter && this.mayOpen(piece) ? [piece] : [];
    });
  });

  /** The piece turned to, or null while no palette is out. */
  readonly current = computed<GameCharacter | null>(() => {
    const pieces = this.pieces();
    return pieces.find((piece) => piece.identifier === this.turnedTo()) ?? pieces[0] ?? null;
  });

  /**
   * Whether a line of the palettes out, a variable among them, holds a `{目標値}`: the window's box keeps
   * the room of the bar telling what it comes to for as long as one does, so that a line pressed moves
   * no other under the pointer.
   */
  readonly usesTargetNumber = computed(() =>
    this.pieces().some((piece) => {
      const palette = piece.chatPalette;
      if (!palette) return false;
      this.objectChange.versionOf(palette.identifier)();
      return paletteRowsOf(palette.getPalette()).some(
        (row) => (row.kind === 'command' || row.kind === 'variable') && holdsTargetNumber(row.text)
      );
    })
  );

  /** Whether the palette of a piece is out. */
  has(identifier: string): boolean {
    return this.held().includes(identifier);
  }

  /** Gets the palette of a piece out, and turns to it. False, leaving the desk as it is, where this seat may not. */
  open(identifier: string): boolean {
    const piece = this.objectStore.get(identifier);
    if (!(piece instanceof GameCharacter) || !this.mayOpen(piece)) return false;
    if (!this.has(identifier)) this.held.update((held) => [...held, identifier]);
    this.turnedTo.set(identifier);
    return true;
  }

  /** Puts the palette of a piece away; one turned to gives way to the one after it, or else before it. */
  putAway(identifier: string): void {
    const pieces = this.pieces().map((piece) => piece.identifier);
    const at = pieces.indexOf(identifier);
    if (at >= 0 && this.current()?.identifier === identifier) {
      this.turnedTo.set(pieces[at + 1] ?? pieces[at - 1] ?? '');
    }
    this.held.update((held) => held.filter((one) => one !== identifier));
  }

  /** What the desk holds, for a palette let out into a window of its own, or taken back in, to go on with. */
  state(): ChatPaletteState {
    return { pieces: this.held(), turnedTo: this.turnedTo(), sideBySide: this.sideBySide() };
  }

  /** Goes on with what another desk held. */
  takeOver(state: ChatPaletteState): void {
    this.held.set([...state.pieces]);
    this.turnedTo.set(state.turnedTo);
    this.sideBySide.set(state.sideBySide);
  }
}

/** The least width a palette stands at beside another, in px: room for a name and what it rolls. */
export const PALETTE_COLUMN_LEAST_PX = 236;

/** The width a list needs to show its lines as they are written, in px; a narrower one shows names first. */
export const PALETTE_WRITTEN_LEAST_PX = 480;

/**
 * The pieces whose palettes stand side by side in a width: all of them where they fit, else the first
 * of them with the one turned to among them.
 */
export function palettesSideBySide<T>(pieces: readonly T[], current: T | null, width: number): T[] {
  const room = Math.max(1, Math.floor(width / PALETTE_COLUMN_LEAST_PX));
  if (room >= pieces.length) return [...pieces];
  const first = pieces.slice(0, room);
  if (current === null || first.includes(current)) return first;
  return [...first.slice(0, room - 1), current];
}
