import { Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';

/** How many of the commands used last are kept. */
export const MENU_RECENT_MOST = 8;

/**
 * The menu commands this seat used last, the latest first, whichever menu, toolbar, search or key
 * they were run from.
 *
 * Kept in this browser as the names of the commands, so that a name a later version has dropped
 * simply stops being drawn. What cannot be read back starts as none.
 */
@Injectable({ providedIn: 'root' })
export class MenuRecentService {
  private readonly held = signal<readonly string[]>(storedRecent());

  /** The keys of the commands used last, the latest first. */
  readonly keys = this.held.asReadonly();

  /** Notes that a command was used: it goes to the front, and the oldest past the limit falls off. */
  note(key: string): void {
    const next = [key, ...this.held().filter((held) => held !== key)].slice(0, MENU_RECENT_MOST);
    this.held.set(next);
    writeLocal(STORAGE_KEYS.menuRecent, JSON.stringify(next));
  }
}

function storedRecent(): readonly string[] {
  try {
    const stored = readLocal(STORAGE_KEYS.menuRecent);
    if (!stored) return [];
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];
    const keys = parsed.filter((held): held is string => typeof held === 'string' && held.length > 0);
    return [...new Set(keys)].slice(0, MENU_RECENT_MOST);
  } catch {
    return [];
  }
}
