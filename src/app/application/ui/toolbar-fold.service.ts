import { Injectable, signal } from '@angular/core';
import type { DockToolFold } from '@axe/application/ui/panel-dock-driver';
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
 * read back, or a browser that will not keep it, leaves every toolbar open. A toolbar docked may also
 * be folded for room, to make room for a panel at its edge (see `dockFoldOf`), which is not kept: it
 * is opened again once the room is free, or by the hand that opens it.
 */
@Injectable({ providedIn: 'root' })
export class ToolbarFoldService {
  private readonly folds = signal<ToolbarFolds>(storedFolds());
  /** The toolbars folded for room, as no hand folded them. */
  private readonly forRoom = signal<ReadonlySet<FoldableToolbar>>(new Set());

  /** Whether a toolbar is folded down to its title, by a hand or for room. */
  isFolded(toolbar: FoldableToolbar): boolean {
    return this.folds()[toolbar] || this.forRoom().has(toolbar);
  }

  /** Folds a toolbar that is open, or opens one that is folded, for room or not, and remembers it. */
  toggle(toolbar: FoldableToolbar): void {
    const next = { ...this.folds(), [toolbar]: !this.isFolded(toolbar) };
    this.foldForRoom(toolbar, false);
    this.folds.set(next);
    writeLocal(STORAGE_KEYS.toolbars, JSON.stringify(next));
  }

  /** The fold of a toolbar, as the docking code folds it away by to make room for a panel at its edge. */
  dockFoldOf(toolbar: FoldableToolbar): DockToolFold {
    return {
      folded: () => this.isFolded(toolbar),
      foldedForRoom: () => this.forRoom().has(toolbar) && !this.folds()[toolbar],
      foldForRoom: (folded) => this.foldForRoom(toolbar, folded),
    };
  }

  private foldForRoom(toolbar: FoldableToolbar, folded: boolean): void {
    if (this.forRoom().has(toolbar) === folded) return;
    this.forRoom.update((held) => {
      const next = new Set(held);
      if (folded) next.add(toolbar);
      else next.delete(toolbar);
      return next;
    });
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
