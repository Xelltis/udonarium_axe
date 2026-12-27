import { Logger } from '@axe/core/logging/logger';
import { ConnectionCallback } from '@axe/core/network/connection';
import { IPeerContext, PeerContext } from '@axe/core/network/peer-context';
import { PeerLink } from '@axe/core/network/peer-link';
import { PeerReconnectScheduler } from '@axe/core/network/peer-reconnect-scheduler';
import { CONNECT_DEADLINE_MS, FIRST_WORD_MS, SkyWayConnection } from '@axe/core/network/skyway/skyway-connection';
import { SkyWayVoiceTransport } from '@axe/core/network/skyway/skyway-voice';
import { decompressAsync } from '@axe/core/util/compress';
import * as MessagePack from '@axe/core/util/message-pack';
import { PERF_INBOUND_DRAIN, perfCounters } from '@axe/core/util/perf-counters';
import type { Mock } from 'vitest';

function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** A stream as a test stands one in: only the parts of it the connection reads in that test. */
type StreamStandIn = object;

/** A container of messages as a test hands one in, with what the test marks it by besides. */
interface ContainerStandIn {
  data: Uint8Array;
  ttl: number;
  users?: string[];
  isCompressed?: boolean;
  refused?: boolean;
  seq?: number;
}

/** The way into the lobby and the room as a test stands it in, or reads and sets it on the real one. */
interface FacadeStandIn {
  isOpen: boolean;
  isRejoiningRoom?: boolean;
  peer?: IPeerContext;
  room?: { members: { name?: string }[] };
  close?: () => void;
  open?: () => Promise<void>;
  onLobbyAdrift?: ((peer: IPeerContext) => void) | null;
  onRoomRestore?: ((peer: IPeerContext) => void) | null;
}

/**
 * A connection as these tests reach into it: the private parts they drive, read and stand in for,
 * each typed to take the stand-ins they give it, which hold only what the connection reads of them.
 */
interface ConnectionInsides {
  readonly callback: ConnectionCallback;
  skyWay: FacadeStandIn;
  readonly streams: {
    streams: StreamStandIn[];
    refresh(): void;
    add: (stream: StreamStandIn) => unknown;
    remove: (stream: StreamStandIn) => unknown;
    find: (peerId: string) => unknown;
  };
  reconnectScheduler: PeerReconnectScheduler;
  outboundQueue: Promise<void>;
  readonly trustedPeerIds: Set<string>;
  readonly relayingPeerIds: Map<string, string[]>;
  readonly pendingRelayMapUpdates: Map<string, Promise<void>>;
  readonly maybeUnavailablePeerIds: Set<string>;
  readonly roomPeerIds: string[];
  readonly peerLinks: PeerLink[];
  makeFriendPeer: (userId: string) => Promise<PeerContext>;
  notifyUserList: () => void;
  send(data: unknown, sendTo?: string): void;
  sendBroadcast(container: ContainerStandIn, lane: string): void;
  sendUnicast(container: ContainerStandIn, sendTo: string, lane?: string): void;
  openSkyWay(peer: IPeerContext): Promise<void>;
  connect(peer: IPeerContext): Promise<boolean>;
  connectStream(stream: StreamStandIn): void;
  disconnect(peer: IPeerContext): boolean;
  disconnectStream(stream: StreamStandIn, allowReconnect?: boolean): void;
  close(): void;
  onData(stream: StreamStandIn, container: ContainerStandIn): void;
  onRelay(stream: StreamStandIn, container: ContainerStandIn): void;
  onUpdateUserIds(stream: StreamStandIn, userIds: string[]): Promise<void>;
}

/** A connection as {@link ConnectionInsides} reaches into it. */
function insidesOf(connection: SkyWayConnection): ConnectionInsides {
  return connection as unknown as ConnectionInsides;
}

describe('SkyWayConnection', () => {
  it('is exported', () => {
    expect(SkyWayConnection).toBeDefined();
  });

  it('sets up its properties', () => {
    const conn = new SkyWayConnection();
    expect(conn.callback).toBeDefined();
    expect(conn.bandwidthUsage).toBe(0);
  });

  it("opens the room's voices beside its data, in builds made with the voice call", async () => {
    const transport = await new SkyWayConnection().openVoice();

    expect(transport).toBeInstanceOf(SkyWayVoiceTransport);
    await transport.close();
  });

  describe('opening', () => {
    it('reports a peer that could not be made, in a room or on standby', async () => {
      vi.spyOn(PeerContext, 'create').mockRejectedValue(new Error('no digest'));
      vi.spyOn(PeerContext, 'createRoom').mockRejectedValue(new Error('no room digest'));
      const conn = new SkyWayConnection();
      const errors: string[] = [];
      conn.callback.onError = (_peer, errorType, errorMessage) => errors.push(`${errorType}: ${errorMessage}`);

      conn.openStandby('user');
      conn.open('user', 'abc', 'room', '');
      await flushMicrotasks();

      expect(errors).toEqual(['Error: no digest', 'Error: no room digest']);
      vi.restoreAllMocks();
    });

    it('passes on that the seat could not get back into the lobby', async () => {
      const inside = insidesOf(new SkyWayConnection());
      const facade = Object.assign(inside.skyWay, { open: vi.fn(async () => undefined) });
      const adrift = vi.fn();
      inside.callback.onLobbyAdrift = adrift;
      await inside.openSkyWay(PeerContext.parse('me'));

      facade.onLobbyAdrift!(PeerContext.parse('me'));

      expect(adrift).toHaveBeenCalledTimes(1);
    });
  });

  describe('sending', () => {
    let inside: ConnectionInsides;
    let sent: { data: Uint8Array; isCompressed?: boolean }[];
    let lanes: string[];

    const compressible = () => new Uint8Array(8 * 1024);

    const messagesIn = async (container: { data: Uint8Array; isCompressed?: boolean }) =>
      MessagePack.decode(container.isCompressed ? await decompressAsync(container.data) : container.data) as {
        eventName: string;
        data: { index?: number };
      }[];

    beforeEach(() => {
      inside = insidesOf(new SkyWayConnection());
      Object.defineProperty(inside, 'peers', { get: () => [PeerContext.parse('peer-a')], configurable: true });
      sent = [];
      lanes = [];
      vi.spyOn(inside, 'sendBroadcast').mockImplementation((container: unknown, lane: unknown) => {
        sent.push(container as { data: Uint8Array; isCompressed?: boolean });
        lanes.push(lane as string);
      });
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('still gzips a batch of ordinary messages', async () => {
      inside.send([
        { eventName: 'UPDATE_GAME_OBJECT', data: compressible() },
        { eventName: 'UPDATE_GAME_OBJECT', data: compressible() },
      ]);
      await inside.outboundQueue;

      expect(sent).toHaveLength(1);
      expect(sent[0].isCompressed).toBe(true);
    });

    it('sends a piece of a file as it is and still gzips the rest of its batch', async () => {
      inside.send([
        { eventName: 'FILE_SEND_CHUNK_some-image', data: { index: 0, length: 2, chunk: compressible() } },
        { eventName: 'UPDATE_GAME_OBJECT', data: compressible() },
        { eventName: 'UPDATE_GAME_OBJECT', data: compressible() },
      ]);
      await inside.outboundQueue;

      expect(sent.map((container) => !!container.isCompressed)).toEqual([false, true]);
      expect((await messagesIn(sent[0])).map((m) => m.eventName)).toEqual(['FILE_SEND_CHUNK_some-image']);
      expect((await messagesIn(sent[1])).map((m) => m.eventName)).toEqual(['UPDATE_GAME_OBJECT', 'UPDATE_GAME_OBJECT']);
    });

    it('keeps the order within the pieces of a file and within the rest of a batch that mixes them', async () => {
      const batch: { eventName: string; data: unknown }[] = [
        { eventName: 'START_FILE_TRANSMISSION', data: { taskIdentifier: 'some-image' } },
        { eventName: 'FILE_SEND_CHUNK_some-image', data: { index: 0, length: 3, chunk: compressible() } },
        { eventName: 'FILE_SEND_CHUNK_some-image', data: { index: 1, length: 3, chunk: compressible() } },
        { eventName: 'UPDATE_GAME_OBJECT', data: compressible() },
        { eventName: 'FILE_SEND_CHUNK_some-image', data: { index: 2, length: 3, chunk: compressible() } },
        { eventName: 'DELETE_GAME_OBJECT', data: {} },
      ];
      inside.send(batch);
      await inside.outboundQueue;

      const received: Record<string, { eventName: string; data: { index?: number } }[]> = { control: [], bulk: [] };
      for (const [index, container] of sent.entries()) {
        const messages = await messagesIn(container);
        const carriesPieces = messages.some((m) => m.eventName.startsWith('FILE_SEND_CHUNK_'));
        if (carriesPieces) expect(container.isCompressed).toBeFalsy();
        expect(lanes[index]).toBe(carriesPieces ? 'bulk' : 'control');
        received[lanes[index]].push(...messages);
      }
      expect(received['control'].map((m) => m.eventName)).toEqual([
        'START_FILE_TRANSMISSION',
        'UPDATE_GAME_OBJECT',
        'DELETE_GAME_OBJECT',
      ]);
      expect(received['bulk'].map((m) => m.data.index)).toEqual([0, 1, 2]);
    });

    it('hands the start of a transfer to the stream ahead of its first piece', async () => {
      inside.send([
        { eventName: 'START_FILE_TRANSMISSION', data: { taskIdentifier: 'some-image' } },
        { eventName: 'FILE_SEND_CHUNK_some-image', data: { index: 0, length: 1, chunk: compressible() } },
      ]);
      await inside.outboundQueue;

      expect(lanes).toEqual(['control', 'bulk']);
      expect((await messagesIn(sent[0])).map((m) => m.eventName)).toEqual(['START_FILE_TRANSMISSION']);
    });

    it('hands a piece of a file sent on its own to the stream as bulk, and any other lone message as control', async () => {
      inside.send([{ eventName: 'FILE_SEND_CHUNK_some-image', data: { index: 0, length: 1, chunk: compressible() } }]);
      inside.send([{ eventName: 'UPDATE_GAME_OBJECT', data: compressible() }]);
      inside.send({ eventName: 'UPDATE_GAME_OBJECT', data: compressible() });
      await inside.outboundQueue;

      expect(lanes).toEqual(['bulk', 'control', 'control']);
      expect(sent.map((container) => !!container.isCompressed)).toEqual([false, false, false]);
    });

    it('sends a container in the shape it always had, whichever lane it goes by', async () => {
      inside.send([
        { eventName: 'FILE_SEND_CHUNK_some-image', data: { index: 0, length: 1, chunk: compressible() } },
        { eventName: 'UPDATE_GAME_OBJECT', data: compressible() },
        { eventName: 'UPDATE_GAME_OBJECT', data: compressible() },
      ]);
      await inside.outboundQueue;

      expect(sent.map((container) => Object.keys(container).sort())).toEqual([
        ['data', 'ttl'],
        ['data', 'isCompressed', 'ttl'],
      ]);
    });
  });

  describe('the lane a container goes to a stream by', () => {
    let inside: ConnectionInsides;
    let streamA: { peer: { peerId: string; userId: string }; open: boolean; send: ReturnType<typeof vi.fn> };
    let streamB: { peer: { peerId: string; userId: string }; open: boolean; send: ReturnType<typeof vi.fn> };

    const piece = { eventName: 'FILE_SEND_CHUNK_some-sound', data: { index: 0, length: 2, chunk: new Uint8Array(8) } };
    const update = { eventName: 'UPDATE_GAME_OBJECT', data: {} };

    beforeEach(() => {
      inside = insidesOf(new SkyWayConnection());
      streamA = { peer: { peerId: 'peer-a', userId: 'user-a' }, open: true, send: vi.fn() };
      streamB = { peer: { peerId: 'peer-b', userId: 'user-b' }, open: true, send: vi.fn() };
      inside.streams.streams.push(streamA, streamB);
      inside.streams.refresh();
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('is bulk for a run of pieces of a file to one peer and control for the rest', async () => {
      inside.send([update, piece, piece, update], 'peer-a');
      await inside.outboundQueue;

      expect(streamA.send.mock.calls.map((call) => call[1])).toEqual(['control', 'bulk', 'control']);
      expect(streamB.send).not.toHaveBeenCalled();
    });

    it('is control for what goes to everybody', async () => {
      inside.send([update, update]);
      await inside.outboundQueue;

      expect(streamA.send.mock.calls.map((call) => call[1])).toEqual(['control']);
      expect(streamB.send.mock.calls.map((call) => call[1])).toEqual(['control']);
    });

    it('is control for a container passed on from one peer to another', () => {
      inside.relayingPeerIds.set('peer-a', ['peer-b']);
      const container = { data: MessagePack.encode([update]), ttl: 1 };

      inside.onRelay(streamA, container);

      expect(streamB.send).toHaveBeenCalledExactlyOnceWith(container, 'control');
      expect(streamA.send).not.toHaveBeenCalled();
    });

    it('is control for the list of users', () => {
      inside.notifyUserList();

      expect(streamA.send).toHaveBeenCalledTimes(1);
      expect(streamA.send.mock.calls[0][0].users).toBeDefined();
      expect(streamA.send.mock.calls[0][1]).toBe('control');
      expect(streamB.send.mock.calls[0][1]).toBe('control');
    });
  });

  describe('sending to one peer', () => {
    let inside: ConnectionInsides;

    beforeEach(() => {
      inside = insidesOf(new SkyWayConnection());
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('logs a message dropped for want of an open stream, once for a run of them to one peer', () => {
      const warned = vi.spyOn(Logger, 'warn').mockImplementation(() => {});
      inside.streams.streams.push({ peer: { peerId: 'peer-closed' }, open: false, send: vi.fn() });

      for (let n = 0; n < 5; n++) inside.sendUnicast({ data: new Uint8Array(), ttl: 1 }, 'peer-closed');
      inside.sendUnicast({ data: new Uint8Array(), ttl: 1 }, 'peer-unknown');

      expect(warned).toHaveBeenCalledTimes(2);
      expect(warned.mock.calls[0][0]).toContain('peer-closed');
      expect(warned.mock.calls[1][0]).toContain('peer-unknown');
    });

    it('sends to a peer whose stream is open without a word', () => {
      const warned = vi.spyOn(Logger, 'warn').mockImplementation(() => {});
      const send = vi.fn();
      inside.streams.streams.push({ peer: { peerId: 'peer-open' }, open: true, send });

      inside.sendUnicast({ data: new Uint8Array(), ttl: 1 }, 'peer-open');

      expect(send).toHaveBeenCalledTimes(1);
      expect(warned).not.toHaveBeenCalled();
    });
  });

  describe('the members of the room', () => {
    it('lists the others SkyWay has in the room, once each, with or without a stream', () => {
      const inside = insidesOf(new SkyWayConnection());
      inside.skyWay.peer = PeerContext.parse('me');
      inside.skyWay.room = { members: [{ name: 'me' }, { name: 'peer-a' }, { name: 'peer-a' }, { name: undefined }] };

      expect(inside.roomPeerIds).toEqual(['peer-a']);
    });
  });

  describe('the link to each peer', () => {
    let inside: ConnectionInsides;
    const streamTo = (peerId: string, open: boolean) => ({ peer: PeerContext.parse(peerId), open });

    beforeEach(() => {
      vi.useFakeTimers();
      inside = insidesOf(new SkyWayConnection());
      inside.skyWay.peer = PeerContext.parse('me');
      inside.skyWay.room = { members: [{ name: 'me' }] };
      inside.reconnectScheduler = new PeerReconnectScheduler([10, 20], 30);
      inside.makeFriendPeer = (userId: string) => Promise.resolve(PeerContext.parse(`peer-${userId}`));
      inside.notifyUserList = vi.fn();
    });

    afterEach(() => {
      inside.reconnectScheduler.cancelAll();
      vi.useRealTimers();
    });

    const add = (peerId: string, open: boolean) => {
      inside.streams.streams.push(streamTo(peerId, open));
      inside.streams.refresh();
    };
    const retry = (peerId: string, times: number) => {
      for (let i = 0; i < times; i++) {
        inside.reconnectScheduler.schedule(peerId, () => {});
        inside.reconnectScheduler.cancel(peerId);
      }
    };

    it('lists every peer with a stream and every other member of the room, sorted, once each', () => {
      add('peer-b', true);
      add('peer-a', false);
      inside.skyWay.room!.members.push({ name: 'peer-b' }, { name: 'peer-c' });

      expect(inside.peerLinks.map((link: { peerId: string }) => link.peerId)).toEqual(['peer-a', 'peer-b', 'peer-c']);
    });

    it('is direct for an open stream and reconnecting for one still opening', () => {
      add('peer-a', true);
      add('peer-b', false);

      expect(inside.peerLinks).toEqual([
        { peerId: 'peer-a', state: 'direct' },
        { peerId: 'peer-b', state: 'reconnecting' },
      ]);
    });

    it('keeps a peer between two attempts on the list as reconnecting, though it has no stream', () => {
      retry('peer-a', 1);
      inside.reconnectScheduler.schedule('peer-a', () => {});

      expect(inside.peerLinks).toEqual([{ peerId: 'peer-a', state: 'reconnecting' }]);
    });

    it('is failed for a member of the room past the backoff whom nobody connected lists', () => {
      inside.skyWay.room!.members.push({ name: 'peer-a' });
      retry('peer-a', 3);

      expect(inside.peerLinks).toEqual([{ peerId: 'peer-a', state: 'failed' }]);
    });

    it('is relayed for one past the backoff whom a connected peer lists among its users', async () => {
      inside.skyWay.room!.members.push({ name: 'peer-a' }, { name: 'peer-b' });
      add('peer-b', true);
      retry('peer-a', 3);

      await inside.onUpdateUserIds({ peer: { peerId: 'peer-b' } }, ['b', 'a']);

      expect(inside.peerLinks).toEqual([
        { peerId: 'peer-a', state: 'relayed' },
        { peerId: 'peer-b', state: 'direct' },
      ]);
    });

    it('takes no word from a peer whose own stream is no longer open', async () => {
      inside.skyWay.room!.members.push({ name: 'peer-a' }, { name: 'peer-b' });
      add('peer-b', false);
      retry('peer-a', 3);

      await inside.onUpdateUserIds({ peer: { peerId: 'peer-b' } }, ['b', 'a']);

      expect(inside.peerLinks.find((link: { peerId: string }) => link.peerId === 'peer-a')!.state).toBe('failed');
    });

    it('forgets what a peer listed once its stream is closed', async () => {
      inside.skyWay.room!.members.push({ name: 'peer-a' });
      const stream = { ...streamTo('peer-b', true), disconnect: vi.fn() };
      inside.streams.streams.push(stream);
      inside.streams.refresh();
      await inside.onUpdateUserIds(stream, ['b', 'a']);
      expect(inside.peerLinks.find((link: { peerId: string }) => link.peerId === 'peer-a')!.state).toBe('relayed');

      inside.disconnectStream(stream);

      expect(inside.peerLinks).toEqual([{ peerId: 'peer-a', state: 'failed' }]);
    });
  });

  describe('receiving', () => {
    let inside: ConnectionInsides;
    let received: unknown[][];
    const stream = { peer: { peerId: 'peer-a' } };

    /** A message holding one small number, as MessagePack writes it: a one-item array of it. */
    const numberMessage = (n: number) => ({ data: new Uint8Array([0x91, n]), ttl: 0 });

    beforeEach(() => {
      inside = insidesOf(new SkyWayConnection());
      received = [];
      inside.callback.onData = (_peer: unknown, data: unknown[]) => received.push(data);
    });

    afterEach(() => {
      perfCounters.enabled = false;
      perfCounters.clear();
      vi.restoreAllMocks();
    });

    it('hands over what arrives together in a task or two rather than a task each', async () => {
      perfCounters.enabled = true;
      perfCounters.clear();
      for (let n = 0; n < 100; n++) inside.onData(stream, numberMessage(n));

      await vi.waitFor(() => expect(received).toHaveLength(100));

      expect(perfCounters.drain().get(PERF_INBOUND_DRAIN) ?? 0).toBeLessThan(10);
    });

    it('hands the messages over in the order they arrived', async () => {
      for (let n = 0; n < 20; n++) inside.onData(stream, numberMessage(n));

      await vi.waitFor(() => expect(received).toHaveLength(20));

      expect(received.map(([n]) => n)).toEqual([...Array(20).keys()]);
    });

    it('drops a message it cannot read and carries on with the ones behind it', async () => {
      vi.spyOn(Logger, 'error').mockImplementation(() => {});
      inside.onData(stream, { data: new Uint8Array([0xc1]), ttl: 0 });
      inside.onData(stream, numberMessage(7));

      await vi.waitFor(() => expect(received).toEqual([[7]]));
    });

    it('carries on with the messages behind one whose handling throws', async () => {
      const logged = vi.spyOn(Logger, 'error').mockImplementation(() => {});
      inside.callback.onData = (_peer: unknown, data: unknown[]) => {
        if (data[0] === 3) throw new Error('broken handler');
        received.push(data);
      };
      inside.onData(stream, numberMessage(3));
      inside.onData(stream, numberMessage(7));

      await vi.waitFor(() => expect(received).toEqual([[7]]));
      expect(logged).toHaveBeenCalledTimes(1);
      expect(logged.mock.calls[0][0]).not.toContain('読めなかった');
    });
  });

  describe('leaveImmediately', () => {
    it('carries its methods', () => {
      const conn = new SkyWayConnection();
      expect(typeof conn.leaveImmediately).toBe('function');
    });

    it('survives being used unconnected', () => {
      const conn = new SkyWayConnection();
      expect(() => conn.leaveImmediately()).not.toThrow();
    });
  });

  describe('rejoinAfterLeave', () => {
    it('carries its methods', () => {
      const conn = new SkyWayConnection();
      expect(typeof conn.rejoinAfterLeave).toBe('function');
    });

    it('survives being used unconnected', async () => {
      const conn = new SkyWayConnection();
      await expect(conn.rejoinAfterLeave()).resolves.toBeUndefined();
    });
  });

  describe('onData relay timing', () => {
    let inside: ConnectionInsides;
    let mockStream: { peer: { peerId: string } };
    let callOrder: string[];

    beforeEach(() => {
      inside = insidesOf(new SkyWayConnection());
      mockStream = { peer: { peerId: 'peer-a' } };
      callOrder = [];
    });

    it('relays a container carrying users only once the map has been updated', async () => {
      let resolveUpdate!: () => void;
      const updatePromise = new Promise<void>((r) => {
        resolveUpdate = r;
      });

      vi.spyOn(inside, 'onUpdateUserIds').mockImplementation(() => {
        return updatePromise.then(() => {
          callOrder.push('updateComplete');
        });
      });
      vi.spyOn(inside, 'onRelay').mockImplementation(() => {
        callOrder.push('relay');
      });

      const container = { data: new Uint8Array(), users: ['user-c'], ttl: 1 };
      inside.onData(mockStream, container);

      // relays nothing before the update finishes
      await flushMicrotasks();
      expect(callOrder).not.toContain('relay');

      // relays once the update finishes
      resolveUpdate();
      await flushMicrotasks();
      expect(callOrder).toEqual(['updateComplete', 'relay']);
    });

    it('makes a data-only container arriving mid-update wait for it too', async () => {
      let resolveUpdate!: () => void;
      const updatePromise = new Promise<void>((r) => {
        resolveUpdate = r;
      });

      vi.spyOn(inside, 'onUpdateUserIds').mockImplementation(() => {
        return updatePromise.then(() => {
          callOrder.push('updateComplete');
        });
      });
      vi.spyOn(inside, 'onRelay').mockImplementation(() => {
        callOrder.push('relay');
      });

      // first, a container carrying users, which starts the update
      inside.onData(mockStream, { data: new Uint8Array(), users: ['user-c'], ttl: 1 });

      // second, a data container with no users and time to live
      inside.onData(mockStream, { data: new Uint8Array(), ttl: 1 });

      await flushMicrotasks();
      expect(callOrder).not.toContain('relay');

      resolveUpdate();
      await flushMicrotasks();
      // both relay once the update completes
      expect(callOrder.filter((c) => c === 'relay')).toHaveLength(2);
    });

    it('relays at once with no update pending', () => {
      vi.spyOn(inside, 'onRelay').mockImplementation(() => {
        callOrder.push('relay');
      });

      const container = { data: new Uint8Array(), ttl: 1 };
      inside.onData(mockStream, container);

      expect(callOrder).toEqual(['relay']);
    });

    it('relays even when the update fails', async () => {
      vi.spyOn(inside, 'onUpdateUserIds').mockImplementation(() => {
        return Promise.reject(new Error('makeFriendPeer failed'));
      });
      vi.spyOn(inside, 'onRelay').mockImplementation(() => {
        callOrder.push('relay');
      });

      const container = { data: new Uint8Array(), users: ['user-c'], ttl: 1 };
      inside.onData(mockStream, container);

      await flushMicrotasks();
      expect(callOrder).toEqual(['relay']);
    });

    it('clears the pending update once it finishes', async () => {
      let resolveUpdate!: () => void;
      const updatePromise = new Promise<void>((r) => {
        resolveUpdate = r;
      });

      vi.spyOn(inside, 'onUpdateUserIds').mockImplementation(() => updatePromise);
      vi.spyOn(inside, 'onRelay').mockImplementation(() => {});

      const container = { data: new Uint8Array(), users: ['user-c'], ttl: 1 };
      inside.onData(mockStream, container);

      expect(inside.pendingRelayMapUpdates.has('peer-a')).toBe(true);

      resolveUpdate();
      await flushMicrotasks();

      expect(inside.pendingRelayMapUpdates.has('peer-a')).toBe(false);
    });

    it('relays nothing with no time to live left', () => {
      vi.spyOn(inside, 'onRelay').mockImplementation(() => {
        callOrder.push('relay');
      });

      const container = { data: new Uint8Array(), ttl: 0 };
      inside.onData(mockStream, container);

      expect(callOrder).not.toContain('relay');
    });

    it('keeps each peers pending state to itself', async () => {
      let resolveA!: () => void;
      const pendingA = new Promise<void>((r) => {
        resolveA = r;
      });

      const mockStreamB = { peer: { peerId: 'peer-b' } };

      vi.spyOn(inside, 'onUpdateUserIds').mockImplementation(() => pendingA);
      const relaySpy = vi.spyOn(inside, 'onRelay').mockImplementation((_s: unknown, _c: unknown) => {
        callOrder.push(`relay:${(_s as typeof mockStream).peer.peerId}`);
      });

      // one peer starts an update
      inside.onData(mockStream, { data: new Uint8Array(), users: ['user-x'], ttl: 1 });

      // the other has none pending and relays at once
      inside.onData(mockStreamB, { data: new Uint8Array(), ttl: 1 });

      expect(callOrder).toEqual(['relay:peer-b']);

      resolveA();
      await flushMicrotasks();
      expect(callOrder).toEqual(['relay:peer-b', 'relay:peer-a']);

      relaySpy.mockRestore();
    });

    it('the later of two updates from one peer wins', async () => {
      let resolveFirst!: () => void;
      let resolveSecond!: () => void;
      const firstUpdate = new Promise<void>((r) => {
        resolveFirst = r;
      });
      const secondUpdate = new Promise<void>((r) => {
        resolveSecond = r;
      });

      let callCount = 0;
      vi.spyOn(inside, 'onUpdateUserIds').mockImplementation(() => {
        callCount++;
        return callCount === 1 ? firstUpdate : secondUpdate;
      });
      vi.spyOn(inside, 'onRelay').mockImplementation(() => {
        callOrder.push('relay');
      });

      // the first update
      inside.onData(mockStream, { data: new Uint8Array(), users: ['user-c'], ttl: 1 });
      // the second, which replaces it
      inside.onData(mockStream, { data: new Uint8Array(), users: ['user-c', 'user-d'], ttl: 1 });

      // the first finishing clears nothing, since the pending entry points at the second
      resolveFirst();
      await flushMicrotasks();
      // the first relay still happens, having been queued behind the first update
      expect(callOrder.filter((c) => c === 'relay').length).toBeGreaterThanOrEqual(1);
      expect(inside.pendingRelayMapUpdates.has('peer-a')).toBe(true);

      resolveSecond();
      await flushMicrotasks();
      // and the entry clears once the second finishes
      expect(inside.pendingRelayMapUpdates.has('peer-a')).toBe(false);
      expect(callOrder.filter((c) => c === 'relay')).toHaveLength(2);
    });

    it('clears the pending update even when it fails', async () => {
      vi.spyOn(inside, 'onUpdateUserIds').mockImplementation(() => {
        return Promise.reject(new Error('network error'));
      });
      vi.spyOn(inside, 'onRelay').mockImplementation(() => {});

      inside.onData(mockStream, { data: new Uint8Array(), users: ['user-c'], ttl: 1 });

      expect(inside.pendingRelayMapUpdates.has('peer-a')).toBe(true);

      await flushMicrotasks();

      expect(inside.pendingRelayMapUpdates.has('peer-a')).toBe(false);
    });

    it('clears the pending updates when the stream disconnects', async () => {
      let resolveUpdate!: () => void;
      const updatePromise = new Promise<void>((r) => {
        resolveUpdate = r;
      });

      vi.spyOn(inside, 'onUpdateUserIds').mockImplementation(() => updatePromise);
      vi.spyOn(inside, 'onRelay').mockImplementation(() => {});

      inside.onData(mockStream, { data: new Uint8Array(), users: ['user-c'], ttl: 1 });
      expect(inside.pendingRelayMapUpdates.has('peer-a')).toBe(true);

      // stand in for the stream disconnecting
      const fakeStream = {
        peer: { peerId: 'peer-a' },
        disconnect: vi.fn(),
      };
      inside.streams.remove = vi.fn().mockReturnValue(fakeStream);
      inside.notifyUserList = vi.fn();
      inside.disconnectStream(fakeStream);

      expect(inside.pendingRelayMapUpdates.has('peer-a')).toBe(false);

      // a late resolution has nothing left to clean up
      resolveUpdate();
      await flushMicrotasks();
    });

    it('an empty user list asks for no update', () => {
      const updateSpy = vi.spyOn(inside, 'onUpdateUserIds').mockImplementation(() => Promise.resolve());
      vi.spyOn(inside, 'onRelay').mockImplementation(() => {
        callOrder.push('relay');
      });

      inside.onData(mockStream, { data: new Uint8Array(), users: [], ttl: 1 });

      expect(updateSpy).not.toHaveBeenCalled();
      expect(inside.pendingRelayMapUpdates.has('peer-a')).toBe(false);
      // nothing pending, so it relays at once
      expect(callOrder).toEqual(['relay']);
    });

    it('keeps three containers arriving mid-update in the order they came', async () => {
      let resolveUpdate!: () => void;
      const updatePromise = new Promise<void>((r) => {
        resolveUpdate = r;
      });

      vi.spyOn(inside, 'onUpdateUserIds').mockImplementation(() => updatePromise);

      const relayArgs: number[] = [];
      vi.spyOn(inside, 'onRelay').mockImplementation((...args: unknown[]) => {
        relayArgs.push((args[1] as { seq: number }).seq);
      });

      // first, carrying users
      inside.onData(mockStream, { data: new Uint8Array(), users: ['user-c'], ttl: 1, seq: 1 });
      // second, data alone
      inside.onData(mockStream, { data: new Uint8Array(), ttl: 1, seq: 2 });
      // third, data alone
      inside.onData(mockStream, { data: new Uint8Array(), ttl: 1, seq: 3 });

      await flushMicrotasks();
      expect(relayArgs).toHaveLength(0);

      resolveUpdate();
      await flushMicrotasks();

      expect(relayArgs).toEqual([1, 2, 3]);
    });
  });

  describe('reconnecting on its own', () => {
    let inside: ConnectionInsides;
    let stream: { peer: PeerContext; disconnect: ReturnType<typeof vi.fn> };
    let onReconnect: Mock<ConnectionCallback['onReconnect']>;

    beforeEach(() => {
      vi.useFakeTimers();
      inside = insidesOf(new SkyWayConnection());
      inside.skyWay = { isOpen: true, close: vi.fn() };
      inside.notifyUserList = vi.fn();
      inside.reconnectScheduler = new PeerReconnectScheduler([10, 20]);

      onReconnect = vi.fn<ConnectionCallback['onReconnect']>();
      inside.callback.onReconnect = onReconnect;

      stream = { peer: PeerContext.parse('peer-a'), disconnect: vi.fn() };
      inside.streams.remove = vi.fn().mockReturnValue(stream);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('schedules a reconnect after an unexpected disconnect', () => {
      inside.disconnectStream(stream, true);

      expect(inside.reconnectScheduler.isScheduled('peer-a')).toBe(true);
      expect(onReconnect).toHaveBeenCalledWith(stream.peer, 'retrying');
    });

    it('tries to connect once the delay has passed', async () => {
      const connectSpy = vi.spyOn(inside, 'connect').mockResolvedValue(true);

      inside.disconnectStream(stream, true);
      expect(connectSpy).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(10);

      expect(connectSpy).toHaveBeenCalledTimes(1);
      expect(connectSpy.mock.calls[0][0]).toMatchObject({ peerId: 'peer-a' });
    });

    it('schedules nothing after a deliberate disconnect', () => {
      inside.disconnectStream(stream);

      expect(inside.reconnectScheduler.isScheduled('peer-a')).toBe(false);
      expect(onReconnect).not.toHaveBeenCalled();
    });

    it('cancels a scheduled reconnect on disconnect', () => {
      inside.disconnectStream(stream, true);
      expect(inside.reconnectScheduler.isScheduled('peer-a')).toBe(true);

      inside.disconnect(stream.peer);

      expect(inside.reconnectScheduler.isScheduled('peer-a')).toBe(false);
      expect(inside.reconnectScheduler.attemptOf('peer-a')).toBe(0);
    });

    it('waits longer after each disconnect', async () => {
      vi.spyOn(inside, 'connect').mockResolvedValue(true);

      inside.disconnectStream(stream, true);
      await vi.advanceTimersByTimeAsync(10);

      inside.disconnectStream(stream, true);
      expect(inside.reconnectScheduler.attemptOf('peer-a')).toBe(2);
      expect(inside.reconnectScheduler.isScheduled('peer-a')).toBe(true);
    });

    it('reports failure and gives up once the attempts run out', async () => {
      vi.spyOn(inside, 'connect').mockResolvedValue(true);

      for (let i = 0; i < 2; i++) {
        inside.disconnectStream(stream, true);
        await vi.advanceTimersByTimeAsync(20);
      }
      onReconnect.mockClear();

      inside.disconnectStream(stream, true);

      expect(onReconnect).toHaveBeenCalledWith(stream.peer, 'failed');
      expect(inside.reconnectScheduler.isScheduled('peer-a')).toBe(false);
      expect(inside.reconnectScheduler.attemptOf('peer-a')).toBe(0);
    });

    it('gives up on a peer it is no longer meant to reach', async () => {
      vi.spyOn(inside, 'connect').mockResolvedValue(false);

      inside.disconnectStream(stream, true);
      onReconnect.mockClear();

      await vi.advanceTimersByTimeAsync(10);

      expect(onReconnect).toHaveBeenCalledWith(expect.objectContaining({ peerId: 'peer-a' }), 'failed');
      expect(inside.reconnectScheduler.attemptOf('peer-a')).toBe(0);
    });

    it('schedules nothing while the network is closed', () => {
      inside.skyWay.isOpen = false;

      inside.disconnectStream(stream, true);

      expect(inside.reconnectScheduler.isScheduled('peer-a')).toBe(false);
      expect(onReconnect).not.toHaveBeenCalled();
    });

    it('cancels every scheduled reconnect on close', () => {
      inside.disconnectStream(stream, true);
      expect(inside.reconnectScheduler.isScheduled('peer-a')).toBe(true);

      inside.close();

      expect(inside.reconnectScheduler.scheduledPeerIds).toEqual([]);
    });

    it('leaves a waiting attempt alone when the peer is reported closed again', () => {
      inside.disconnectStream(stream, true);
      onReconnect.mockClear();

      inside.disconnectStream(stream, true);

      expect(inside.reconnectScheduler.isScheduled('peer-a')).toBe(true);
      expect(inside.reconnectScheduler.attemptOf('peer-a')).toBe(1);
      expect(onReconnect).not.toHaveBeenCalled();
    });

    describe('while the seat joins its room again', () => {
      it('leaves a peer whose stream goes to the restore of the room, trying nothing and saying nothing', () => {
        inside.skyWay.isRejoiningRoom = true;

        inside.disconnectStream(stream, true);

        expect(inside.reconnectScheduler.isScheduled('peer-a')).toBe(false);
        expect(inside.reconnectScheduler.attemptOf('peer-a')).toBe(0);
        expect(onReconnect).not.toHaveBeenCalled();
        expect(inside.trustedPeerIds.has('peer-a')).toBe(true);
      });

      it('leaves an attempt whose turn comes meanwhile to the restore of the room', async () => {
        const connectSpy = vi.spyOn(inside, 'connect').mockResolvedValue(true);
        inside.disconnectStream(stream, true);
        onReconnect.mockClear();
        inside.skyWay.isRejoiningRoom = true;

        await vi.advanceTimersByTimeAsync(10);

        expect(connectSpy).not.toHaveBeenCalled();
        expect(inside.reconnectScheduler.attemptOf('peer-a')).toBe(0);
        expect(onReconnect).not.toHaveBeenCalled();
        expect(inside.trustedPeerIds.has('peer-a')).toBe(true);
      });

      it('has the restore of the room dial each peer left to it, once', async () => {
        const facade = Object.assign(inside.skyWay, { open: vi.fn(async () => undefined), isRejoiningRoom: true });
        await inside.openSkyWay(PeerContext.parse('me'));
        inside.disconnectStream(stream, true);
        const connectSpy = vi.spyOn(inside, 'connect').mockResolvedValue(true);

        facade.isRejoiningRoom = false;
        facade.onRoomRestore!(PeerContext.parse('me'));
        expect(connectSpy.mock.calls.map(([peer]) => (peer as PeerContext).peerId)).toEqual(['peer-a']);

        await vi.advanceTimersByTimeAsync(1000);
        expect(connectSpy).toHaveBeenCalledTimes(1);
      });
    });

    it('lets a peer whose attempt failed be dialled again from the user list', () => {
      inside.maybeUnavailablePeerIds.add('peer-a');

      inside.disconnectStream(stream, true);

      expect(inside.maybeUnavailablePeerIds.has('peer-a')).toBe(false);
    });

    it('leaves a peer to the stream that is opening to it by the time its turn comes', async () => {
      vi.spyOn(inside, 'connect').mockResolvedValue(false);
      inside.disconnectStream(stream, true);
      onReconnect.mockClear();
      inside.streams.find = vi.fn().mockReturnValue({ isDead: false });

      await vi.advanceTimersByTimeAsync(10);

      expect(onReconnect).not.toHaveBeenCalled();
      expect(inside.reconnectScheduler.attemptOf('peer-a')).toBe(1);
    });

    describe('once the backoff has been used up', () => {
      beforeEach(() => {
        inside.reconnectScheduler = new PeerReconnectScheduler([10, 20], 50);
      });

      const failTwice = async () => {
        vi.spyOn(inside, 'connect').mockResolvedValue(true);
        for (let i = 0; i < 2; i++) {
          inside.disconnectStream(stream, true);
          await vi.advanceTimersByTimeAsync(20);
        }
        onReconnect.mockClear();
      };

      it('reports the failure once and goes on trying at the steady delay', async () => {
        await failTwice();

        for (let i = 0; i < 3; i++) {
          inside.disconnectStream(stream, true);
          expect(inside.reconnectScheduler.isScheduled('peer-a')).toBe(true);
          await vi.advanceTimersByTimeAsync(50);
        }

        expect(onReconnect.mock.calls.map(([, state]) => state)).toEqual(['failed']);
        expect(inside.connect).toHaveBeenCalledTimes(5);
      });

      it('stops, without reporting the failure again, once the peer can no longer be dialled', async () => {
        await failTwice();
        inside.disconnectStream(stream, true);
        onReconnect.mockClear();
        vi.mocked(inside.connect).mockResolvedValue(false);

        await vi.advanceTimersByTimeAsync(50);

        expect(onReconnect).not.toHaveBeenCalled();
        expect(inside.reconnectScheduler.isScheduled('peer-a')).toBe(false);
        expect(inside.reconnectScheduler.attemptOf('peer-a')).toBe(0);
      });

      it('reports the peer recovered when a later attempt opens', async () => {
        await failTwice();
        inside.disconnectStream(stream, true);
        onReconnect.mockClear();
        const handlers = new Map<string, () => void>();
        const reopened = {
          peer: PeerContext.parse('peer-a'),
          on: (name: string, handler: () => void) => handlers.set(name, handler),
          connect: vi.fn(),
          open: true,
        };
        inside.streams.add = vi.fn().mockReturnValue(reopened);

        inside.connectStream(reopened);
        inside.streams.find = () => reopened;
        handlers.get('open')!();
        expect(onReconnect).not.toHaveBeenCalled();
        (handlers.get('data') as (data: ContainerStandIn) => void)({ data: MessagePack.encode([]), ttl: 0 });

        expect(onReconnect.mock.calls.map(([, state]) => state)).toEqual(['recovered']);
        expect(inside.reconnectScheduler.attemptOf('peer-a')).toBe(0);
      });
    });
  });

  describe('a stream that opens', () => {
    let inside: ConnectionInsides;
    let handlers: Map<string, (data?: ContainerStandIn) => void>;
    let stream: { peer: PeerContext; open: boolean } & Record<string, unknown>;
    const onConnect = vi.fn<(peer: IPeerContext) => void>();
    const onRefused = vi.fn<(peer: IPeerContext) => void>();
    const nothing = (): ContainerStandIn => ({ data: MessagePack.encode([]), ttl: 0 });

    beforeEach(() => {
      vi.useFakeTimers();
      onConnect.mockReset();
      onRefused.mockReset();
      inside = insidesOf(new SkyWayConnection());
      inside.skyWay = { isOpen: true, close: vi.fn(), room: { members: [{ name: 'peer-a' }] } };
      inside.notifyUserList = vi.fn();
      Object.assign(inside.callback, { onConnect, onRefused });
      vi.spyOn(Logger, 'info').mockImplementation(() => {});
      handlers = new Map();
      stream = {
        peer: PeerContext.parse('peer-a'),
        open: false,
        isDead: false,
        sortKey: 'peer-a',
        on: (name: string, handler: () => void) => handlers.set(name, handler),
        connect: vi.fn(),
        disconnect: vi.fn(),
        removeAllListeners: vi.fn(),
      };
      inside.connectStream(stream);
      stream.open = true;
      handlers.get('open')!();
    });

    afterEach(() => {
      inside.close();
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('counts as connected from the first thing the peer says, once', () => {
      expect(onConnect).not.toHaveBeenCalled();
      handlers.get('data')!(nothing());
      handlers.get('data')!(nothing());
      vi.advanceTimersByTime(FIRST_WORD_MS);
      expect(onConnect).toHaveBeenCalledTimes(1);
    });

    it('counts as connected after a while to a peer that says nothing, unless it is gone by then', () => {
      vi.advanceTimersByTime(FIRST_WORD_MS);
      expect(onConnect).toHaveBeenCalledTimes(1);

      onConnect.mockReset();
      handlers.get('open')!();
      inside.disconnectStream(stream);
      vi.advanceTimersByTime(FIRST_WORD_MS);
      expect(onConnect).not.toHaveBeenCalled();
    });

    it('is let go of for good, never having counted as connected, once the peer says it keeps no link', async () => {
      Object.defineProperty(inside, 'peer', {
        get: () => ({ peerId: 'me', verifyPeer: () => Promise.resolve(true) }),
      });
      handlers.get('data')!({ ...nothing(), refused: true });
      vi.advanceTimersByTime(FIRST_WORD_MS);

      expect(onConnect).not.toHaveBeenCalled();
      expect(onRefused.mock.calls.map(([peer]) => peer.peerId)).toEqual(['peer-a']);
      expect(inside.reconnectScheduler.isScheduled('peer-a')).toBe(false);
      expect(inside.trustedPeerIds.has('peer-a')).toBe(false);
      await expect(inside.connect(PeerContext.parse('peer-a'))).resolves.toBe(false);
    });
  });

  describe('a stream that does not open', () => {
    let inside: ConnectionInsides;
    let handlers: Map<string, () => void>;
    let stream: Record<string, unknown>;

    beforeEach(() => {
      vi.useFakeTimers();
      inside = insidesOf(new SkyWayConnection());
      inside.skyWay = { isOpen: true, close: vi.fn() };
      inside.notifyUserList = vi.fn();
      vi.spyOn(Logger, 'warn').mockImplementation(() => {});
      vi.spyOn(Logger, 'info').mockImplementation(() => {});
      handlers = new Map();
      stream = {
        peer: PeerContext.parse('peer-a'),
        open: false,
        isDead: false,
        sortKey: 'peer-a',
        on: (name: string, handler: () => void) => handlers.set(name, handler),
        connect: vi.fn(),
        disconnect: vi.fn(),
        removeAllListeners: vi.fn(),
      };
    });

    afterEach(() => {
      inside.close();
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('is given up and tried again once the deadline passes', () => {
      inside.connectStream(stream);
      expect(inside.maybeUnavailablePeerIds.has('peer-a')).toBe(true);

      vi.advanceTimersByTime(CONNECT_DEADLINE_MS);

      expect(stream['disconnect']).toHaveBeenCalledTimes(1);
      expect(inside.streams.find('peer-a')).toBeUndefined();
      expect(inside.maybeUnavailablePeerIds.has('peer-a')).toBe(false);
      expect(inside.reconnectScheduler.isScheduled('peer-a')).toBe(true);
    });

    it('is left alone once it has opened', () => {
      inside.connectStream(stream);
      stream['open'] = true;
      handlers.get('open')!();

      vi.advanceTimersByTime(CONNECT_DEADLINE_MS);

      expect(stream['disconnect']).not.toHaveBeenCalled();
      expect(inside.streams.find('peer-a')).toBe(stream);
    });

    it('keeps another connect to its peer from starting while it is still opening', async () => {
      inside.connectStream(stream);
      inside.skyWay.room = { members: [{ name: 'peer-a' }] };
      Object.defineProperty(inside, 'peer', {
        get: () => ({ peerId: 'me', verifyPeer: () => Promise.resolve(true) }),
      });

      await expect(inside.connect(PeerContext.parse('peer-a'))).resolves.toBe(false);

      stream['isDead'] = true;
      const dialled = vi.spyOn(inside, 'connectStream').mockImplementation(() => {});
      await expect(inside.connect(PeerContext.parse('peer-a'))).resolves.toBe(true);
      expect(dialled).toHaveBeenCalledTimes(1);
    });
  });

  describe('a peer kept out of the room', () => {
    it('is not dialled, though it stands among the members of the room', async () => {
      const inside = insidesOf(new SkyWayConnection());
      const me = PeerContext.parse('me');
      vi.spyOn(me, 'verifyPeer').mockResolvedValue(true);
      inside.skyWay = {
        isOpen: true,
        peer: me,
        room: { members: [{ name: 'kept-out' }, { name: 'welcome' }] },
        close: vi.fn(),
      };
      inside.callback.refuses = (peerId) => peerId === 'kept-out';
      const dialled = vi.fn();
      inside.connectStream = dialled;

      expect(await inside.connect(PeerContext.parse('kept-out'))).toBe(false);
      expect(dialled).not.toHaveBeenCalled();
      expect(await inside.connect(PeerContext.parse('welcome'))).toBe(true);
    });
  });

  describe('dialling from the user list', () => {
    it('leaves a peer with a reconnect attempt waiting to that attempt', async () => {
      vi.useFakeTimers();
      const inside = insidesOf(new SkyWayConnection());
      inside.makeFriendPeer = (userId: string) => Promise.resolve(PeerContext.parse(`peer-of-${userId}`));
      Object.defineProperty(inside, 'userIds', { get: () => ['me'] });
      const connect = vi.spyOn(inside, 'connect').mockResolvedValue(true);
      inside.reconnectScheduler.schedule('peer-of-waiting', () => {});

      await inside.onUpdateUserIds({ peer: { peerId: 'peer-b' } }, ['me', 'waiting', 'unknown']);

      expect(connect.mock.calls.map(([peer]) => (peer as PeerContext).peerId)).toEqual(['peer-of-unknown']);
      inside.reconnectScheduler.cancelAll();
      vi.useRealTimers();
      vi.restoreAllMocks();
    });
  });
});
