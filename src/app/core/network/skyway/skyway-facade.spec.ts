import { Logger as AppLogger } from '@axe/core/logging/logger';
import { PeerContext } from '@axe/core/network/peer-context';
import { PeerReconnectScheduler } from '@axe/core/network/peer-reconnect-scheduler';
import { RoomInfo } from '@axe/core/network/room-info';
import { ROOM_REJOIN_GAVE_UP_ERROR, RoomRejoinGaveUpError } from '@axe/core/network/skyway/room-rejoin';
import {
  MEMBER_KEEPALIVE,
  SAME_NAME_MEMBER_WAIT_MS,
  SameNameWaitCancelledError,
} from '@axe/core/network/skyway/same-name-member';
import { SkyWayBackend } from '@axe/core/network/skyway/skyway-backend';
import { SkyWayFacade } from '@axe/core/network/skyway/skyway-facade';
import { Channel, LocalDataStream, SkyWayChannel, SkyWayContext, SkyWayStreamFactory } from '@skyway-sdk/core';

describe('SkyWayFacade', () => {
  it('is exported', () => {
    expect(SkyWayFacade).toBeDefined();
  });

  it('the properties it starts with', () => {
    const facade = new SkyWayFacade();
    expect(facade.url).toBe('');
    expect(facade.peer).toBeDefined();
    expect(facade.isOpen).toBe(false);
  });

  describe('leaveImmediately', () => {
    it('carries its methods', () => {
      const facade = new SkyWayFacade();
      expect(typeof facade.leaveImmediately).toBe('function');
    });

    it('survives with neither member set', () => {
      const facade = new SkyWayFacade();
      expect(() => facade.leaveImmediately()).not.toThrow();
    });
  });

  describe('rejoinAfterLeave', () => {
    it('carries its methods', () => {
      const facade = new SkyWayFacade();
      expect(typeof facade.rejoinAfterLeave).toBe('function');
    });

    it('returns early with no context', async () => {
      const facade = new SkyWayFacade();
      await expect(facade.rejoinAfterLeave()).resolves.toBeUndefined();
    });

    it('clears a member that has left before rejoining', async () => {
      const facade = new SkyWayFacade();
      // set up a member that has left
      (facade as unknown as Record<string, unknown>).roomPerson = { state: 'left' };
      (facade as unknown as Record<string, unknown>).lobbyPerson = { state: 'left' };
      // returns early with no context and nothing goes wrong
      await expect(facade.rejoinAfterLeave()).resolves.toBeUndefined();
    });
  });
});

describe('letting go of subscriptions', () => {
  type Held = { id: string; publication: { id: string } };

  function facadeHolding(subscriptions: Held[], unsubscribe: (id: string) => Promise<void>) {
    const facade = new SkyWayFacade();
    (facade as unknown as Record<string, unknown>).roomPerson = { state: 'joined', subscriptions, unsubscribe };
    return facade;
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('asks SkyWay once for a subscription let go of twice, and waits until it is gone', async () => {
    let dropped!: () => void;
    const unsubscribe = vi.fn(() => new Promise<void>((resolve) => (dropped = resolve)));
    const facade = facadeHolding([{ id: 'sub-1', publication: { id: 'pub-1' } }], unsubscribe);
    let settled = 0;

    void facade.releaseSubscription('sub-1').then(() => settled++);
    void facade.releaseSubscriptionsTo('pub-1').then(() => settled++);
    await Promise.resolve();

    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(unsubscribe).toHaveBeenCalledWith('sub-1');
    expect(settled).toBe(0);

    dropped();
    await vi.waitFor(() => expect(settled).toBe(2));
  });

  it('lets go of only the subscriptions to the publication named', async () => {
    const unsubscribe = vi.fn().mockResolvedValue(undefined);
    const facade = facadeHolding(
      [
        { id: 'sub-1', publication: { id: 'pub-1' } },
        { id: 'sub-2', publication: { id: 'pub-2' } },
      ],
      unsubscribe
    );

    await facade.releaseSubscriptionsTo('pub-2');

    expect(unsubscribe.mock.calls).toEqual([['sub-2']]);
  });

  it('asks nothing for a subscription it does not hold, or once it has left the room', async () => {
    const unsubscribe = vi.fn().mockResolvedValue(undefined);
    const facade = facadeHolding([{ id: 'sub-1', publication: { id: 'pub-1' } }], unsubscribe);

    await facade.releaseSubscription('sub-unknown');
    (facade as unknown as { roomPerson: { state: string } }).roomPerson.state = 'left';
    await facade.releaseSubscription('sub-1');
    (facade as unknown as Record<string, unknown>).roomPerson = null;
    await facade.releaseSubscriptionsTo('pub-1');

    expect(unsubscribe).not.toHaveBeenCalled();
  });

  it('resolves, with a warning, when SkyWay refuses', async () => {
    const warned = vi.spyOn(AppLogger, 'warn').mockImplementation(() => {});
    const facade = facadeHolding([{ id: 'sub-1', publication: { id: 'pub-1' } }], () =>
      Promise.reject(new Error('gone'))
    );

    await expect(facade.releaseSubscription('sub-1')).resolves.toBeUndefined();
    expect(warned).toHaveBeenCalledTimes(1);
  });
});

describe('starts with its fields empty', () => {
  it('starts with no context', () => {
    const facade = new SkyWayFacade();
    expect(facade.context).toBeNull();
  });

  it('starts with no open handler', () => {
    const facade = new SkyWayFacade();
    expect(facade.onOpen).toBeNull();
  });

  it('starts with no close handler', () => {
    const facade = new SkyWayFacade();
    expect(facade.onClose).toBeNull();
  });
});

describe('clearing away the listeners', () => {
  it('drops the close listeners on leaving the lobby', async () => {
    const removeAllListenersSpy = vi.fn();
    const disposeSpy = vi.fn();

    const facade = new SkyWayFacade();
    (facade as unknown as Record<string, unknown>).lobby = {
      onClosed: { removeAllListeners: removeAllListenersSpy },
      dispose: disposeSpy,
    };

    await (facade as unknown as { leaveLobbyChannel: () => Promise<void> }).leaveLobbyChannel();

    expect(removeAllListenersSpy).toHaveBeenCalled();
    expect(disposeSpy).toHaveBeenCalled();
    expect((facade as unknown as Record<string, unknown>).lobby).toBeNull();
  });

  it('drops the subscription listeners on closing the room stream', async () => {
    const removeAllListenersSpy = vi.fn();
    const unpublishSpy = vi.fn();

    const facade = new SkyWayFacade();
    (facade as unknown as Record<string, unknown>).publication = {
      onSubscribed: { removeAllListeners: removeAllListenersSpy },
    };
    (facade as unknown as Record<string, unknown>).roomPerson = { state: 'joined', unpublish: unpublishSpy };

    await (facade as unknown as { closeRoomDataStream: () => Promise<void> }).closeRoomDataStream();

    expect(removeAllListenersSpy).toHaveBeenCalled();
    expect(unpublishSpy).toHaveBeenCalled();
    expect((facade as unknown as Record<string, unknown>).publication).toBeNull();
  });

  it('asks no member SkyWay already dropped to take its stream back, which it lost with it', async () => {
    const unpublishSpy = vi.fn();
    const facade = new SkyWayFacade();
    (facade as unknown as Record<string, unknown>).publication = { onSubscribed: { removeAllListeners: vi.fn() } };
    (facade as unknown as Record<string, unknown>).roomPerson = { state: 'left', unpublish: unpublishSpy };

    await (facade as unknown as { closeRoomDataStream: () => Promise<void> }).closeRoomDataStream();

    expect(unpublishSpy).not.toHaveBeenCalled();
    expect((facade as unknown as Record<string, unknown>).publication).toBeNull();
  });
});

describe('joining the room under its own name', () => {
  function roomWith(names: string[]) {
    const listeners = new Set<(event: { member: { name: string } }) => void>();
    const room = {
      members: names.map((name) => ({ name })),
      onMemberLeft: {
        add(callback: (event: { member: { name: string } }) => void) {
          listeners.add(callback);
          return { removeListener: () => listeners.delete(callback) };
        },
      },
      join: vi.fn(async () => ({ onLeft: { add: vi.fn() }, onFatalError: { add: vi.fn() } })),
      leave(name: string) {
        room.members = room.members.filter((member) => member.name !== name);
        for (const listener of [...listeners]) listener({ member: { name } });
      },
    };
    return room;
  }

  function facadeIn(room: ReturnType<typeof roomWith>, abort: AbortController): SkyWayFacade {
    const facade = new SkyWayFacade();
    const peer = PeerContext.parse('me');
    peer.roomId = 'r1';
    Object.assign(facade as unknown as Record<string, unknown>, {
      peer,
      room,
      context: { disposed: false },
      openAbort: abort,
      joinDeadline: Date.now() + SAME_NAME_MEMBER_WAIT_MS,
    });
    return facade;
  }

  const joinRoomPerson = (facade: SkyWayFacade) =>
    (facade as unknown as { joinRoomPerson: () => Promise<void> }).joinRoomPerson();

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('waits for what a reload left under its name to go before joining', async () => {
    const room = roomWith(['me']);
    const joined = joinRoomPerson(facadeIn(room, new AbortController()));

    await vi.advanceTimersByTimeAsync(30_000);
    expect(room.join).not.toHaveBeenCalled();

    room.leave('me');
    await joined;
    expect(room.join).toHaveBeenCalledOnce();
  });

  it('calls the wait off when the open is', async () => {
    const room = roomWith(['me']);
    const abort = new AbortController();
    const joined = joinRoomPerson(facadeIn(room, abort));

    abort.abort();

    await expect(joined).rejects.toBeInstanceOf(SameNameWaitCancelledError);
    expect(room.join).not.toHaveBeenCalled();
  });
});

describe('a token that comes back empty', () => {
  afterEach(() => vi.restoreAllMocks());

  function opening(): { facade: SkyWayFacade; answer: (token: string) => void; done: Promise<void> } {
    let answer: (token: string) => void = () => undefined;
    vi.spyOn(SkyWayBackend.prototype, 'createSkyWayAuthToken').mockReturnValue(
      new Promise((resolve) => (answer = resolve))
    );
    const facade = new SkyWayFacade();
    facade.onFatalError = vi.fn();
    facade.onOpen = vi.fn();
    const done = facade.open(PeerContext.parse('standby'));
    return { facade, answer: (token) => answer(token), done };
  }

  it('is said to be a server error while the connection still opens, which then does not open', async () => {
    const { facade, answer, done } = opening();
    await vi.waitFor(() => expect(SkyWayBackend.prototype.createSkyWayAuthToken).toHaveBeenCalled());

    answer('');
    await done;

    expect(facade.onOpen).not.toHaveBeenCalled();
    expect(facade.isOpen).toBe(false);

    expect(facade.onFatalError).toHaveBeenCalledWith(
      expect.anything(),
      'server-error',
      expect.any(String),
      expect.any(Error)
    );
  });

  it('lets go of a context made after the connection was closed meanwhile', async () => {
    vi.spyOn(SkyWayBackend.prototype, 'createSkyWayAuthToken').mockResolvedValue('token');
    let made: (context: SkyWayContext) => void = () => undefined;
    vi.spyOn(SkyWayContext, 'Create').mockReturnValue(new Promise((resolve) => (made = resolve)));
    const facade = new SkyWayFacade();
    const done = facade.open(PeerContext.parse('standby'));
    await vi.waitFor(() => expect(SkyWayContext.Create).toHaveBeenCalled());

    await facade.close();
    const context = { dispose: vi.fn(), onTokenUpdateReminder: { add: vi.fn() } };
    made(context as unknown as SkyWayContext);
    await done;

    expect(context.dispose).toHaveBeenCalled();
    expect(facade.context).toBeNull();
  });

  it('says nothing of a token it was renewing when the connection was closed meanwhile', async () => {
    const renewals: (() => Promise<void>)[] = [];
    const context = {
      disposed: false,
      dispose: vi.fn(() => (context.disposed = true)),
      updateAuthToken: vi.fn(),
      onTokenUpdateReminder: { add: (renew: () => Promise<void>) => renewals.push(renew) },
      onTokenExpired: { add: vi.fn() },
      onFatalError: { add: vi.fn() },
    };
    vi.spyOn(SkyWayContext, 'Create').mockResolvedValue(context as unknown as SkyWayContext);
    let renewed: (token: string) => void = () => undefined;
    vi.spyOn(SkyWayBackend.prototype, 'createSkyWayAuthToken')
      .mockResolvedValueOnce('token')
      .mockReturnValueOnce(new Promise((resolve) => (renewed = resolve)));
    const facade = new SkyWayFacade();
    facade.onFatalError = vi.fn();
    await facade.open(PeerContext.parse('standby'));

    const renewing = renewals[0]();
    await facade.close();
    renewed('');
    await renewing;

    expect(facade.onFatalError).not.toHaveBeenCalled();
    expect(context.updateAuthToken).not.toHaveBeenCalled();
  });

  it('says nothing once the connection was closed meanwhile, neither an error nor that it opened', async () => {
    const { facade, answer, done } = opening();
    await vi.waitFor(() => expect(SkyWayBackend.prototype.createSkyWayAuthToken).toHaveBeenCalled());

    await facade.close();
    answer('');
    await done;

    expect(facade.onFatalError).not.toHaveBeenCalled();
    expect(facade.onOpen).not.toHaveBeenCalled();
  });
});

describe('a membership SkyWay drops while the seat is in its room', () => {
  /** A SkyWay event as the facade uses it, with a way to raise it. */
  function fakeEvent<T = void>() {
    const listeners = new Set<(event: T) => void>();
    return {
      add(listener: (event: T) => void) {
        listeners.add(listener);
        return { removeListener: () => listeners.delete(listener) };
      },
      removeAllListeners: () => listeners.clear(),
      emit: (event: T) => [...listeners].forEach((listener) => listener(event)),
    };
  }

  type FakeChannel = ReturnType<typeof fakeChannel>;
  type FakePerson = ReturnType<typeof fakePerson>;

  /** What a channel has a member it lets go of become. */
  interface LeavingMember {
    state: 'joined' | 'left';
    onLeft: { emit: (event: void) => void };
  }

  let published = 0;

  /** A member this seat joined a channel as, which leaves when asked or when SkyWay drops it. */
  function fakePerson(channel: { remove(person: LeavingMember): void }, name: string, metadata: string) {
    const person = {
      name,
      metadata,
      state: 'joined' as 'joined' | 'left',
      subscriptions: [],
      onLeft: fakeEvent(),
      onFatalError: fakeEvent<Error>(),
      publish: vi.fn(async () => ({ id: `publication-${++published}`, onSubscribed: fakeEvent() })),
      unpublish: vi.fn(async () => undefined),
      leave: vi.fn(async () => channel.remove(person)),
    };
    return person;
  }

  /** A channel kept by SkyWay under its name, found again by that name after it is let go of. */
  function fakeChannel(name: string) {
    const channel = {
      name,
      members: [] as FakePerson[],
      onClosed: fakeEvent<object>(),
      onMemberJoined: fakeEvent(),
      onMemberLeft: fakeEvent<{ member: FakePerson }>(),
      onMemberListChanged: fakeEvent(),
      onStreamPublished: fakeEvent(),
      dispose: vi.fn(),
      join: vi.fn(async (init: { name: string; metadata: string }) => {
        const person = fakePerson(channel, init.name, init.metadata);
        channel.members.push(person);
        return person;
      }),
      remove(person: FakePerson) {
        channel.members = channel.members.filter((member) => member !== person);
        person.state = 'left';
        person.onLeft.emit();
        channel.onMemberLeft.emit({ member: person });
      },
      /** SkyWay drops the member under the name, as it does one whose keepalive stopped coming. */
      drop(memberName: string) {
        const person = channel.members.find((member) => member.name === memberName);
        if (person) channel.remove(person);
      },
      holds: (memberName: string) => channel.members.filter((member) => member.name === memberName).length,
    };
    return channel;
  }

  const ROOM_PEER_ID = 'abcdefr01ghijklmn-';
  let lobby: FakeChannel;
  let room: FakeChannel;
  let facade: SkyWayFacade;

  async function openInRoom(): Promise<void> {
    const peer = PeerContext.parse(ROOM_PEER_ID);
    peer.roomName = 'Table';
    await facade.open(peer);
    expect(facade.isOpen).toBe(true);
  }

  /** The rooms the lobby lists, as somebody else's lobby would show them. */
  async function listedRoomIds(): Promise<string[]> {
    return RoomInfo.listFromMembers(await facade.listAllLobbyMembers()).map((listed) => listed.id);
  }

  /** The member the seat holds in the room now, as the facade holds it. */
  const roomPerson = () => facade.roomPerson as unknown as FakePerson;

  /** Gives the facade shorter waits between its tries at joining again. */
  const useRejoinWaits = (rejoins: PeerReconnectScheduler) =>
    ((facade as unknown as { rejoins: PeerReconnectScheduler }).rejoins = rejoins);

  beforeEach(() => {
    lobby = fakeChannel('udonarium-lobby-1');
    room = fakeChannel('room');
    const context = {
      disposed: false,
      dispose: vi.fn(() => (context.disposed = true)),
      authToken: { scope: { app: { channels: [{ name: lobby.name }] } } },
      onTokenUpdateReminder: { add: vi.fn() },
      onTokenExpired: { add: vi.fn() },
      onFatalError: fakeEvent<Error>(),
    };
    vi.spyOn(AppLogger, 'warn').mockImplementation(() => {});
    vi.spyOn(AppLogger, 'info').mockImplementation(() => {});
    vi.spyOn(AppLogger, 'error').mockImplementation(() => {});
    vi.spyOn(SkyWayBackend.prototype, 'createSkyWayAuthToken').mockResolvedValue('token');
    vi.spyOn(SkyWayContext, 'Create').mockResolvedValue(context as unknown as SkyWayContext);
    vi.spyOn(SkyWayStreamFactory, 'createDataStream').mockResolvedValue({} as unknown as LocalDataStream);
    vi.spyOn(SkyWayChannel, 'FindOrCreate').mockImplementation(
      async (_context, init) => (init?.name === lobby.name ? lobby : room) as unknown as Channel
    );
    vi.spyOn(SkyWayChannel, 'Find').mockImplementation(async () => lobby as unknown as Channel);

    facade = new SkyWayFacade();
    facade.onRoomRestore = vi.fn();
    facade.onFatalError = vi.fn();
    facade.onClose = vi.fn();
  });

  afterEach(async () => {
    await facade.close();
    vi.restoreAllMocks();
  });

  it('makes every member keep itself alive through keepalives a hidden page sends once a minute', async () => {
    await openInRoom();

    expect(SkyWayContext.Create).toHaveBeenCalledWith('token', { member: { ...MEMBER_KEEPALIVE } });
  });

  it('joins the lobby again under the same name, so that the room is listed again', async () => {
    await openInRoom();
    expect(await listedRoomIds()).toEqual(['r01']);

    lobby.drop(ROOM_PEER_ID);

    await vi.waitFor(() => expect(lobby.holds(ROOM_PEER_ID)).toBe(1));
    expect(await listedRoomIds()).toEqual(['r01']);
    expect(lobby.join).toHaveBeenCalledTimes(2);
    expect(lobby.join).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: ROOM_PEER_ID, metadata: JSON.stringify({ roomName: 'Table' }) })
    );
  });

  it('lets go of the lobby the SDK gave up keeping alive, and joins it again', async () => {
    await openInRoom();
    const givenUp = (facade as unknown as { lobbyPerson: FakePerson }).lobbyPerson;

    givenUp.onFatalError.emit(new Error('updateMemberTtl failed'));

    await vi.waitFor(() => expect(lobby.join).toHaveBeenCalledTimes(2));
    expect(givenUp.leave).toHaveBeenCalledTimes(1);
    expect(lobby.holds(ROOM_PEER_ID)).toBe(1);
  });

  it('joins the room again, publishes a new data stream, and only then has the peers redialled', async () => {
    await openInRoom();
    const before = facade.publication;

    room.drop(ROOM_PEER_ID);
    expect(facade.isRejoiningRoom).toBe(true);
    expect(facade.onRoomRestore).not.toHaveBeenCalled();

    await vi.waitFor(() => expect(facade.onRoomRestore).toHaveBeenCalledTimes(1));
    expect(facade.isRejoiningRoom).toBe(false);
    expect(room.holds(ROOM_PEER_ID)).toBe(1);
    expect(roomPerson().publish).toHaveBeenCalledTimes(1);
    expect(facade.publication).not.toBe(before);
    expect(facade.onFatalError).not.toHaveBeenCalled();
  });

  it('joins the room once for its channel closing and its member dropped together', async () => {
    await openInRoom();

    room.onClosed.emit({});
    room.drop(ROOM_PEER_ID);

    await vi.waitFor(() => expect(facade.onRoomRestore).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(room.join).toHaveBeenCalledTimes(2);
    expect(facade.onRoomRestore).toHaveBeenCalledTimes(1);
  });

  it('joins nothing again that the seat left as its page went away', async () => {
    await openInRoom();

    facade.leaveImmediately();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(room.holds(ROOM_PEER_ID)).toBe(0);
    expect(lobby.holds(ROOM_PEER_ID)).toBe(0);
    expect(room.join).toHaveBeenCalledTimes(1);
    expect(lobby.join).toHaveBeenCalledTimes(1);
    expect(facade.onRoomRestore).not.toHaveBeenCalled();
  });

  it('joins nothing again on closing, though a drop came first', async () => {
    await openInRoom();

    room.drop(ROOM_PEER_ID);
    lobby.drop(ROOM_PEER_ID);
    await facade.close();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(room.join).toHaveBeenCalledTimes(1);
    expect(lobby.join).toHaveBeenCalledTimes(1);
    expect(facade.onRoomRestore).not.toHaveBeenCalled();
  });

  it('tries the room again after the backoff, and ends the session once it is used up', async () => {
    await openInRoom();
    useRejoinWaits(new PeerReconnectScheduler([10, 20], 50));
    const refused = new Error('room refused');
    room.join.mockRejectedValue(refused);

    room.drop(ROOM_PEER_ID);

    await vi.waitFor(() => expect(facade.onFatalError).toHaveBeenCalledTimes(1));
    expect(room.join).toHaveBeenCalledTimes(1 + 3);
    const [, errorType, , error] = vi.mocked(facade.onFatalError!).mock.calls[0];
    expect(errorType).toBe(ROOM_REJOIN_GAVE_UP_ERROR);
    expect(error).toBeInstanceOf(RoomRejoinGaveUpError);
    expect((error as Error).cause).toBe(refused);
    expect(facade.onClose).toHaveBeenCalledTimes(1);
    expect(facade.isOpen).toBe(false);
    expect(facade.onRoomRestore).not.toHaveBeenCalled();
  });

  it('goes on trying the lobby at the steady delay past the backoff, while the seat stays in its room', async () => {
    await openInRoom();
    facade.onLobbyAdrift = vi.fn();
    useRejoinWaits(new PeerReconnectScheduler([10, 20], 30));
    lobby.join.mockRejectedValueOnce(new Error('busy')).mockRejectedValueOnce(new Error('busy'));
    lobby.join.mockRejectedValueOnce(new Error('busy')).mockRejectedValueOnce(new Error('busy'));

    lobby.drop(ROOM_PEER_ID);

    await vi.waitFor(() => expect(lobby.holds(ROOM_PEER_ID)).toBe(1), { timeout: 2000 });
    expect(lobby.join).toHaveBeenCalledTimes(1 + 5);
    expect(facade.onFatalError).not.toHaveBeenCalled();
    expect(facade.isOpen).toBe(true);
    expect(facade.onLobbyAdrift).toHaveBeenCalledTimes(1);
  });

  it('says nothing of the lobby got back into within the backoff', async () => {
    await openInRoom();
    facade.onLobbyAdrift = vi.fn();
    useRejoinWaits(new PeerReconnectScheduler([10, 20], 30));
    lobby.join.mockRejectedValueOnce(new Error('busy')).mockRejectedValueOnce(new Error('busy'));

    lobby.drop(ROOM_PEER_ID);

    await vi.waitFor(() => expect(lobby.holds(ROOM_PEER_ID)).toBe(1), { timeout: 2000 });
    expect(facade.onLobbyAdrift).not.toHaveBeenCalled();
  });
});
