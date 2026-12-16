import { Injectable } from '@angular/core';
import { callSceneOfMaster, sceneAskAnswered$ } from '@axe/core/event/domain-events';
import { generateUuid } from '@axe/core/util/uuid';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { BoardScene } from '@axe/domain/scene/board-scene';
import { castKeeperOf } from '@axe/domain/tabletop/cast-place/bench-standing';

/** How long a master's seat has to say it heard, before the asking seat sees to the scene itself. */
const HEARD_MS = 1500;
/** How long it then has to put the scene on, before the asking seat waits no more. */
const DONE_MS = 8000;

/**
 * Asks a game master's seat to put a scene on for this one, as a switch does whose scene moves characters:
 * only the master's seat knows of those waiting where only the master sees them, and may move them all.
 */
@Injectable({ providedIn: 'root' })
export class SceneAskService {
  /**
   * Asks for a scene to be put on, and answers once it is, true, or false where no master's seat is in the
   * room or the one asked says nothing, so that this seat puts it on itself.
   */
  ask(scene: BoardScene, keepBgm: boolean): Promise<boolean> {
    const master = this.masterSeat();
    if (master === null) return Promise.resolve(false);
    const asking = generateUuid();
    return new Promise<boolean>((resolve) => {
      let timer = setTimeout(() => settle(false), HEARD_MS);
      const stop = sceneAskAnswered$.subscribe((answer) => {
        if (answer.asking !== asking) return;
        if (answer.done) return settle(true);
        clearTimeout(timer);
        timer = setTimeout(() => settle(true), DONE_MS);
      });
      const settle = (done: boolean) => {
        clearTimeout(timer);
        stop();
        resolve(done);
      };
      callSceneOfMaster({ asking, scene: scene.identifier, keepBgm }, master);
    });
  }

  private masterSeat(): string | null {
    const seats = PeerCursor.linkedCursors()
      .filter((cursor) => cursor.isGameMaster)
      .map(({ peerId }) => ({ peerId, gameMaster: true, edits: true }));
    return castKeeperOf(seats);
  }
}
