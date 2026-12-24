import { DestroyRef, inject, Injectable, Injector } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';

/**
 * Has an adventure kept going (`AdventureDeskService`), its music played (`AdventureMusicService`), the aims
 * taken in it shown (`AimMarksService`), the piece a press would take up pointed out (`PieceHintService`) and the table
 * seen by the eyes its spells leave (`SpellEyesService`), from the first one in the room on, what does so being fetched
 * only then, so that a room on none takes on nothing of it.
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
    const [
      { AdventureDeskService },
      { AimMarksService },
      { AdventureMusicService },
      { PieceHintService },
      { SpellEyesService },
    ] = await trackLazyLoad(
      Promise.all([
        import('@axe/application/adventure/adventure-desk.service'),
        import('@axe/features/dungeon-run/aim-marks.service'),
        import('@axe/application/adventure/adventure-music.service'),
        import('@axe/features/dungeon-run/piece-hint.service'),
        import('@axe/application/adventure/spell-eyes.service'),
      ])
    );
    if (this.gone) return;
    this.injector.get(AdventureDeskService);
    this.injector.get(AimMarksService);
    this.injector.get(AdventureMusicService);
    this.injector.get(PieceHintService);
    this.injector.get(SpellEyesService);
  }
}
