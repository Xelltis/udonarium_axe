/** One of a crowd, with what tells it from the others: the letter or the number at the end of its name. */
export interface CrowdMember<Piece> {
  readonly piece: Piece;
  readonly mark: string;
}

/** Pieces of one kind played from one palette, as goblins A, B and C are, and what they are called together. */
export interface PaletteCrowd<Piece> {
  readonly name: string;
  readonly members: readonly CrowdMember<Piece>[];
}

/** How a piece is read for the crowd it is in. */
export interface CrowdReading<Piece> {
  readonly name: (piece: Piece) => string;
  /** The text of its palette, the same for all of a crowd. */
  readonly palette: (piece: Piece) => string;
}

/**
 * What a name ends in that tells one of a kind from the next: a letter or a number, with a space, brackets
 * or a mark such as the `_` of a copy's number before it.
 */
const MARK = /^(.*?[^\s_#＃・(（-])[\s_#＃・-]*[(（]?([A-ZＡ-Ｚ]|[0-9０-９]{1,3}|[①-⑳])[)）]?$/u;

/** What tells a piece with no mark from the others of its kind: the one the copies, numbered from 2 on, were made of. */
const FIRST_MARK = '1';

/** A name parted into what the kind is called and what tells this one of it; the mark is empty for a name with none. */
function parted(name: string): { readonly kind: string; readonly mark: string } {
  const found = MARK.exec(name.trim());
  return found ? { kind: found[1], mark: found[2] } : { kind: name.trim(), mark: '' };
}

/** What the kind a piece is of is called: its name without the letter or the number that tells it from the others. */
export function crowdKindOf(name: string): string {
  return parted(name).kind;
}

/**
 * The crowd a piece is one of, among the pieces around it: those called the same but for the letter or the
 * number at the end, and played from the same palette, the piece copies were made of among them, which has
 * none. Null for a piece with none of its kind around, for pieces of one name with nothing to tell them
 * apart, and for those whose palette is empty, as two pieces with nothing written yet are no crowd.
 */
export function crowdOf<Piece>(
  piece: Piece,
  around: readonly Piece[],
  { name, palette }: CrowdReading<Piece>
): PaletteCrowd<Piece> | null {
  const { kind } = parted(name(piece));
  const text = palette(piece);
  if (!text) return null;
  const members = around.flatMap((one) => {
    const own = parted(name(one));
    return own.kind === kind && palette(one) === text ? [{ piece: one, mark: own.mark || FIRST_MARK }] : [];
  });
  if (members.length < 2 || new Set(members.map(({ mark }) => mark)).size < members.length) return null;
  members.sort((a, b) => a.mark.localeCompare(b.mark, 'ja', { numeric: true }));
  return { name: kind, members };
}
