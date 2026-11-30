import { Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';

/** The bars a seat can fold away: the player's toolbar, the game master's, and the dock of things to place. */
export type FoldableToolbar = 'pl' | 'gm' | 'dock';

type ToolbarFolds = Readonly<Record<FoldableToolbar, boolean>>;

const ALL_OPEN: ToolbarFolds = { pl: false, gm: false, dock: false };

/**
 * Which toolbars this seat has folded down to their titles.
 *
 * A toolbar starts open, and is kept folded or open in this browser from then on. What cannot be
 * read back, or a browser that will not keep it, leaves every toolbar open.
 */
@Injectable({ providedIn: 'root' })
export class ToolbarFoldService {
  private readonly folds = signal<ToolbarFolds>(storedFolds());

  /** Whether a toolbar is folded down to its title. */
  isFolded(toolbar: FoldableToolbar): boolean {
    return this.folds()[toolbar];
  }

  /** Folds a toolbar that is open, or opens one that is folded, and remembers it. */
  toggle(toolbar: FoldableToolbar): void {
    const next = { ...this.folds(), [toolbar]: !this.folds()[toolbar] };
    this.folds.set(next);
    writeLocal(STORAGE_KEYS.toolbars, JSON.stringify(next));
  }
}

function storedFolds(): ToolbarFolds {
  try {
    const stored = readLocal(STORAGE_KEYS.toolbars);
    if (!stored) return ALL_OPEN;
    const parsed: unknown = JSON.parse(stored);
    if (!parsed || typeof parsed !== 'object') return ALL_OPEN;
    const held = parsed as Record<string, unknown>;
    return { pl: held['pl'] === true, gm: held['gm'] === true, dock: held['dock'] === true };
  } catch {
    return ALL_OPEN;
  }
}
