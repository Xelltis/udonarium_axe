import { DestroyRef, inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { BoardSceneLoader } from '@axe/application/tabletop/board-scene-loader';
import { answerSceneAsked, sceneAsked$ } from '@axe/core/event/domain-events';

/**
 * Puts a scene on at a game master's seat for a seat that asks for one, as one pressing a switch does whose
 * scene moves characters, and tells that seat that it was heard and once the scene is on.
 */
@Injectable({ providedIn: 'root' })
export class SceneAskEventHandlerService {
  private readonly permission = inject(RolePermissionService);
  private readonly scenes = inject(BoardSceneLoader);

  constructor() {
    sceneAsked$.subscribe((asked) => {
      if (!this.permission.isGameMaster()) return;
      answerSceneAsked(asked.asking, false, asked.from);
      void this.scenes
        .load()
        .then((scenes) => scenes?.applyAsked(asked))
        .then(() => answerSceneAsked(asked.asking, true, asked.from));
    }, inject(DestroyRef));
  }
}
