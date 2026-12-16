import type { RunClaim } from '@axe/domain/adventure/run-records';

/** A seat of the room, as far as choosing who runs an adventure needs to know. */
export interface RunSeat {
  /** What the seat goes by while it is here, which changes as it comes back. */
  readonly id: string;
  readonly userId: string;
  readonly isGameMaster: boolean;
  /** Whether it may run one at all: it plays, and its version knows of adventures. */
  readonly isAble: boolean;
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
