import { computed, Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { TOOLBAR_SCENES, ToolbarScene } from '@axe/domain/ui/menu-command';

/** What a toolbar is turned to: the whole of it, as it has always been drawn, or one scene of play. */
export type ToolbarTurnedTo = 'all' | ToolbarScene;

/** What a toolbar can be turned to, in the order the choices are drawn. */
export const TOOLBAR_CHOICES: readonly ToolbarTurnedTo[] = ['all', ...TOOLBAR_SCENES];

interface SceneChoice {
  readonly scene: ToolbarTurnedTo;
  /** Whether the toolbar follows the turn order into the fight and back out of it. */
  readonly follows: boolean;
}

const AS_IT_CAME: SceneChoice = { scene: 'all', follows: true };

/**
 * Which scene of play this seat's toolbar is turned to.
 *
 * The seat turns it by hand, and the choice is kept in this browser. While it is set to follow the
 * turn order, the toolbar turns to the fight as a turn order begins and back to where it stood as
 * it ends; a seat that turns it by hand in the middle of a fight has said where it wants it, and it
 * is left there when the fight is over. What cannot be read back leaves the toolbar whole and
 * following.
 */
@Injectable({ providedIn: 'root' })
export class ToolbarSceneService {
  private readonly held = signal<SceneChoice>(storedChoice());

  /** Where the toolbar stood before the turn order turned it to the fight; null while it has not. */
  private before: ToolbarTurnedTo | null = null;

  /** What the toolbar is turned to. */
  readonly scene = computed(() => this.held().scene);

  /** Whether the toolbar follows the turn order into the fight and back. */
  readonly follows = computed(() => this.held().follows);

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

  /**
   * Told that a turn order has begun: the toolbar turns to the fight, and where it stood is kept
   * to go back to. A toolbar already turned to the fight has nowhere to go back to.
   */
  turnOrderBegan(): void {
    if (!this.follows() || this.scene() === 'battle') return;
    const stood = this.scene();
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
    if (back === null || !this.follows() || this.scene() !== 'battle') return;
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
    return { scene, follows: held['follows'] !== false };
  } catch {
    return AS_IT_CAME;
  }
}
