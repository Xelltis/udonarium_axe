import { canRoleEdit, PeerRole } from '@axe/domain/peer/peer-role';
import type { MenuSeat } from '@axe/domain/ui/menu-command';

/**
 * A seat of a role as the menus read it, in a room that keeps it from the board only where `editsBoard`
 * says so: by default, as a room with no limits set does, every role that may change the table may.
 */
export function seatOf(role: PeerRole, editsBoard = canRoleEdit(role)): MenuSeat {
  return { role, editsBoard };
}
