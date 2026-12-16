import { DestroyRef, inject, Injectable, Injector } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';

/**
 * Has an adventure kept going (`AdventureDeskService`) from the first one in the room on, what keeps it
 * going being fetched only then, so that a room on none takes on nothing of it.
 */
@Injectable({ providedIn: 'root' })
export class DungeonRunEventHandlerService {
  private readonly injector = inject(Injector);
  private stop: (() => void) | null = null;
  private gone = false;

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => (this.gone = true));
    this.stop = inject(ObjectChangeService).onObjectChangedForSingleAlias(
      DungeonRun.aliasName,
      () => this.look(),
      destroyRef
    );
    if (inject(ObjectStore).getObjects(DungeonRun).length > 0) this.look();
  }

  private look(): void {
    if (!this.stop) return;
    this.stop();
    this.stop = null;
    void this.keep();
  }

  private async keep(): Promise<void> {
    const [{ AdventureDeskService }, { AimMarksService }] = await trackLazyLoad(
      Promise.all([
        import('@axe/application/adventure/adventure-desk.service'),
        import('@axe/features/dungeon-run/aim-marks.service'),
      ])
    );
    if (this.gone) return;
    this.injector.get(AdventureDeskService);
    this.injector.get(AimMarksService);
  }
}
