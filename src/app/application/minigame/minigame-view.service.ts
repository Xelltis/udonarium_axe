import { inject, Injectable, signal, untracked } from '@angular/core';
import { ChohanService } from '@axe/application/chohan/chohan.service';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { FIRST_MINIGAME, isMinigameName, type MinigameName, MINIGAMES } from '@axe/domain/minigame/minigame';

/** The game this browser last had the panel show, or the first where it has none. */
function storedGame(): MinigameName {
  const stored = readLocal(STORAGE_KEYS.minigame);
  return isMinigameName(stored) ? stored : FIRST_MINIGAME;
}

/**
 * Which game the minigames panel shows, kept apart from the panel so that whatever opens it can have
 * it open on a game, the panel open already or not, and how each game stands for this reader: whether a
 * round is open, and whether one waits for this reader's bet, which the menu and the game's tab mark.
 *
 * The game shown is remembered in this browser, and the panel shows it again when it is next opened by
 * its own name, unless a round is open at another game then.
 */
@Injectable({ providedIn: 'root' })
export class MinigameViewService {
  private readonly chohan = inject(ChohanService);
  private readonly shown = signal<MinigameName>(storedGame());

  /** The game shown. */
  readonly game = this.shown.asReadonly();

  /** Shows one game, from when the panel is next drawn, and remembers it as the one last seen. */
  show(game: MinigameName): void {
    writeLocal(STORAGE_KEYS.minigame, game);
    this.shown.set(game);
  }

  /**
   * Shows the game the panel opens on when it is asked for by its own name: the first whose round waits
   * for this reader's bet, else the first with a round open, else the one shown last. Read without
   * following anything, so that whatever asks it from a computed or an effect does not follow the games.
   */
  showFitting(): void {
    const game = untracked(
      () => MINIGAMES.find((each) => this.awaitsBet(each)) ?? MINIGAMES.find((each) => this.isOpen(each))
    );
    if (game) this.show(game);
  }

  /** Whether a game has a round open, taking bets. */
  isOpen(game: MinigameName): boolean {
    switch (game) {
      case 'chohan':
        return this.chohan.isOpen();
    }
  }

  /** Whether a game has a round open that this reader may bet on and has not. */
  awaitsBet(game: MinigameName): boolean {
    switch (game) {
      case 'chohan':
        return this.chohan.awaitsBet();
    }
  }

  /** Whether any game has a round open that this reader may bet on and has not. */
  anyAwaitsBet(): boolean {
    return MINIGAMES.some((game) => this.awaitsBet(game));
  }
}
