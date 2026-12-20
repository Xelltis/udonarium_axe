import { GameCharacter } from '@axe/domain/character/game-character';
import { canRoleEdit, type PeerRole } from '@axe/domain/peer/peer-role';

/**
 * Whether a line said as `speaker` is said in the piece's own three colours and their bubbles rather
 * than in the seat's: where it is a piece, said by a seat whose role may edit pieces.
 */
export function speaksInPieceColors(speaker: unknown, role: PeerRole): speaker is GameCharacter {
  return speaker instanceof GameCharacter && canRoleEdit(role);
}
