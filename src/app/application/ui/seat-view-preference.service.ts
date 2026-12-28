import { Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import {
  gatheredSeatView,
  readSeatViewChoice,
  SeatViewChoice,
  ViewRecommendation,
  writtenSeatViewChoice,
} from '@axe/domain/tabletop/seat-view';

/**
 * How this seat looks at the table, as it chose, and what it set for each way of looking.
 *
 * Kept in this browser rather than in the room, since it is a way of looking rather than a decision about
 * the table: one player wanting a flat map, or a group around one screen, puts nobody else on one.
 */
@Injectable({ providedIn: 'root' })
export class SeatViewPreferenceService {
  private readonly held = signal<SeatViewChoice>(stored());
  private readonly suggestion = signal<ViewRecommendation | null>(null);

  /** What the seat chose, and what it set for each way of looking. */
  readonly choice = this.held.asReadonly();

  /** What is recommended in place of what the table recommends for as long as something goes on, or null. */
  readonly suggested = this.suggestion.asReadonly();

  /** Changes what this seat chose, and writes it down in this browser. */
  update(change: (choice: SeatViewChoice) => SeatViewChoice): void {
    const next = change(this.held());
    this.held.set(next);
    writeLocal(STORAGE_KEYS.seatView, JSON.stringify(writtenSeatViewChoice(next)));
  }

  /**
   * Recommends a way of looking for as long as something goes on that is best seen that way, to a seat that
   * has chosen none; null once it is over. Nothing of it is written down.
   */
  suggest(recommendation: ViewRecommendation | null): void {
    this.suggestion.set(recommendation);
  }
}

function parsed(raw: string | null): unknown {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** What this browser kept, or where it kept none of it yet, what the settings it was once spread over come to. */
function stored(): SeatViewChoice {
  const kept = parsed(readLocal(STORAGE_KEYS.seatView));
  if (kept) return readSeatViewChoice(kept);
  return gatheredSeatView({
    view: readLocal(STORAGE_KEYS.viewMode),
    display: parsed(readLocal(STORAGE_KEYS.tabletopDisplay)),
    look: readLocal(STORAGE_KEYS.topDownLook),
    advice: readLocal(STORAGE_KEYS.topDownAdvice),
  });
}
