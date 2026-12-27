import { computed, signal, untracked } from '@angular/core';

/** A line put in an input for a piece to say, and what was being written as it was put in. */
interface LentLine {
  readonly owner: string;
  readonly draft: string;
}

/**
 * Whose line a chat input holds, where it is not one of whoever writes in it: a line of a palette is
 * said as the piece whose palette it stands in, and the writer goes on as themselves once it is sent
 * or put away, with what they were writing as they left it.
 */
export class ChatInputLentLine {
  private readonly held = signal<LentLine | null>(null);

  /** The piece the line in the box is said as, or null while the box holds the writer's own. */
  readonly owner = computed(() => this.held()?.owner ?? null);

  /** What the writer was writing, put by while a piece's line is in the box; null while none is. */
  readonly draft = computed(() => this.held()?.draft ?? null);

  /** Takes in a line for a piece to say, putting what is written by, unless a line before it did. */
  lay(owner: string, written: string): void {
    this.held.update((held) => ({ owner, draft: held ? held.draft : written }));
  }

  /** Lets go of the line, and hands back what was put by for it; null where the box held none. */
  release(): string | null {
    const held = untracked(this.held);
    this.held.set(null);
    return held?.draft ?? null;
  }
}
