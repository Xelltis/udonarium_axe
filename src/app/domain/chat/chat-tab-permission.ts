import { recipientsOf } from '@axe/domain/chat/whisper-recipients';
import { canRoleEdit, PeerRole } from '@axe/domain/peer/peer-role';

export interface ChatTabPermission {
  plCanView: boolean;
  plCanSpeak: boolean;
  guestCanView: boolean;
  guestCanSpeak: boolean;
  /**
   * The user ids let read and speak in the tab one by one, whatever their role is let do, written as
   * `writeRecipients` writes them; none where the roles alone settle it.
   */
  readers?: string;
  isSystemTab?: boolean;
}

/** Who a tab is asked about: a seat's role and its user id, as a peer's cursor holds them. */
export interface ChatTabSeat {
  readonly role: PeerRole;
  readonly userId: string;
}

/** Whether a tab's readers were chosen one by one rather than left to their roles. */
export function hasChosenReaders(tab: Pick<ChatTabPermission, 'readers'>): boolean {
  return recipientsOf(tab.readers).length > 0;
}

/** Whether a user is among those chosen to read a tab. */
export function isChosenReader(tab: Pick<ChatTabPermission, 'readers'>, userId: string): boolean {
  return recipientsOf(tab.readers).includes(userId);
}

/**
 * Whether a seat may read a tab. The game master reads every tab, and so does a seat chosen to read
 * it; any other goes by what the tab lets its role do.
 */
export function canViewTab(tab: ChatTabPermission, seat: ChatTabSeat): boolean {
  if (seat.role === PeerRole.GameMaster || isChosenReader(tab, seat.userId)) return true;
  return seat.role === PeerRole.Guest ? tab.guestCanView : tab.plCanView;
}

/**
 * Whether a seat may speak in a tab. Nobody speaks in the system tab; elsewhere the game master
 * speaks anywhere, a seat chosen to read a tab speaks in it, and any other goes by what the tab lets
 * its role do.
 */
export function canSpeakInTab(tab: ChatTabPermission, seat: ChatTabSeat): boolean {
  // It is a noticeboard, which nobody writes on, the game master included.
  if (tab.isSystemTab) return false;
  if (seat.role === PeerRole.GameMaster || isChosenReader(tab, seat.userId)) return true;
  return seat.role === PeerRole.Guest ? tab.guestCanSpeak : tab.plCanSpeak;
}

/**
 * Whether a seat may manage a tab: rename it, move it, delete it, save it and clear its log. Only a
 * role that may change the room may, and only for a tab the seat may read, so that what is kept from
 * it is neither shown to it nor in its reach. The game master manages every tab.
 */
export function canManageTab(tab: ChatTabPermission, seat: ChatTabSeat): boolean {
  return canRoleEdit(seat.role) && canViewTab(tab, seat);
}
