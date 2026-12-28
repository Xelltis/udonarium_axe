import { computed, signal, untracked } from '@angular/core';

/** A line put in an input for pieces to say, and what was being written as it was put in. */
interface LentLine {
  readonly owners: readonly string[];
  readonly draft: string;
}

/**
 * Whose line a chat input holds, where it is not one of whoever writes in it: a line of a palette is
 * said as the piece whose palette it stands in, or as each of a crowd played from it, and the writer
 * goes on as themselves once it is sent or put away, with what they were writing as they left it.
 */
export class ChatInputLentLine {
  private readonly held = signal<LentLine | null>(null);

  /** The pieces the line in the box is said as; none while the box holds the writer's own. */
  readonly owners = computed<readonly string[]>(() => this.held()?.owners ?? []);

  /** The first of them, whose colours and dice bot the box shows, or null while the box holds the writer's own. */
  readonly owner = computed(() => this.owners()[0] ?? null);

  /** What the writer was writing, put by while a piece's line is in the box; null while none is. */
  readonly draft = computed(() => this.held()?.draft ?? null);

  /** Takes in a line for pieces to say, putting what is written by, unless a line before it did. */
  lay(owners: readonly string[], written: string): void {
    this.held.update((held) => ({ owners, draft: held ? held.draft : written }));
  }

  /** Has the line said by these alone of them, as while it is sent for one after another, or once some are gone. */
  narrowTo(owners: readonly string[]): void {
    this.held.update((held) => held && { ...held, owners });
  }

  /** Lets go of the line, and hands back what was put by for it; null where the box held none. */
  release(): string | null {
    const held = untracked(this.held);
    this.held.set(null);
    return held?.draft ?? null;
  }
}
