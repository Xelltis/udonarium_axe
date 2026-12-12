import { computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { MinigameTableShowService } from '@axe/application/minigame/minigame-table-show.service';
import type { MinigameName } from '@axe/domain/minigame/minigame';

/** How long a game's table stays over the play table once it has drawn, before it fades. */
export const MINIGAME_TABLE_SHOW_MS = 4000;
/** How long it takes to fade. */
const FADE_MS = 600;

/**
 * When a game's table floated over the play table is seen: faded in once its scene has drawn, faded
 * four seconds after, and taken off once faded; a newer round of the game counted afresh. Made where a
 * component is, which it lasts as long as.
 */
export class MinigameTableFade {
  private readonly tableShow = inject(MinigameTableShowService);
  private readonly timers: ReturnType<typeof setTimeout>[] = [];
  /** Whether the scene has drawn, from when it is faded in. */
  readonly drawn = signal(false);
  /** Whether it is fading out. */
  readonly fading = signal(false);
  /** Whether it is seen: drawn, and not fading. */
  readonly seen = computed(() => this.drawn() && !this.fading());

  constructor(game: MinigameName) {
    inject(DestroyRef).onDestroy(() => this.stopTimers());
    effect(() => {
      this.tableShow.roundOf(game);
      untracked(() => {
        this.fading.set(false);
        if (this.drawn()) this.startTimers();
      });
    });
  }

  /** Takes the scene as drawn, fading it in and counting the time until it fades. */
  sceneDrawn(): void {
    this.drawn.set(true);
    this.startTimers();
  }

  private startTimers(): void {
    this.stopTimers();
    this.timers.push(setTimeout(() => this.fading.set(true), MINIGAME_TABLE_SHOW_MS));
    this.timers.push(setTimeout(() => this.tableShow.hide(), MINIGAME_TABLE_SHOW_MS + FADE_MS));
  }

  private stopTimers(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.length = 0;
  }
}
