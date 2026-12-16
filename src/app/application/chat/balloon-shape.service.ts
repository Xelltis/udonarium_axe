import { computed, inject, Injectable } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Config } from '@axe/domain/peer/config';

/**
 * Whether the room has the balloons of lines take the shape their words are said in (see
 * `balloonShapeFor`), asked wherever a balloon comes up: over a piece, over a portrait and in novel mode.
 */
@Injectable({ providedIn: 'root' })
export class BalloonShapeService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);

  /** Whether balloons follow the words, followed as the room changes it. */
  readonly followsWords = computed(() => {
    this.objectChange.versionOf('Config')();
    return this.followsNow();
  });

  /** Whether they do, read of the room as it stands rather than as last drawn. */
  followsNow(): boolean {
    return this.objectStore.get<Config>('Config')?.balloonsFollowWords ?? true;
  }
}
