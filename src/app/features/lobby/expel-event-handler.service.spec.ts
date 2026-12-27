import { TestBed } from '@angular/core/testing';
import { EXPEL_MEMBER, ExpelService } from '@axe/application/lobby/expel.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { Network } from '@axe/core/network/network';
import { LINK_REFUSED, localDispatch } from '@axe/core/network/network-messaging';
import { AuthorityEvent } from '@axe/core/network/server/server-protocol';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { RoomBar } from '@axe/domain/peer/room-bar';
import { ExpelEventHandlerService, REFUSED_WAIT_MS } from '@axe/features/lobby/expel-event-handler.service';
import { NetworkEventHandlerService } from '@axe/features/lobby/network-event-handler.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ExpelEventHandlerService', () => {
  const leaveAsTold = vi.fn<() => void>();
  const letGo = vi.fn<(peerId: string) => void>();
  const refuses = Network.instance.refusesPeer;

  function seat(peerId: string, role: PeerRole): void {
    const cursor = new PeerCursor(`cursor-${peerId}`);
    cursor.peerId = peerId;
    cursor.role = role;
    cursor.initialize();
  }

  beforeEach(() => {
    leaveAsTold.mockReset();
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: NetworkEventHandlerService, useValue: { leaveAsTold } }],
    });
    vi.spyOn(Network.instance, 'peerId', 'get').mockReturnValue('me');
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue(null);
    letGo.mockReset();
    vi.spyOn(TestBed.inject(ExpelService), 'letGo').mockImplementation(letGo);
    for (const [peerId, role] of [
      ['me', PeerRole.Player],
      ['gm', PeerRole.GameMaster],
      ['player', PeerRole.Player],
    ] as const) {
      seat(peerId, role);
    }
    TestBed.inject(ExpelEventHandlerService);
  });

  afterEach(() => {
    Network.instance.refusesPeer = refuses;
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('leaves the room on the game master’s word, and lets go of another who is to leave', () => {
    localDispatch(EXPEL_MEMBER, { peerId: 'player' }, 'gm');
    expect(letGo).toHaveBeenCalledWith('player');
    expect(leaveAsTold).not.toHaveBeenCalled();

    localDispatch(EXPEL_MEMBER, { peerId: 'me' }, 'gm');
    expect(leaveAsTold).toHaveBeenCalledOnce();
  });

  it('follows nobody else’s word, and none about a game master', () => {
    localDispatch(EXPEL_MEMBER, { peerId: 'me' }, 'player');
    localDispatch(EXPEL_MEMBER, { peerId: 'gm' }, 'gm');
    localDispatch(EXPEL_MEMBER, {}, 'gm');

    expect(leaveAsTold).not.toHaveBeenCalled();
    expect(letGo).not.toHaveBeenCalled();
  });

  it('refuses a link with anybody kept out', () => {
    expect(Network.instance.refusesPeer('player')).toBe(false);
    const bar = new RoomBar();
    bar.peerId = 'player';
    bar.initialize();
    expect(Network.instance.refusesPeer('player')).toBe(true);
  });

  describe('coming back into a room it is kept out of', () => {
    let linked: string[];
    let listed: string[];

    beforeEach(() => {
      vi.useFakeTimers();
      linked = [];
      listed = ['gm', 'player'];
      vi.spyOn(Network.instance, 'peerIds', 'get').mockImplementation(() => linked);
      vi.spyOn(Network.instance, 'unreachablePeerIds', 'get').mockImplementation(() => listed);
      vi.spyOn(Network.instance, 'requestedRoomId', 'get').mockReturnValue('room');
      localDispatch('OPEN_NETWORK', { peerId: 'me' });
    });

    afterEach(() => vi.useRealTimers());

    const refusedBy = (peerId: string) => localDispatch(LINK_REFUSED, { peerId });

    it('leaves, told once, as soon as everybody there has refused it', () => {
      refusedBy('gm');
      expect(leaveAsTold).not.toHaveBeenCalled();
      refusedBy('player');
      vi.advanceTimersByTime(REFUSED_WAIT_MS);
      expect(leaveAsTold).toHaveBeenCalledOnce();
    });

    it('leaves where those who have not refused it say nothing for a while, as one long gone does', () => {
      refusedBy('gm');
      vi.advanceTimersByTime(REFUSED_WAIT_MS);
      expect(leaveAsTold).toHaveBeenCalledOnce();
    });

    it('stays where anybody keeps a link with it, whoever refuses', () => {
      refusedBy('player');
      linked = ['gm'];
      listed = ['player'];
      vi.advanceTimersByTime(REFUSED_WAIT_MS);
      refusedBy('player');
      expect(leaveAsTold).not.toHaveBeenCalled();
    });

    it('carries no refusal over into the next room', () => {
      refusedBy('gm');
      localDispatch('OPEN_NETWORK', { peerId: 'me' });
      vi.advanceTimersByTime(REFUSED_WAIT_MS);
      refusedBy('player');
      expect(leaveAsTold).not.toHaveBeenCalled();
    });
  });

  it('says so where a room server turned the request down', () => {
    const show = vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => undefined);
    localDispatch(AuthorityEvent.EXPEL_REJECTED, { peerId: 'player', reason: 'unknown-peer' }, '@authority');
    expect(show).toHaveBeenCalledWith(expect.stringContaining('退室させられませんでした'));
  });
});
