import { TestBed } from '@angular/core/testing';
import { EXPEL_MEMBER, ExpelService } from '@axe/application/lobby/expel.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { Network } from '@axe/core/network/network';
import { localDispatch } from '@axe/core/network/network-messaging';
import { AuthorityEvent } from '@axe/core/network/server/server-protocol';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { RoomBar } from '@axe/domain/peer/room-bar';
import { ExpelEventHandlerService } from '@axe/features/lobby/expel-event-handler.service';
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

  it('says so where a room server turned the request down', () => {
    const show = vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => undefined);
    localDispatch(AuthorityEvent.EXPEL_REJECTED, { peerId: 'player', reason: 'unknown-peer' }, '@authority');
    expect(show).toHaveBeenCalledWith(expect.stringContaining('退室させられませんでした'));
  });
});
