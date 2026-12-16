import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { Network } from '@axe/core/network/network';
import { localDispatch, VOICE_CHANGED } from '@axe/core/network/network-messaging';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { getMyPeerId, setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { SERVER_FEATURE_VERSIONS } from '@axe/core/network/server/protocol-versions';
import { objectChanged$ } from '@axe/core/sync/object-event-extension';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { NO_PLAY_LIMITS } from '@axe/domain/peer/play-limits';
import { beMyself } from '@axe/testing/peer-context-stub';

const CURSOR_ID = 'role-permission-spec-cursor';

function setMyRole(role: PeerRole | null) {
  PeerCursor.myCursor = (
    role == null ? null : ({ identifier: CURSOR_ID, role, isGameMaster: role === PeerRole.GameMaster } as PeerCursor)
  )!;
}

describe('RolePermissionService', () => {
  let service: RolePermissionService;
  const original = PeerCursor.myCursor;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [ObjectChangeService] });
    service = TestBed.inject(RolePermissionService);
  });

  afterEach(() => {
    PeerCursor.myCursor = original;
  });

  it('treats a missing cursor as the default player role', () => {
    setMyRole(null);
    expect(service.role()).toBe(PeerRole.Player);
    expect(service.isGameMaster()).toBe(false);
    expect(service.canEditTabletop()).toBe(true);
    expect(service.canSeeHidden()).toBe(false);
  });

  it('offers the menus the voice call only while the room carries it', () => {
    const carries = vi.spyOn(Network, 'carriesVoice', 'get').mockReturnValue(true);
    localDispatch('OPEN_NETWORK', { peerId: 'my-seat' });
    expect(service.menuSeat().calls).toBe(true);

    carries.mockReturnValue(false);
    localDispatch(VOICE_CHANGED, true);
    expect(service.menuSeat().calls).toBe(false);
    carries.mockRestore();
  });

  it('lets the game master edit and see hidden info', () => {
    setMyRole(PeerRole.GameMaster);
    expect(service.isGameMaster()).toBe(true);
    expect(service.canEditTabletop()).toBe(true);
    expect(service.canSeeHidden()).toBe(true);
    expect(service.canEditShared()).toBe(true);
  });

  it('lets a player edit but not see hidden info', () => {
    setMyRole(PeerRole.Player);
    expect(service.canEditTabletop()).toBe(true);
    expect(service.canSeeHidden()).toBe(false);
    expect(service.canEditShared()).toBe(false);
  });

  it('blocks a guest from editing and seeing hidden info', () => {
    setMyRole(PeerRole.Guest);
    expect(service.canEditTabletop()).toBe(false);
    expect(service.canSeeHidden()).toBe(false);
  });

  it('answers for the new role straight after it changes, before the room has announced it', () => {
    setMyRole(PeerRole.Player);
    expect(service.canEditTabletop()).toBe(true);

    setMyRole(PeerRole.Guest);

    expect(service.canEditTabletop()).toBe(false);
  });

  it('is followed by a computed once the change of role is announced', () => {
    setMyRole(PeerRole.Player);
    const mayEdit = computed(() => service.canEditTabletop());
    expect(mayEdit()).toBe(true);

    setMyRole(PeerRole.Guest);
    objectChanged$.emit({ identifier: CURSOR_ID, aliasName: PeerCursor.aliasName, isSendFromSelf: true });

    expect(mayEdit()).toBe(false);
  });

  describe('the limits the room puts on its players and guests', () => {
    const made: { destroy(): void }[] = [];
    let serverVersion: number | null;

    function seatIn(room: boolean): void {
      const me = { ...beMyself('me'), isRoom: room, roomId: room ? 'limits-room' : '' } as IPeerContext;
      setPeerContextProvider({ peerContext: me, peerContexts: [me], peerIds: [me.peerId], peerId: me.peerId });
    }

    function config(): Config {
      const held = ObjectStore.instance.get<Config>('Config');
      if (held) return held;
      const fresh = new Config('Config');
      fresh.initialize();
      made.push(fresh);
      return fresh;
    }

    function pieceOf(owner: string, isNpc = false): GameCharacter {
      const piece = new GameCharacter();
      piece.initialize();
      piece.owner = owner;
      piece.isNpc = isNpc;
      made.push(piece);
      return piece;
    }

    function limitAll(on: boolean): void {
      const held = config();
      held.plOwnPiecesOnly = on;
      held.boardByMaster = on;
      held.plMakesNothing = on;
      held.guestReactions = on;
      TestBed.inject(ObjectChangeService).notifyChanged('Config');
    }

    beforeEach(() => {
      serverVersion = null;
      vi.spyOn(Network, 'serverProtocolVersion', 'get').mockImplementation(() => serverVersion);
      vi.spyOn(Network, 'transport', 'get').mockImplementation(() => (serverVersion === null ? 'skyway' : 'server'));
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [ObjectChangeService] });
      service = TestBed.inject(RolePermissionService);
      seatIn(true);
    });

    afterEach(() => {
      if (ObjectStore.instance.get<Config>('Config')) limitAll(false);
      for (const object of made.splice(0)) object.destroy();
      vi.restoreAllMocks();
    });

    it('are none before the room has its settings, and asking makes none', () => {
      ObjectStore.instance.get<Config>('Config')?.destroy();
      Config.forget();

      expect(service.limits()).toEqual(NO_PLAY_LIMITS);
      expect(ObjectStore.instance.get<Config>('Config')).toBeNull();
    });

    it('are followed by a computed as the game master changes them', () => {
      setMyRole(PeerRole.Player);
      limitAll(false);
      const answers = computed(() => [service.canEditBoard(), service.canMake('thing')]);
      expect(answers()).toEqual([true, true]);

      limitAll(true);

      expect(answers()).toEqual([false, false]);
    });

    it('hold a player back in a room, and nobody out of one, nor the game master or a guest past their role', () => {
      limitAll(true);
      const theirs = pieceOf('someone');
      const answers = () => [
        service.canHandle(theirs),
        service.canSpeakAs(theirs),
        service.canClaim(theirs),
        service.canEditBoard(),
        service.canMake('thing'),
      ];

      setMyRole(PeerRole.Player);
      expect(answers()).toEqual([false, false, false, false, false]);
      setMyRole(PeerRole.GameMaster);
      expect(answers()).toEqual([true, true, true, true, true]);
      setMyRole(PeerRole.Guest);
      expect(answers()).toEqual([false, true, false, false, false]);

      seatIn(false);
      setMyRole(PeerRole.Player);
      expect(answers()).toEqual([true, true, true, true, true]);
    });

    it('let a player kept to their own pieces use their own and everyone’s, and take only everyone’s for themselves', () => {
      limitAll(true);
      setMyRole(PeerRole.Player);
      const pieces = [pieceOf('me'), pieceOf(''), pieceOf('', true), pieceOf('someone')];

      expect(pieces.map((piece) => service.canHandle(piece))).toEqual([true, true, false, false]);
      expect(pieces.map((piece) => service.canSpeakAs(piece))).toEqual([true, true, false, false]);
      expect(pieces.map((piece) => service.canClaim(piece))).toEqual([true, true, false, false]);
      expect(pieces.map((piece) => service.canClaim(piece, 'someone-else'))).toEqual([true, false, false, false]);
      expect((['own-character', 'range', 'thing'] as const).map((making) => service.canMake(making))).toEqual([
        true,
        true,
        false,
      ]);
    });

    it('let a player kept from making things make something still, as the dock and the menus offer it, and a guest nothing', () => {
      limitAll(true);
      setMyRole(PeerRole.Player);
      expect([service.canMake('thing'), service.canMakeAnything(), service.menuSeat().makes]).toEqual([
        false,
        true,
        true,
      ]);

      setMyRole(PeerRole.Guest);
      expect([service.canMakeAnything(), service.menuSeat().makes]).toEqual([false, false]);
    });

    it('let a player kept to their own pieces take up only their own and everyone’s, a part as its body', () => {
      limitAll(true);
      const pieces = [pieceOf('me'), pieceOf(''), pieceOf('', true), pieceOf('someone')];
      const body = pieceOf('', true);
      body.location.name = 'table';
      const part = pieceOf('');
      part.ridingOn = body.identifier;
      part.rideSeat = 'part';
      const takesUp = () => [...pieces, part].map((piece) => service.canTakeUp(piece));

      setMyRole(PeerRole.Player);
      expect(takesUp()).toEqual([true, true, false, false, false]);
      setMyRole(PeerRole.GameMaster);
      expect(takesUp()).toEqual([true, true, true, false, true]);

      limitAll(false);
      setMyRole(PeerRole.Player);
      expect(takesUp()).toEqual([true, true, true, false, true]);
    });

    it('are followed by a computed as a piece changes hands', () => {
      limitAll(true);
      setMyRole(PeerRole.Player);
      const piece = pieceOf('someone');
      const mayHandle = computed(() => service.canHandle(piece));
      expect(mayHandle()).toBe(false);

      piece.owner = 'me';
      TestBed.inject(ObjectChangeService).notifyChanged(piece.identifier);

      expect(mayHandle()).toBe(true);
    });

    it('let a guest react only where the room lets guests, and take stamps back whatever it says', () => {
      setMyRole(PeerRole.Guest);
      limitAll(false);
      expect([service.canReact(), service.canTakeBackReactions()]).toEqual([false, true]);

      limitAll(true);
      expect([service.canReact(), service.canTakeBackReactions()]).toEqual([true, true]);

      setMyRole(PeerRole.Player);
      limitAll(false);
      expect([service.canReact(), service.canTakeBackReactions()]).toEqual([true, true]);
    });

    it('keep a guest from reacting and taking back on a room server too old to keep it, and no other role', () => {
      limitAll(true);
      const answers = computed(() => [service.canReact(), service.canTakeBackReactions()]);
      setMyRole(PeerRole.Guest);

      serverVersion = SERVER_FEATURE_VERSIONS.guestReactions - 1;
      localDispatch('OPEN_NETWORK', { peerId: 'me-peer' });
      expect(answers()).toEqual([false, false]);
      setMyRole(PeerRole.Player);
      expect([service.canReact(), service.canTakeBackReactions()]).toEqual([true, true]);

      setMyRole(PeerRole.Guest);
      serverVersion = SERVER_FEATURE_VERSIONS.guestReactions;
      localDispatch('PEER_RECONNECT', { peerId: 'me-peer', state: 'recovered' });
      expect(answers()).toEqual([true, true]);
    });

    it('hold no player back on a room server too old to keep the limits, and do once it lets the seat in at one', () => {
      limitAll(true);
      setMyRole(PeerRole.Player);
      const theirs = pieceOf('someone');
      const answers = computed(() => [
        service.canHandle(theirs),
        service.canSpeakAs(theirs),
        service.canEditBoard(),
        service.canMake('thing'),
      ]);

      serverVersion = SERVER_FEATURE_VERSIONS.playLimits - 1;
      localDispatch('OPEN_NETWORK', { peerId: 'me-peer' });
      expect(answers()).toEqual([true, true, true, true]);
      expect(service.limits().guestReactions).toBe(true);

      serverVersion = SERVER_FEATURE_VERSIONS.playLimits;
      localDispatch('PEER_RECONNECT', { peerId: 'me-peer', state: 'recovered' });
      expect(answers()).toEqual([false, false, false, false]);
    });
  });

  describe('the seat a peer sits in', () => {
    afterEach(() => vi.restoreAllMocks());

    it('answers for a peer by its seat’s role, and nothing for a peer with no seat here', () => {
      const roles: Record<string, PeerRole> = {
        gm: PeerRole.GameMaster,
        player: PeerRole.Player,
        guest: PeerRole.Guest,
      };
      vi.spyOn(PeerCursor, 'findByPeerId').mockImplementation((peerId) =>
        roles[peerId] ? ({ role: roles[peerId] } as PeerCursor) : null
      );

      expect(['gm', 'player', 'guest', 'nobody'].map((peer) => service.canPeerEditTabletop(peer))).toEqual([
        true,
        true,
        false,
        false,
      ]);
      expect(['gm', 'player', 'guest', 'nobody'].map((peer) => service.canPeerSeeHidden(peer))).toEqual([
        true,
        false,
        false,
        false,
      ]);
    });

    it('answers for what this device sent itself by this seat’s own role, though its cursor is not found by it', () => {
      vi.spyOn(PeerCursor, 'findByPeerId').mockReturnValue(null);
      setMyRole(PeerRole.GameMaster);

      expect(service.canPeerSeeHidden(getMyPeerId())).toBe(true);
      expect(service.canPeerEditTabletop(getMyPeerId())).toBe(true);
    });
  });
});
