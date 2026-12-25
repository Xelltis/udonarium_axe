/** What was picked to go into a pack: what was ticked by hand, and what was taken out though something there uses it. */
export interface PackSelection {
  readonly ticked: ReadonlySet<string>;
  readonly leftOut: ReadonlySet<string>;
}

/** What a selection comes to: all that goes in, and for each thing used by something that does, what uses it. */
export interface PackChoice {
  readonly included: ReadonlySet<string>;
  readonly usedBy: ReadonlyMap<string, readonly string[]>;
}

export const EMPTY_PACK_SELECTION: PackSelection = { ticked: new Set(), leftOut: new Set() };

/**
 * Works out all that goes into a pack: what was ticked, and what each of those uses, and those in turn, as a
 * scene brings its table and the switch on the table the scene it puts on. What was taken out brings
 * nothing, though what uses it goes on saying so.
 */
export function choosePack(selection: PackSelection, usedIn: (identifier: string) => readonly string[]): PackChoice {
  const included = new Set<string>();
  const usedBy = new Map<string, string[]>();
  const waiting = [...selection.ticked].filter((identifier) => !selection.leftOut.has(identifier));
  for (let next = waiting.shift(); next !== undefined; next = waiting.shift()) {
    if (included.has(next)) continue;
    included.add(next);
    for (const used of usedIn(next)) {
      if (used === next) continue;
      usedBy.set(used, [...(usedBy.get(used) ?? []), next]);
      if (!selection.leftOut.has(used)) waiting.push(used);
    }
  }
  return { included, usedBy };
}

/** The selection once some things were ticked, or taken off again: one still used by another is left out by name. */
export function pickForPack(
  selection: PackSelection,
  identifiers: readonly string[],
  on: boolean,
  choice: PackChoice
): PackSelection {
  const ticked = new Set(selection.ticked);
  const leftOut = new Set(selection.leftOut);
  for (const identifier of identifiers) {
    if (on) {
      ticked.add(identifier);
      leftOut.delete(identifier);
    } else {
      ticked.delete(identifier);
      if (choice.usedBy.has(identifier)) leftOut.add(identifier);
    }
  }
  return { ticked, leftOut };
}
