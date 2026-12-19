import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { rolledForWhat, shownRollOf } from '@axe/application/adventure/roll-telling';
import { callRollsShown } from '@axe/core/event/domain-events';
import type { RollSeen } from '@axe/domain/adventure/rolls-seen';
import { readRunOptions, type RunPace } from '@axe/domain/adventure/run-records';
import { homeOf } from '@axe/domain/rules5e/battle';

/** How long dice are watched, in ms. */
export interface RollTempo {
  /** How long those that tell whether something comes off tumble, and those that tell how much of it there is. */
  readonly test: number;
  readonly sum: number;
  /** How long what a roll came to is left to be read before anything comes of it, and what many rolled at once. */
  readonly read: number;
  readonly readMany: number;
}

/** How long dice are watched at each pace; none for the one that shows nothing but how it came out. */
export const ROLL_TEMPOS: Readonly<Record<RunPace, RollTempo | null>> = {
  plain: { test: 800, sum: 650, read: 180, readMany: 900 },
  quick: { test: 0, sum: 0, read: 170, readMany: 450 },
  instant: null,
};

/**
 * Shows the room the dice an adventure has rolled, as they fall.
 *
 * Only the seat that runs the adventure rolls, so only it shows any. Those the party do not know of are
 * shown as nobody in particular, and what none of them is known in is not shown at all.
 */
@Injectable({ providedIn: 'root' })
export class AdventureRollsService {
  private readonly boards = inject(AdventureBoardService);

  /** How long dice are watched in an adventure; none at a pace that shows none, and on a page nobody looks at. */
  tempoOf({ run }: AdventureBoard): RollTempo | null {
    return document.hidden ? null : ROLL_TEMPOS[readRunOptions(run.options).pace];
  }

  /** Shows what was rolled to see whether something comes off, and answers how long that is to be watched, in ms. */
  test(board: AdventureBoard, rolls: readonly RollSeen[]): number {
    const tempo = this.tempoOf(board);
    if (!tempo || !this.show(board, rolls, tempo.test, false)) return 0;
    return tempo.test + (rolls.length > 1 ? tempo.readMany : tempo.read);
  }

  /**
   * Shows what was rolled for how much comes of something, and answers how long that is to be watched, in ms. It may
   * go on from what was rolled to see whether it comes off.
   */
  sum(board: AdventureBoard, rolls: readonly RollSeen[], goesOn: boolean): number {
    const tempo = this.tempoOf(board);
    return tempo && this.show(board, rolls, tempo.sum, goesOn) ? tempo.sum : 0;
  }

  /** Shows some dice, tumbling for so long, and answers whether there was anything in them for the party to see. */
  private show(board: AdventureBoard, rolls: readonly RollSeen[], ms: number, goesOn: boolean): boolean {
    const isKnown = (id: string): boolean => this.boards.isKnown(board, id);
    const told = rolls.filter(({ who, at }) => isKnown(who) || (at !== undefined && isKnown(at)));
    if (told.length < 1) return false;
    const words = board.words.said();
    const castNamed = (id: string) => board.cast.find(({ mark }) => mark === id);
    const names = {
      pieceOf: (id: string) => (isKnown(id) ? (castNamed(id)?.piece.identifier ?? '') : ''),
      isFoe: (id: string) => {
        const one = castNamed(id);
        return one !== undefined && homeOf(one.fighter) === 'foes';
      },
      words,
    };
    callRollsShown({
      what: rolledForWhat(told[0], words),
      rolls: told.map((roll) => shownRollOf(roll, names)),
      goesOn,
      ms,
    });
    return true;
  }
}
