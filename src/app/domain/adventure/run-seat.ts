import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { readRunClaim, type RunClaim } from '@axe/domain/adventure/run-records';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** A seat of the room, as far as choosing who runs an adventure needs to know. */
export interface RunSeat {
  /** What the seat goes by while it is here, which changes as it comes back. */
  readonly id: string;
  readonly userId: string;
  readonly isGameMaster: boolean;
  /** Whether it may run one at all: it plays, and its version knows of adventures. */
  readonly isAble: boolean;
}

/** What a seat goes by on an adventure it runs. */
export function seatIdOf(cursor: Pick<PeerCursor, 'peerId' | 'identifier'>): string {
  return cursor.peerId || cursor.identifier;
}

/** The seat anything of an adventure is asked of, or null where that is this one or nobody has said that they run it. */
export function seatToAsk(run: Pick<DungeonRun, 'claim'>): string | null {
  const seat = readRunClaim(run.claim)?.seat;
  const mine = PeerCursor.myCursor && seatIdOf(PeerCursor.myCursor);
  return !seat || seat === mine ? null : seat;
}

/**
 * The seat that runs an adventure, the same on every seat: the one that runs it already for as long as
 * it is here, and otherwise a game master's, that of whoever began it, or the first of the rest. Null
 * where nobody here may.
 */
export function runSeatOf(
  seats: readonly RunSeat[],
  { claim, startedBy }: { readonly claim: RunClaim | null; readonly startedBy: string }
): string | null {
  const able = seats.filter(({ isAble }) => isAble).sort((a, b) => (a.id < b.id ? -1 : 1));
  const found =
    able.find(({ id }) => id === claim?.seat) ??
    able.find(({ isGameMaster }) => isGameMaster) ??
    able.find(({ userId }) => userId !== '' && userId === startedBy) ??
    able[0];
  return found?.id ?? null;
}
