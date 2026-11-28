import { TurnPhase } from '@axe/domain/tabletop/turn-state';

export interface TurnIndicator {
  readonly round: number;
  readonly statusKey: string | null;
  readonly name: string;
  /** The side whose phase it is, or nothing where the round is not taken side by side. */
  readonly sideName: string;
  /**
   * Whether the round is taken side by side, so that a side is named beside the turn in some of its
   * phases. It does not change as turns pass, and a display gives itself the room a side's name
   * takes by it, for the whole round, rather than by whether one is named just now.
   */
  readonly bySide: boolean;
}

/**
 * What the turn display shows for the current phase of the turn order.
 *
 * Null while turns are not being kept. Before and after a round it shows a status instead of a
 * name; during one it names whoever is up, or the side whose phase it is, or says no one is up.
 * Whoever is up but cannot be seen by this reader goes unnamed: the side is shown where there is
 * one, and otherwise only that somebody unseen is taking a turn.
 */
export function buildTurnIndicator(
  phase: TurnPhase,
  round: number,
  currentName: string,
  sideName = '',
  currentUnseen = false,
  bySide = sideName.length > 0
): TurnIndicator | null {
  if (phase === 'idle') return null;

  switch (phase) {
    case 'roundStart':
      return { round, statusKey: 'feature.turnOrder.beforeRound', name: '', sideName, bySide };
    case 'roundEnd':
      return { round, statusKey: 'feature.turnOrder.afterRound', name: '', sideName, bySide };
    default:
      if (currentUnseen) {
        return sideName.length > 0
          ? { round, statusKey: null, name: '', sideName, bySide }
          : { round, statusKey: 'feature.turnOrder.unseenTurn', name: '', sideName, bySide };
      }
      if (currentName.length > 0) return { round, statusKey: null, name: currentName, sideName, bySide };
      // A side with its phase open and nobody up yet is that side's turn, not nobody's.
      if (sideName.length > 0) return { round, statusKey: null, name: '', sideName, bySide };
      return { round, statusKey: 'feature.turnOrder.noTurn', name: '', sideName, bySide };
  }
}
