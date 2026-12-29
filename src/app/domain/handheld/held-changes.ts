/** A change of a number pressed while the phone was not in touch with the table. */
export interface HeldChange {
  /** The number changed, by its identifier. */
  readonly element: string;
  readonly by: number;
}

/** Adds a change to those waiting: what is pressed of one number comes to one change of it, and to none where it evens out. */
export function withChange(changes: readonly HeldChange[], element: string, by: number): HeldChange[] {
  const before = changes.find((change) => change.element === element)?.by ?? 0;
  const rest = changes.filter((change) => change.element !== element);
  return before + by === 0 ? rest : [...rest, { element, by: before + by }];
}

export function readChanges(value: unknown): HeldChange[] {
  return (Array.isArray(value) ? value : []).flatMap((one: Partial<HeldChange> | null) =>
    typeof one?.element === 'string' && typeof one.by === 'number' && Number.isFinite(one.by) && one.by !== 0
      ? [{ element: one.element, by: one.by }]
      : []
  );
}
