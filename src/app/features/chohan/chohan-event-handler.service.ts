import { DestroyRef, inject, Injectable, Injector } from '@angular/core';
import { MinigameTableShowService } from '@axe/application/minigame/minigame-table-show.service';
import { MinigameViewService } from '@axe/application/minigame/minigame-view.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import { CHOHAN_TABLE_IDENTIFIER, type ChohanTable } from '@axe/domain/chohan/chohan-table';
import { showsOnTable } from '@axe/domain/dice/dice-3d/dice-stage';
import type { MinigamePhase } from '@axe/domain/minigame/minigame-table';
import type { Config } from '@axe/domain/peer/config';

/**
 * Settles this seat's chō-han bet the moment the throw it was on is shown, whether the panel is open
 * or not, so that a seat that bet and closed the panel is paid all the same. Nothing is said in chat.
 * The game's service is loaded only then, so that a screen that never bets holds none of it.
 *
 * Where the room plays its dice on the table, it also floats the table over the play table as the cup
 * is lifted off a throw this screen saw go down, for every seat to see the throw whether its panel is
 * open or not. A throw already shown when the screen came in is not played again.
 */
@Injectable({ providedIn: 'root' })
export class ChohanEventHandlerService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);
  private readonly view = inject(MinigameViewService);
  private readonly tableShow = inject(MinigameTableShowService);
  /** Where the round last stood as this screen saw it. */
  private seen: { readonly round: string; readonly phase: MinigamePhase } | null = null;

  constructor() {
    this.objectChange.onObjectChangedForIdentifier(
      CHOHAN_TABLE_IDENTIFIER,
      () => {
        this.settleMine();
        this.showOnTable();
      },
      this.destroyRef
    );
  }

  private settleMine(): void {
    if (!this.view.holdsBetOnThrow('chohan')) return;
    void trackLazyLoad(import('@axe/application/chohan/chohan.service')).then(
      ({ ChohanService }) => {
        if (!this.destroyRef.destroyed) this.injector.get(ChohanService).settleMine();
      },
      () => undefined
    );
  }

  /** Floats the table over the play table where the cup has just been lifted off the round seen go down. */
  private showOnTable(): void {
    const table = this.objectStore.get<ChohanTable>(CHOHAN_TABLE_IDENTIFIER);
    if (!table) return;
    const before = this.seen;
    const now = { round: table.round, phase: table.currentPhase };
    this.seen = now;
    if (now.phase !== 'shown' || before?.phase !== 'open' || before.round !== now.round) return;
    const stage = this.objectStore.get<Config>('Config')?.diceStage ?? 'off';
    if (showsOnTable(stage)) this.tableShow.show('chohan', now.round);
  }
}
