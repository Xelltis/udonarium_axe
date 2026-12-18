/** What keeps work as an action of this seat's, to be taken back; see `TableHistoryService`. */
export interface ActionKeeper {
  recordApart<T>(work: () => T): T;
}

let keeper: ActionKeeper | null = null;

/** Says what keeps the actions of this seat, or null for nothing; the last one said holds. */
export function setActionKeeper(next: ActionKeeper | null): void {
  keeper = next;
}

/**
 * Runs work a person at this seat asked for earlier, as with a line of chat whose sums were then worked
 * out, as an action of its own that they may take back. Runs it just so while nothing keeps any.
 */
export function asAskedAction<T>(work: () => T): T {
  return keeper ? keeper.recordApart(work) : work();
}
