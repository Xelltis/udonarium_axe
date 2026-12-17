import { inject, Injectable } from '@angular/core';
import { BundledModelIntakeService } from '@axe/application/tabletop/bundled-model-intake.service';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { FurnishingId } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { OPENED_LOOKS } from '@axe/domain/tabletop/dungeon/dungeon-models';
import { type Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';

/**
 * What is left of the furniture of a floor once somebody has been at it. Only the seat that runs the adventure
 * has any of it changed.
 */
@Injectable({ providedIn: 'root' })
export class AdventureLeavingsService {
  private readonly models = inject(BundledModelIntakeService);
  private readonly store = inject(ObjectStore);

  /** The blocks that have been seen to, or are about to be. */
  private readonly seenTo = new WeakSet<Terrain>();

  /**
   * Has the block something stands as look as it does once it has been opened, or lie there broken for anybody to
   * walk over, as soon as that look is read. One whose look cannot be read stays as it was, and one seen to
   * already is let be.
   */
  async leave(kind: FurnishingId, block: Terrain): Promise<void> {
    const look = OPENED_LOOKS[kind];
    if (!look || !block.modelIdentifier || this.seenTo.has(block)) return;
    if (look.isWreck && block.mode === TerrainViewState.FLOOR) return;
    this.seenTo.add(block);
    const model = await this.models.identifierOf(look.model);
    if (!model || this.store.get(block.identifier) !== block) return;
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        block.modelIdentifier = model;
        block.height = look.height;
        if (look.isWreck) block.mode = TerrainViewState.FLOOR;
      })
    );
  }
}
