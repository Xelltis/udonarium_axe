import { Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';

/** How the menu stood when the screen was last left: out or put away, wide or narrow, and whether it stays out. */
interface MenuStanding {
  readonly open: boolean;
  /** Drawn as the column of marks it used to be, rather than as the sheet that names everything. */
  readonly narrow: boolean;
  /** Left out after an entry is pressed, where the sheet would otherwise put itself away. */
  readonly pinned: boolean;
}

const AS_IT_COMES: MenuStanding = { open: true, narrow: false, pinned: true };

/**
 * How this seat has the menu stand: out or put away, as the sheet that names its entries or as the
 * narrow column of marks, and whether the sheet stays out after an entry is pressed.
 *
 * The menu starts the way it was left, kept in this browser. A browser that has kept nothing starts
 * with it out as the sheet, left out as entries are pressed; what cannot be read back is taken the
 * same way.
 */
@Injectable({ providedIn: 'root' })
export class MenuStateService {
  private readonly held = signal<MenuStanding>(storedStanding());

  readonly open = () => this.held().open;
  readonly narrow = () => this.held().narrow;
  readonly pinned = () => this.held().pinned;

  setOpen(open: boolean): void {
    if (open !== this.held().open) this.write({ ...this.held(), open });
  }

  setNarrow(narrow: boolean): void {
    if (narrow !== this.held().narrow) this.write({ ...this.held(), narrow });
  }

  setPinned(pinned: boolean): void {
    if (pinned !== this.held().pinned) this.write({ ...this.held(), pinned });
  }

  private write(next: MenuStanding): void {
    this.held.set(next);
    writeLocal(STORAGE_KEYS.menuState, JSON.stringify(next));
  }
}

function storedStanding(): MenuStanding {
  try {
    const stored = readLocal(STORAGE_KEYS.menuState);
    if (!stored) return AS_IT_COMES;
    const parsed: unknown = JSON.parse(stored);
    if (!parsed || typeof parsed !== 'object') return AS_IT_COMES;
    const held = parsed as Record<string, unknown>;
    return { open: held['open'] === true, narrow: held['narrow'] === true, pinned: held['pinned'] === true };
  } catch {
    return AS_IT_COMES;
  }
}
