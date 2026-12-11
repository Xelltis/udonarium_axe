import { DestroyRef, inject, Injectable } from '@angular/core';
import { ChohanService } from '@axe/application/chohan/chohan.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { CHOHAN_TABLE_IDENTIFIER, type ChohanPhase } from '@axe/domain/chohan/chohan-table';
import { showsOnTable } from '@axe/domain/dice/dice-3d/dice-stage';
import type { Config } from '@axe/domain/peer/config';
import { ChohanTableShowService } from '@axe/features/chohan/chohan-table-show.service';

/**
 * Settles this seat's chō-han bet the moment the throw it was on is shown, whether the panel is open
 * or not, so that a seat that bet and closed the panel is paid all the same. Nothing is said in chat.
 *
 * Where the room plays its dice on the table, it also floats the table over the play table as the cup
 * is lifted off a throw this screen saw go down, for every seat to see the throw whether its panel is
 * open or not. A throw already shown when the screen came in is not played again.
 */
@Injectable({ providedIn: 'root' })
export class ChohanEventHandlerService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);
  private readonly chohan = inject(ChohanService);
  private readonly tableShow = inject(ChohanTableShowService);
  /** Where the round last stood as this screen saw it. */
  private seen: { readonly round: string; readonly phase: ChohanPhase } | null = null;

  constructor() {
    this.objectChange.onObjectChangedForIdentifier(
      CHOHAN_TABLE_IDENTIFIER,
      () => {
        this.chohan.settleMine();
        this.showOnTable();
      },
      this.destroyRef
    );
  }

  /** Floats the table over the play table where the cup has just been lifted off the round seen go down. */
  private showOnTable(): void {
    const table = this.chohan.table();
    if (!table) return;
    const before = this.seen;
    const now = { round: table.round, phase: table.currentPhase };
    this.seen = now;
    if (now.phase !== 'shown' || before?.phase !== 'open' || before.round !== now.round) return;
    const stage = this.objectStore.get<Config>('Config')?.diceStage ?? 'off';
    if (showsOnTable(stage)) this.tableShow.show(now.round);
  }
}
