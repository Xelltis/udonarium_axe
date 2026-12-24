import { computed, Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { TOOLBAR_SCENES, ToolbarScene } from '@axe/domain/ui/menu-command';

/** What a toolbar is turned to: the whole of it, as it has always been drawn, or one scene of play. */
export type ToolbarTurnedTo = 'all' | ToolbarScene;

/** What a toolbar can be turned to, in the order the choices are drawn. */
export const TOOLBAR_CHOICES: readonly ToolbarTurnedTo[] = ['all', ...TOOLBAR_SCENES];

interface SceneChoice {
  /** The scene chosen, kept while the tabs are put away to come back to when they are used again. */
  readonly scene: ToolbarTurnedTo;
  /** Whether the toolbar follows the turn order into the fight and back out of it. */
  readonly follows: boolean;
  /** Whether the toolbar offers its scenes at all, or is drawn whole as it was before it had any. */
  readonly tabs: boolean;
  /** Whether each button writes its name beside its mark, on every scene alike. */
  readonly names: boolean;
}

const AS_IT_CAME: SceneChoice = { scene: 'all', follows: true, tabs: true, names: false };

/**
 * Which scene of play this seat's toolbar is turned to, and how the toolbar is drawn.
 *
 * The seat turns it by hand, and the choice is kept in this browser. While it is set to follow the
 * turn order, the toolbar turns to the fight as a turn order begins and back to where it stood as
 * it ends; a seat that turns it by hand in the middle of a fight has said where it wants it, and it
 * is left there when the fight is over. A seat that puts the tabs away has the whole toolbar and
 * nothing turns it; the scene it stood on is kept for when the tabs come back. What cannot be read
 * back leaves the toolbar whole, with its tabs, following, and its buttons unnamed.
 */
@Injectable({ providedIn: 'root' })
export class ToolbarSceneService {
  private readonly held = signal<SceneChoice>(storedChoice());

  /** Where the toolbar stood before the turn order turned it to the fight; null while it has not. */
  private before: ToolbarTurnedTo | null = null;

  /** What the toolbar is turned to: the whole of it while its tabs are put away. */
  readonly scene = computed<ToolbarTurnedTo>(() => (this.held().tabs ? this.held().scene : 'all'));

  /** Whether the toolbar follows the turn order into the fight and back. */
  readonly follows = computed(() => this.held().follows);

  /** Whether the toolbar offers its scenes as tabs. */
  readonly tabs = computed(() => this.held().tabs);

  /** Whether the toolbar's buttons write their names beside their marks. */
  readonly names = computed(() => this.held().names);

  /** Turns the toolbar by hand, which is kept, and is not undone when a fight ends. */
  choose(scene: ToolbarTurnedTo): void {
    this.before = null;
    this.write({ ...this.held(), scene });
  }

  /** Has the toolbar follow the turn order or not, from now on. */
  setFollows(follows: boolean): void {
    if (!follows) this.before = null;
    this.write({ ...this.held(), follows });
  }

  /** Offers the scenes as tabs, or puts them away and draws the whole toolbar, from now on. */
  setTabs(tabs: boolean): void {
    this.write({ ...this.held(), tabs });
  }

  /** Has the toolbar's buttons write their names beside their marks or not, from now on. */
  setNames(names: boolean): void {
    this.write({ ...this.held(), names });
  }

  /**
   * Told that a turn order has begun: the toolbar turns to the fight, and where it stood is kept
   * to go back to. A toolbar already turned to the fight has nowhere to go back to, and one with
   * its tabs put away is not turned.
   */
  turnOrderBegan(): void {
    const stood = this.held().scene;
    if (!this.tabs() || !this.follows() || stood === 'battle') return;
    this.write({ ...this.held(), scene: 'battle' });
    this.before = stood;
  }

  /**
   * Told that the turn order has ended: the toolbar goes back to where it stood when the turn
   * order turned it, unless it has been turned by hand since.
   */
  turnOrderEnded(): void {
    const back = this.before;
    this.before = null;
    if (back === null || !this.follows() || this.held().scene !== 'battle') return;
    this.write({ ...this.held(), scene: back });
  }

  private write(next: SceneChoice): void {
    this.held.set(next);
    writeLocal(STORAGE_KEYS.toolbarScene, JSON.stringify(next));
  }
}

function storedChoice(): SceneChoice {
  try {
    const stored = readLocal(STORAGE_KEYS.toolbarScene);
    if (!stored) return AS_IT_CAME;
    const parsed: unknown = JSON.parse(stored);
    if (!parsed || typeof parsed !== 'object') return AS_IT_CAME;
    const held = parsed as Record<string, unknown>;
    const scene = TOOLBAR_CHOICES.find((choice) => choice === held['scene']) ?? AS_IT_CAME.scene;
    return { scene, follows: held['follows'] !== false, tabs: held['tabs'] !== false, names: held['names'] === true };
  } catch {
    return AS_IT_CAME;
  }
}
