/** What a piece is grouped by when the whole table is lined up. */
export interface GroupedPiece {
  readonly partyIdentifier: string;
  readonly isNpc: boolean;
}

/**
 * The pieces of a table in the groups they are lined up in, each in its own rows.
 *
 * Each party comes first, in the order given, its members in the order the pieces are given; then
 * the player characters in no party, then the non-player characters in no party, each in the order
 * `inBoardOrder` puts them. A piece whose party is not among those given counts as in none. Groups
 * nobody is in are left out, so no empty rows are made for them.
 */
export function arrangeGroupsOf<T extends GroupedPiece>(
  pieces: readonly T[],
  partyOrder: readonly string[],
  inBoardOrder: (pieces: readonly T[]) => T[]
): T[][] {
  const parties = [...new Set(partyOrder.filter((party) => party.length > 0))];
  const known = new Set(parties);
  const groups = parties.map((party) => pieces.filter((piece) => piece.partyIdentifier === party));
  const loose = inBoardOrder(pieces.filter((piece) => !known.has(piece.partyIdentifier)));
  groups.push(
    loose.filter((piece) => !piece.isNpc),
    loose.filter((piece) => piece.isNpc)
  );
  return groups.filter((group) => group.length > 0);
}
