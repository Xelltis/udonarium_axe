import { inject, Injectable, signal, untracked } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { CHOHAN_TABLE_IDENTIFIER } from '@axe/domain/chohan/chohan-table';
import { FIRST_MINIGAME, isMinigameName, type MinigameName, MINIGAMES } from '@axe/domain/minigame/minigame';
import { betRoundOf } from '@axe/domain/minigame/minigame-bet';
import type { MinigameTable } from '@axe/domain/minigame/minigame-table';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { SICBO_TABLE_IDENTIFIER } from '@axe/domain/sicbo/sicbo-table';

/** Where each game keeps its round, and the field of a seat's cursor its bet there is written in. */
const GAME_SEATS: Readonly<
  Record<MinigameName, { readonly table: string; readonly betOf: (cursor: PeerCursor) => string }>
> = {
  chohan: { table: CHOHAN_TABLE_IDENTIFIER, betOf: (cursor) => cursor.chohanBet },
  sicbo: { table: SICBO_TABLE_IDENTIFIER, betOf: (cursor) => cursor.sicboBets },
};

/** The game this browser last had the panel show, or the first where it has none. */
function storedGame(): MinigameName {
  const stored = readLocal(STORAGE_KEYS.minigame);
  return isMinigameName(stored) ? stored : FIRST_MINIGAME;
}

/** The games whose scene this browser last had spread over the panel. */
function storedEnlarged(): ReadonlySet<MinigameName> {
  let stored: unknown;
  try {
    stored = JSON.parse(readLocal(STORAGE_KEYS.minigameEnlarged) ?? '[]');
  } catch {
    return new Set();
  }
  return new Set(Array.isArray(stored) ? stored.filter(isMinigameName) : []);
}

/**
 * Which game the minigames panel shows, kept apart from the panel so that whatever opens it can have
 * it open on a game, the panel open already or not, and how each game stands for this reader: whether a
 * round is open, whether one waits for this reader's bet, which the menu and the game's tab mark, and
 * whether one shown holds a bet of this reader's to settle.
 *
 * It reads the games' tables and this reader's own bets alone, and none of the games' services, so
 * that the screen holds none of a game until it is played.
 *
 * The game shown is remembered in this browser, and the panel shows it again when it is next opened by
 * its own name, unless a round is open at another game then. So is whether each game's scene is spread
 * over the panel.
 */
@Injectable({ providedIn: 'root' })
export class MinigameViewService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly shown = signal<MinigameName>(storedGame());
  private readonly enlarged = signal<ReadonlySet<MinigameName>>(storedEnlarged());

  /** The game shown. */
  readonly game = this.shown.asReadonly();

  /** Whether a game's scene is spread over the panel. */
  isEnlarged(game: MinigameName): boolean {
    return this.enlarged().has(game);
  }

  /** Spreads a game's scene over the panel or puts it back, and remembers which in this browser. */
  setEnlarged(game: MinigameName, enlarged: boolean): void {
    const games = new Set(untracked(this.enlarged));
    if (enlarged) games.add(game);
    else games.delete(game);
    writeLocal(STORAGE_KEYS.minigameEnlarged, JSON.stringify(MINIGAMES.filter((each) => games.has(each))));
    this.enlarged.set(games);
  }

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
    return this.tableOf(game)?.currentPhase === 'open';
  }

  /**
   * Whether a game has a round open that this reader may bet on and has not: one their cursor holds no
   * bet on, whatever else it holds.
   */
  awaitsBet(game: MinigameName): boolean {
    const table = this.tableOf(game);
    if (table?.currentPhase !== 'open' || !this.permission.canEditTabletop()) return false;
    return this.myBetRound(game) !== table.round;
  }

  /** Whether any game has a round open that this reader may bet on and has not. */
  anyAwaitsBet(): boolean {
    return MINIGAMES.some((game) => this.awaitsBet(game));
  }

  /**
   * Whether the throw a game has shown is one this reader bet on, which is then for this screen to
   * settle, settled already or not.
   */
  holdsBetOnThrow(game: MinigameName): boolean {
    const table = this.tableOf(game);
    return table?.currentPhase === 'shown' && this.myBetRound(game) === table.round;
  }

  private tableOf(game: MinigameName): MinigameTable<readonly number[]> | null {
    const identifier = GAME_SEATS[game].table;
    this.objectChange.versionOf(identifier)();
    return this.objectStore.get<MinigameTable<readonly number[]>>(identifier);
  }

  private myBetRound(game: MinigameName): string | null {
    this.objectChange.trackMyCursor();
    const cursor = PeerCursor.myCursor;
    return cursor ? betRoundOf(GAME_SEATS[game].betOf(cursor)) : null;
  }
}
