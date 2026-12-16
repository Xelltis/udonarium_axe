import { DestroyRef, inject, Injectable, Injector } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import { castPlaceOf } from '@axe/domain/tabletop/cast-place/cast-place';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';

/**
 * Has the places for characters watched (`CastPlaceWatchService`) from the first one in the room on, what
 * watches them being fetched only then, so that a room without any takes on nothing of it.
 */
@Injectable({ providedIn: 'root' })
export class CastPlaceEventHandlerService {
  private readonly objectStore = inject(ObjectStore);
  private readonly injector = inject(Injector);
  private stop: (() => void) | null = null;
  private gone = false;

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => (this.gone = true));
    this.stop = inject(ObjectChangeService).onObjectChangedForSingleAlias(
      WhiteBoard.aliasName,
      (event) => this.look(this.objectStore.get(event.identifier)),
      destroyRef
    );
    for (const board of this.objectStore.getObjects<WhiteBoard>(WhiteBoard)) this.look(board);
  }

  private look(board: unknown): void {
    if (!this.stop || !(board instanceof WhiteBoard) || castPlaceOf(board) === null) return;
    this.stop();
    this.stop = null;
    void this.watch();
  }

  private async watch(): Promise<void> {
    const { CastPlaceWatchService } = await trackLazyLoad(
      import('@axe/application/tabletop/cast-place/cast-place-watch.service')
    );
    if (!this.gone) this.injector.get(CastPlaceWatchService);
  }
}
