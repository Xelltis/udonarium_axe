import { computed, Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { asViewMode, DEFAULT_VIEW_MODE, ViewMode } from '@axe/domain/ui/view-mode';

/**
 * Whether this reader looks along the table or straight down on it.
 *
 * Kept here rather than in the room, since it is a way of looking rather than a decision
 * about the table: one player wanting a flat board does not put everyone else on one.
 */
@Injectable({ providedIn: 'root' })
export class ViewModePreferenceService {
  private readonly chosen = signal(asViewMode(readLocal(STORAGE_KEYS.viewMode)));
  private readonly suggested = signal<ViewMode | null>(null);

  /** The way chosen, or while none has been, the way suggested for now. */
  readonly mode = computed(() => this.chosen() ?? this.suggested() ?? DEFAULT_VIEW_MODE);

  /** Chooses how this reader looks at the table and writes it down in this browser. */
  choose(mode: ViewMode): void {
    this.chosen.set(mode);
    writeLocal(STORAGE_KEYS.viewMode, mode);
  }

  /**
   * Suggests a way of looking for as long as something goes on that is best seen that way, to a reader
   * who has never chosen one; null once it is over. Nothing of it is written down.
   */
  suggest(mode: ViewMode | null): void {
    this.suggested.set(mode);
  }
}
