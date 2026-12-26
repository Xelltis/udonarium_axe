import { TestBed } from '@angular/core/testing';
import { EXPEL_MEMBER, ExpelService } from '@axe/application/lobby/expel.service';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { Network } from '@axe/core/network/network';
import { EventContext, localDispatch } from '@axe/core/network/network-messaging';
import { IPeerContext } from '@axe/core/network/peer-context';
import { AuthorityEvent } from '@axe/core/network/server/server-protocol';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { Room } from '@axe/domain/peer/room';
import { RoomBar } from '@axe/domain/peer/room-bar';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ExpelService', () => {
  let service: ExpelService;
  let sent: { eventName: string; data: unknown; to: string | undefined }[];
  let authority: string | null;
  let disconnect: ReturnType<typeof vi.fn<(peer: IPeerContext) => void>>;

  function seat(peerId: string, role: PeerRole): PeerCursor {
    const cursor = new PeerCursor(`cursor-${peerId}`);
    cursor.peerId = peerId;
    cursor.userId = `user-${peerId}`;
    cursor.name = `${peerId}の名前`;
    cursor.role = role;
    cursor.initialize();
    return cursor;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    sent = [];
    authority = null;
    disconnect = vi.fn();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.peerId = 'me';
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    vi.spyOn(Network.instance, 'peerId', 'get').mockReturnValue('me');
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockImplementation(() => authority);
    vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({ isRoom: true } as IPeerContext);
    vi.spyOn(Network.instance, 'disconnect').mockImplementation(disconnect);
    vi.spyOn(Network.instance, 'send').mockImplementation((context, to) => {
      const { eventName, data } = context as EventContext;
      sent.push({ eventName, data, to });
    });
    seat('player', PeerRole.Player);
    seat('other-gm', PeerRole.GameMaster);
    service = TestBed.inject(ExpelService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  const words = () => sent.filter(({ eventName }) => eventName === EXPEL_MEMBER || eventName.endsWith('_REQUEST'));

  it('is the game master’s to do, to anybody in the room but themselves and another game master', () => {
    expect(['player', 'other-gm', 'me', 'nobody'].map((peerId) => service.mayExpel(peerId))).toEqual([
      true,
      false,
      false,
      false,
    ]);

    PeerCursor.myCursor.role = PeerRole.Player;
    expect(service.mayExpel('player')).toBe(false);
    service.expel('player', true);
    expect(words()).toEqual([]);
  });

  it('tells everybody among peers before letting go, and keeps the one who left out of the room', () => {
    service.expel('player', true);
    expect(words()).toEqual([{ eventName: EXPEL_MEMBER, data: { peerId: 'player' }, to: undefined }]);
    expect(disconnect).not.toHaveBeenCalled();

    vi.advanceTimersByTime(2000);
    expect(disconnect.mock.calls.map(([peer]) => peer.peerId)).toEqual(['player']);
    expect(service.isKeptOut('player')).toBe(true);
    expect(service.barred().map(({ name }) => name)).toEqual(['playerの名前']);

    service.admit(service.barred()[0]);
    expect(service.isKeptOut('player')).toBe(false);
  });

  it('keeps nobody out who was only to leave, nor a game master whatever the record says', () => {
    service.expel('player', false);
    vi.advanceTimersByTime(2000);
    expect(disconnect).toHaveBeenCalledOnce();
    expect(service.isKeptOut('player')).toBe(false);

    const bar = new RoomBar();
    bar.peerId = 'other-gm';
    bar.initialize();
    expect(service.isKeptOut('other-gm')).toBe(false);
  });

  it('leaves those kept out of a saved room', () => {
    service.expel('player', true);
    vi.advanceTimersByTime(2000);

    expect(new Room().innerXml()).not.toContain('room-bar');
  });

  it('asks a room server that takes it, which closes the seats and tells of those kept out itself', () => {
    authority = '@authority';
    const supports = vi.spyOn(TestBed.inject(ServerFeaturesService), 'supports').mockReturnValue(false);
    expect(service.mayExpel('player')).toBe(false);

    supports.mockReturnValue(true);
    service.expel('player', true);
    vi.advanceTimersByTime(2000);
    expect(words()).toEqual([
      { eventName: AuthorityEvent.EXPEL_REQUEST, data: { peerId: 'player', bar: true }, to: '@authority' },
    ]);
    expect(disconnect).not.toHaveBeenCalled();
    expect(service.barred()).toEqual([]);

    const members = [{ userId: 'acct_1', name: '通りすがり', barredAt: 5 }, { name: 'no id' }, null];
    localDispatch(AuthorityEvent.BARRED_MEMBERS, { members }, '@authority');
    expect(service.barred()).toEqual([{ key: 'acct_1', name: '通りすがり', barredAt: 5 }]);

    service.admit(service.barred()[0]);
    expect(words().at(-1)).toEqual({
      eventName: AuthorityEvent.ADMIT_REQUEST,
      data: { userId: 'acct_1' },
      to: '@authority',
    });

    localDispatch('OPEN_NETWORK', {});
    expect(service.barred()).toEqual([]);
  });
});
