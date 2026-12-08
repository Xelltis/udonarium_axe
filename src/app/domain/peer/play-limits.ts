import { canRoleEdit, PeerRole } from '@axe/domain/peer/peer-role';

/**
 * The limits a room may put on what its players and guests do, each set by the game master in the
 * room settings and off until they are. The names are those of the room's config, which keeps them.
 */
export interface PlayLimits {
  /** A player handles, rewrites and speaks as only their own pieces and the ones everyone may use. */
  readonly plOwnPiecesOnly: boolean;
  /** Only the game master changes the board. */
  readonly boardByMaster: boolean;
  /** A player makes nothing, past a character of their own brought in and a range laid. */
  readonly plMakesNothing: boolean;
  /** A guest puts stamps on lines too. */
  readonly guestReactions: boolean;
}

/** No limit at all, as in a room whose game master set none, or that has no settings yet. */
export const NO_PLAY_LIMITS: PlayLimits = {
  plOwnPiecesOnly: false,
  boardByMaster: false,
  plMakesNothing: false,
  guestReactions: false,
};

/** The limits as the room's config keeps them; none where there is no config. */
export function readPlayLimits(config: PlayLimits | null | undefined): PlayLimits {
  if (!config) return NO_PLAY_LIMITS;
  return {
    plOwnPiecesOnly: config.plOwnPiecesOnly,
    boardByMaster: config.boardByMaster,
    plMakesNothing: config.plMakesNothing,
    guestReactions: config.guestReactions,
  };
}

/**
 * The limits as they hold where what keeps the room does not keep its players to them, as a room
 * server of a version older than the one that does: none on the players, and a guest's reactions
 * as the room says, which answer to what keeps the room of their own.
 */
export function withoutPlayerLimits(limits: PlayLimits): PlayLimits {
  return { ...limits, plOwnPiecesOnly: false, boardByMaster: false, plMakesNothing: false };
}

/** Who is asking: the role their seat holds, the user id it goes by, and whether it is in a room. */
export interface PlayReader {
  readonly role: PeerRole;
  readonly userId: string;
  /**
   * Whether the seat is in a room. Outside one, playing alone or before going in, nothing holds a
   * player back, as nobody is kept from the table there.
   */
  readonly inRoom: boolean;
}

/** A piece as the limits read it: who holds it, and whether it is marked as the game master's. */
export interface PieceHolding {
  readonly identifier: string;
  readonly owner: string;
  readonly isNpc: boolean;
}

/**
 * Whose a piece is to the reader: their own; everyone's, held by nobody and not marked as the game
 * master's; the game master's, held by nobody and marked so; or another seat's, held by somebody
 * else, whether a player or the game master, linked now or gone.
 *
 * A piece nobody holds is everyone's in the way the party's sight already counts it (`isPartyEye`):
 * a room read in from a file holds no piece, and a player takes back their own by claiming it.
 */
export type PieceStanding = 'own' | 'everyone' | 'master' | 'another';

/** Whose the piece is to a reader going by a user id; an empty id holds nothing. */
export function pieceStanding(piece: Pick<PieceHolding, 'owner' | 'isNpc'>, userId: string): PieceStanding {
  const owner = piece.owner ?? '';
  if (owner.length < 1) return piece.isNpc ? 'master' : 'everyone';
  return userId.length > 0 && owner === userId ? 'own' : 'another';
}

/** Whether the room's limits hold this reader back at all: only a player in a room. */
function heldBack(reader: PlayReader): boolean {
  return reader.inRoom && reader.role === PeerRole.Player;
}

/** Whether the reader is kept to their own pieces and everyone's. */
function keptToOwnPieces(limits: PlayLimits, reader: PlayReader): boolean {
  return limits.plOwnPiecesOnly && heldBack(reader);
}

/** Whether the piece is one a player kept to their own pieces may still use. */
function isOwnOrEveryones(piece: PieceHolding, reader: PlayReader): boolean {
  const standing = pieceStanding(piece, reader.userId);
  return standing === 'own' || standing === 'everyone';
}

/**
 * Whether a reader may move, turn, rewrite, copy or take away a piece: any role but a guest, and a
 * player kept to their own pieces only their own and everyone's.
 */
export function mayHandlePiece(limits: PlayLimits, reader: PlayReader, piece: PieceHolding): boolean {
  if (!canRoleEdit(reader.role)) return false;
  return !keptToOwnPieces(limits, reader) || isOwnOrEveryones(piece, reader);
}

/**
 * Whether a reader may make `nextOwner` the one who holds a piece, themselves where none is named:
 * any role but a guest, and a player kept to their own pieces only for a piece of their own, which
 * they may give up or hand on, or one of everyone's, which they may take for themselves alone. It
 * answers as the room server answers, by the piece's own holder.
 */
export function mayClaimPiece(
  limits: PlayLimits,
  reader: PlayReader,
  piece: PieceHolding,
  nextOwner: string = reader.userId
): boolean {
  if (!canRoleEdit(reader.role)) return false;
  if (!keptToOwnPieces(limits, reader)) return true;
  const standing = pieceStanding(piece, reader.userId);
  if (standing === 'own') return true;
  return standing === 'everyone' && reader.userId.length > 0 && nextOwner === reader.userId;
}

/**
 * Whether a reader may say lines as a piece: a player kept to their own pieces only as their own and
 * everyone's, and every other reader as they always might.
 */
export function maySpeakAs(limits: PlayLimits, reader: PlayReader, piece: PieceHolding): boolean {
  return !keptToOwnPieces(limits, reader) || isOwnOrEveryones(piece, reader);
}

/**
 * Whether the room lets a reader take a piece up as one of theirs to work, as a hotbar slot acts as one
 * and the eye walks one in first person: a player kept to their own pieces only their own and
 * everyone's, and every other reader any. Which pieces a reader works at all, their own and those
 * nobody holds, is the piece's to say (`isControllableByUser`); this says only what the room keeps back.
 */
export function mayTakeUpPiece(limits: PlayLimits, reader: PlayReader, piece: PieceHolding): boolean {
  return !keptToOwnPieces(limits, reader) || isOwnOrEveryones(piece, reader);
}

/** Whether a reader may change the board: any role but a guest, and not a player where only the game master does. */
export function mayEditBoard(limits: PlayLimits, reader: PlayReader): boolean {
  if (!canRoleEdit(reader.role)) return false;
  return !(limits.boardByMaster && heldBack(reader));
}

/**
 * What a reader sets out to make: a character of their own brought in, from the character maker, a
 * sheet imported or a file of one, which becomes theirs; a range laid to aim from a piece; or any
 * other thing put in the room, a copy included.
 */
export type Making = 'own-character' | 'range' | 'thing';

/** Every making there is, as a reader may be let make one and not another. */
export const MAKINGS: readonly Making[] = ['own-character', 'range', 'thing'];

/**
 * Whether a reader may make something: any role but a guest, and a player offered nothing to make
 * still a character of their own and a range.
 */
export function mayMake(limits: PlayLimits, reader: PlayReader, making: Making): boolean {
  if (!canRoleEdit(reader.role)) return false;
  return making !== 'thing' || !(limits.plMakesNothing && heldBack(reader));
}

/**
 * Whether a reader may bring a room in from a file, or anything kept as the room's own, as its
 * settings and its lists: any role but a guest, and a player held to none of the room's limits on
 * them. A room brought in throws away the board, every seat's pieces and what the game master set,
 * and puts in what the file holds, so a player kept to their own pieces, from the board or from
 * making things may not, whatever the file holds.
 */
export function mayBringInRoom(limits: PlayLimits, reader: PlayReader): boolean {
  if (!canRoleEdit(reader.role)) return false;
  return !(heldBack(reader) && (limits.plOwnPiecesOnly || limits.boardByMaster || limits.plMakesNothing));
}

/**
 * Whether a reader may put stamps on lines: any role but a guest, and a guest too where the room lets
 * guests react. Taking back a stamp one put on is not held to it.
 */
export function mayReact(limits: PlayLimits, reader: PlayReader): boolean {
  return reader.role !== PeerRole.Guest || limits.guestReactions;
}

/**
 * What an object is to the limits: a piece, which answers as the piece given does; part of the
 * board; or anything else, held to no limit past the reader's role.
 */
export type LimitSubject =
  { readonly kind: 'piece'; readonly piece: PieceHolding } | { readonly kind: 'board' } | { readonly kind: 'other' };

/**
 * Whether a reader may move, turn, rewrite, copy or take away what an object is to the limits: a piece
 * as {@link mayHandlePiece} says, the board as {@link mayEditBoard} says, and anything else where the
 * reader's role may change the table.
 */
export function mayHandle(limits: PlayLimits, reader: PlayReader, subject: LimitSubject): boolean {
  switch (subject.kind) {
    case 'piece':
      return mayHandlePiece(limits, reader, subject.piece);
    case 'board':
      return mayEditBoard(limits, reader);
    default:
      return canRoleEdit(reader.role);
  }
}
