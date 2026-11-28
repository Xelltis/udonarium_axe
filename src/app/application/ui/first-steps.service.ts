import { computed, Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';

interface FirstStepsHeld {
  /** Whether this seat has put the first steps away for good, until it asks for them back. */
  readonly hidden: boolean;
  /** Whether they are folded down to their heading. */
  readonly folded: boolean;
  /** The steps this seat has marked as done, each by its seat and id. */
  readonly done: readonly string[];
}

const AS_THEY_COME: FirstStepsHeld = { hidden: false, folded: false, done: [] };

/**
 * What this seat has done with the first steps the guide to the features lists: which it has marked
 * as done, whether it has folded them, and whether it has put them away.
 *
 * Kept in this browser. A step is marked by the hand of whoever took it; nothing here watches the
 * table to decide that one was taken. Put away, the steps stay away until the seat asks for them
 * back, and what cannot be read back shows them as they come.
 */
@Injectable({ providedIn: 'root' })
export class FirstStepsService {
  private readonly held = signal<FirstStepsHeld>(storedSteps());

  readonly hidden = computed(() => this.held().hidden);
  readonly folded = computed(() => this.held().folded);

  /** Whether a step, named by its seat and id, is marked as done. */
  isDone(key: string): boolean {
    return this.held().done.includes(key);
  }

  /** Marks a step as done, or takes the mark off. */
  toggleDone(key: string): void {
    const done = this.held().done;
    this.write({ ...this.held(), done: done.includes(key) ? done.filter((held) => held !== key) : [...done, key] });
  }

  toggleFolded(): void {
    this.write({ ...this.held(), folded: !this.held().folded });
  }

  /** Puts the steps away for good. */
  hide(): void {
    this.write({ ...this.held(), hidden: true });
  }

  /** Brings them back, unfolded, with the marks they had. */
  show(): void {
    this.write({ ...this.held(), hidden: false, folded: false });
  }

  private write(next: FirstStepsHeld): void {
    this.held.set(next);
    writeLocal(STORAGE_KEYS.firstSteps, JSON.stringify(next));
  }
}

function storedSteps(): FirstStepsHeld {
  try {
    const stored = readLocal(STORAGE_KEYS.firstSteps);
    if (!stored) return AS_THEY_COME;
    const parsed: unknown = JSON.parse(stored);
    if (!parsed || typeof parsed !== 'object') return AS_THEY_COME;
    const held = parsed as Record<string, unknown>;
    const done = Array.isArray(held['done'])
      ? held['done'].filter((key): key is string => typeof key === 'string' && key.length > 0)
      : [];
    return { hidden: held['hidden'] === true, folded: held['folded'] === true, done: [...new Set(done)] };
  } catch {
    return AS_THEY_COME;
  }
}
