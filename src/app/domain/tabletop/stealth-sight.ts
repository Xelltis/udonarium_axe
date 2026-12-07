import type { PartyMemberLike, PartyPlayersLike } from '@axe/domain/party/party-membership';
import { guestSeatOf, playerSeatOf, type SceneViewer, viewerShares } from '@axe/domain/tabletop/vision-scene';

/**
 * A piece as stealth is judged of it: a piece on the table, or a recording's copy of one. Kept apart
 * from the piece itself so that what draws a recording apart from the room may ask it too.
 */
export interface StealthyPiece {
  /** `1` while the piece keeps out of sight of the table; empty otherwise. */
  readonly stealth: string;
  /** The user the piece belongs to; empty for nobody. */
  readonly owner: string;
  /** The party the piece stands in; empty for none. */
  readonly partyIdentifier: string;
}

/** What a piece's stealth reads while it keeps out of sight of the table. */
const IN_STEALTH = '1';

/** Whether a piece keeps out of sight of the table just now, whoever is looking. */
export function isInStealth(piece: Pick<StealthyPiece, 'stealth'>): boolean {
  return piece.stealth === IN_STEALTH;
}

/** How faint a piece in stealth is drawn for the seats that see it at all. */
const IN_STEALTH_OPACITY = 0.5;

/**
 * How opaque a piece is drawn, as far as its stealth goes, for a seat that is shown it: half while it
 * is in stealth, which only the seats that see through its stealth are shown at all, and wholly
 * otherwise. The table and a recording's board both draw a piece as faint as this says.
 */
export function stealthOpacityOf(piece: Pick<StealthyPiece, 'stealth'>): number {
  return isInStealth(piece) ? IN_STEALTH_OPACITY : 1;
}

/**
 * Whether a reader sees a piece in stealth: the game master does, and so do its owner and its
 * party. A game master looking at the table as a player sees it as that player would.
 */
export function seesThroughStealth(
  viewer: SceneViewer,
  piece: Pick<StealthyPiece, 'owner' | 'partyIdentifier'>
): boolean {
  return viewer.isGameMaster || viewerShares(viewer, piece.owner, piece.partyIdentifier);
}

/** Whether stealth keeps a piece from a reader: the piece is in stealth and the reader does not see through it. */
export function isHiddenByStealth(viewer: SceneViewer, piece: StealthyPiece): boolean {
  return isInStealth(piece) && !seesThroughStealth(viewer, piece);
}

/**
 * The users besides the game master who see through a piece's stealth, each seated as a player at the
 * table is: its owner, and whoever shares its party by a character of theirs in it or by being named
 * one of its players. Whoever is named nowhere in the room is not among them.
 */
export function usersSeeingThroughStealth(
  piece: Pick<StealthyPiece, 'owner' | 'partyIdentifier'>,
  members: readonly PartyMemberLike[],
  parties: readonly PartyPlayersLike[]
): string[] {
  const users = new Set<string>([
    piece.owner,
    ...members.map((member) => member.owner),
    ...parties.flatMap((party) => party.playerIds),
  ]);
  users.delete('');
  return [...users].filter((userId) => seesThroughStealth(playerSeatOf(userId, members, parties), piece));
}

/**
 * Whether the guests see through a piece's stealth, seated as the table seats a guest
 * (`guestSeatOf`): they look through the pieces of the players in the room, so they see through one
 * of those and not through one of the game master's or of nobody's.
 */
export function guestsSeeThroughStealth(
  piece: Pick<StealthyPiece, 'owner' | 'partyIdentifier'>,
  playersInRoom: readonly string[]
): boolean {
  return seesThroughStealth(guestSeatOf('', playersInRoom), piece);
}
