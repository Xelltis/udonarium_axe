import { effect, inject, Injectable, untracked } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { ToolbarSceneService } from '@axe/application/ui/toolbar-scene.service';

/**
 * Tells the toolbar's scenes when a turn order begins and when it ends, so a toolbar set to follow
 * it turns to the fight and back.
 *
 * How the table stands as the page opens is where it starts from, and tells nothing: a page opened
 * in the middle of a fight keeps the scene it was left on.
 */
@Injectable({ providedIn: 'root' })
export class ToolbarSceneEventHandlerService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly turnOrder = inject(TurnOrderService);
  private readonly scenes = inject(ToolbarSceneService);

  private running: boolean | null = null;

  constructor() {
    effect(() => {
      this.objectChange.versionOf('TurnState')();
      const running = this.turnOrder.phase !== 'idle';
      untracked(() => {
        const was = this.running;
        this.running = running;
        if (was === null || was === running) return;
        if (running) this.scenes.turnOrderBegan();
        else this.scenes.turnOrderEnded();
      });
    });
  }
}
