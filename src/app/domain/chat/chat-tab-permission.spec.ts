import { canManageTab, canSpeakInTab, canViewTab, ChatTabPermission } from '@axe/domain/chat/chat-tab-permission';
import { PeerRole } from '@axe/domain/peer/peer-role';

const tab = (overrides: Partial<ChatTabPermission> = {}): ChatTabPermission => ({
  plCanView: true,
  plCanSpeak: true,
  guestCanView: true,
  guestCanSpeak: false,
  ...overrides,
});

/** A seat of a role, chosen for nothing. */
const seat = (role: PeerRole, userId = 'somebody') => ({ role, userId });

describe('chat-tab-permission', () => {
  it('lets the GM view and speak in any tab', () => {
    const locked = tab({ plCanView: false, plCanSpeak: false, guestCanView: false, guestCanSpeak: false });
    expect(canViewTab(locked, seat(PeerRole.GameMaster))).toBe(true);
    expect(canSpeakInTab(locked, seat(PeerRole.GameMaster))).toBe(true);
  });

  it('applies the player flags for the player role', () => {
    expect(canViewTab(tab({ plCanView: false }), seat(PeerRole.Player))).toBe(false);
    expect(canViewTab(tab({ plCanView: true }), seat(PeerRole.Player))).toBe(true);
    expect(canSpeakInTab(tab({ plCanSpeak: false }), seat(PeerRole.Player))).toBe(false);
    expect(canSpeakInTab(tab({ plCanSpeak: true }), seat(PeerRole.Player))).toBe(true);
  });

  it('nobody may speak in the system tab', () => {
    const system = tab({ isSystemTab: true, plCanSpeak: true, guestCanSpeak: true });
    expect(canSpeakInTab(system, seat(PeerRole.GameMaster))).toBe(false);
    expect(canSpeakInTab(system, seat(PeerRole.Player))).toBe(false);
    expect(canSpeakInTab(system, seat(PeerRole.Guest))).toBe(false);
    expect(canViewTab(system, seat(PeerRole.Player))).toBe(true);
  });

  it('applies the guest flags for the guest role (default: view yes, speak no)', () => {
    expect(canViewTab(tab(), seat(PeerRole.Guest))).toBe(true);
    expect(canSpeakInTab(tab(), seat(PeerRole.Guest))).toBe(false);
    expect(canViewTab(tab({ guestCanView: false }), seat(PeerRole.Guest))).toBe(false);
    expect(canSpeakInTab(tab({ guestCanSpeak: true }), seat(PeerRole.Guest))).toBe(true);
  });

  it('lets a role manage only a tab it may read, and a guest none', () => {
    const closed = tab({ plCanView: false, plCanSpeak: false, guestCanView: false });
    expect(canManageTab(closed, seat(PeerRole.GameMaster))).toBe(true);
    expect(canManageTab(closed, seat(PeerRole.Player))).toBe(false);
    expect(canManageTab(tab(), seat(PeerRole.Player))).toBe(true);
    expect(canManageTab(tab(), seat(PeerRole.Guest))).toBe(false);
  });

  describe('a tab whose readers were chosen one by one', () => {
    const closed = { plCanView: false, plCanSpeak: false, guestCanView: false, guestCanSpeak: false };
    const secret = tab({ ...closed, readers: 'akira haru' });

    it('is read and spoken in by those chosen, whatever their role, and by the game master', () => {
      for (const one of [seat(PeerRole.Player, 'akira'), seat(PeerRole.Guest, 'haru'), seat(PeerRole.GameMaster)]) {
        expect(canViewTab(secret, one)).toBe(true);
        expect(canSpeakInTab(secret, one)).toBe(true);
      }
    });

    it('is kept from everyone else, a seat without an id and one whose id is part of a reader’s among them', () => {
      for (const userId of ['mina', '', 'aki', 'akira haru']) {
        expect(canViewTab(secret, seat(PeerRole.Player, userId))).toBe(false);
        expect(canSpeakInTab(secret, seat(PeerRole.Guest, userId))).toBe(false);
      }
    });

    it('is kept from all but the game master by a version that reads the roles alone', () => {
      expect([secret.plCanView, secret.guestCanView]).toEqual([false, false]);
    });

    it('is managed by a player among those chosen, and by no guest', () => {
      expect(canManageTab(secret, seat(PeerRole.Player, 'akira'))).toBe(true);
      expect(canManageTab(secret, seat(PeerRole.Guest, 'haru'))).toBe(false);
      expect(canManageTab(secret, seat(PeerRole.Player, 'mina'))).toBe(false);
    });
  });
});
