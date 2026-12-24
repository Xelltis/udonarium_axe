import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { GameObject } from '@axe/core/sync/game-object';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { type Lock, mayPick, pickLock } from '@axe/domain/rules5e/thieving';
import type { Terrain } from '@axe/domain/tabletop/terrain';

/**
 * The doors of a floor shut by a lock, which one with thieves’ tools may pick rather than look for the lever that opens
 * them. A door whose lock is picked is shut like any other, for a hand to open. Only the seat that runs the adventure
 * does any of it.
 */
@Injectable({ providedIn: 'root' })
export class AdventureLockService {
  private readonly boards = inject(AdventureBoardService);
  private readonly fights = inject(AdventureFightService);
  private readonly stage = inject(AdventureStageService);
  private readonly t = inject(TRANSLATE_FN);

  /** Has one of the party try to pick the lock of the door on a cell, with no fight going on. */
  pick(board: AdventureBoard, { fighter }: RunCast, cell: string): void {
    const { battle } = board;
    const lock = battle.locks?.find(({ cells }) => cells.includes(Number(cell)));
    if (!lock || !mayPick(battle, fighter, lock)) return;
    this.stage.showAtOnce(board, pickLock(battle, lock, fighter, this.fights.draw));
    this.keep(board);
  }

  /** The leaves of the door a lock shuts. */
  leavesOf(board: AdventureBoard, { cells }: Lock): Terrain[] {
    return [...new Set(cells.flatMap((cell) => this.boards.doorAt(board, cell) ?? []))];
  }

  /**
   * Has the doors on the table whose locks were picked be locked no more, and those a spell ran the stone together
   * about locked, with the click of it for the room.
   */
  keep(board: AdventureBoard): void {
    const locks = board.battle.locks ?? [];
    const leaves = (isOne: (lock: Lock) => boolean): Terrain[] =>
      locks.flatMap((lock) => (isOne(lock) ? this.leavesOf(board, lock) : []));
    const opened = leaves(({ picked }) => picked === true).filter(({ isDoorLocked }) => isDoorLocked);
    const sealed = leaves((lock) => lock.sealed === true).filter(({ isDoorLocked }) => !isDoorLocked);
    if (opened.length + sealed.length < 1) return;
    const [free, locked] = [this.nameOf('door'), this.nameOf('doorLocked')];
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        for (const door of opened) {
          door.isDoorLocked = false;
          if (door.name === locked) door.name = free;
        }
        for (const door of sealed) {
          door.isDoorLocked = true;
          if (door.name === free) door.name = locked;
        }
      })
    );
    SoundEffect.play(opened.length > 0 ? PresetSound.unlock : PresetSound.lock);
  }

  private nameOf(kind: 'door' | 'doorLocked'): string {
    return this.t(`feature.tabletop.dungeonGenerator.piece.${kind}`);
  }
}
