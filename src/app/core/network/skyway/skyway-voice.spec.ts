import { EventChannel } from '@axe/core/event/event-channel';
import { SkyWayVoiceTransport, VOICE_METADATA } from '@axe/core/network/skyway/skyway-voice';
import type { Channel, LocalAudioStream, LocalPerson } from '@skyway-sdk/core';

type FakePublication = {
  id: string;
  contentType: string;
  metadata?: string;
  publisher: { name: string };
  replaceStream: ReturnType<typeof vi.fn>;
};

function publicationOf(
  id: string,
  publisher: string,
  metadata = VOICE_METADATA,
  contentType = 'audio'
): FakePublication {
  return { id, contentType, metadata, publisher: { name: publisher }, replaceStream: vi.fn() };
}

class FakePerson {
  state = 'joined';
  readonly published: { stream: unknown; metadata?: string; publication: FakePublication }[] = [];
  readonly unpublished: FakePublication[] = [];
  readonly subscriptions: { id: string }[] = [];
  readonly unsubscribed: string[] = [];
  readonly tracks = new Map<string, MediaStreamTrack>();

  constructor(private readonly name = 'me') {}

  async publish(stream: unknown, options: { metadata?: string }): Promise<FakePublication> {
    const publication = publicationOf(`${this.name}-pub-${this.published.length + 1}`, this.name, options.metadata);
    this.published.push({ stream, metadata: options.metadata, publication });
    return publication;
  }

  async unpublish(publication: FakePublication): Promise<void> {
    this.unpublished.push(publication);
  }

  async subscribe(publicationId: string) {
    const subscription = { id: `sub-${publicationId}` };
    this.subscriptions.push(subscription);
    return { subscription, stream: { track: this.tracks.get(publicationId) ?? ({ id: publicationId } as unknown) } };
  }

  async unsubscribe(subscriptionId: string): Promise<void> {
    this.unsubscribed.push(subscriptionId);
    const at = this.subscriptions.findIndex((held) => held.id === subscriptionId);
    if (at >= 0) this.subscriptions.splice(at, 1);
  }
}

class FakeRoom {
  readonly publications: FakePublication[] = [];
  private readonly listeners = new Set<(event: { publication: FakePublication }) => void>();
  readonly onStreamPublished = {
    add: (listener: (event: { publication: FakePublication }) => void) => {
      this.listeners.add(listener);
      return { removeListener: () => this.listeners.delete(listener) };
    },
  };

  get listening(): number {
    return this.listeners.size;
  }

  publish(publication: FakePublication): void {
    this.publications.push(publication);
    for (const listener of [...this.listeners]) listener({ publication });
  }
}

class FakeMediaStream {
  constructor(readonly tracks: MediaStreamTrack[]) {}
}

function setUp(findWithinMs = 1000) {
  const room = new FakeRoom();
  const media: { room: Channel | null; roomPerson: LocalPerson | null; roomJoined: EventChannel<void> } = {
    room: room as unknown as Channel,
    roomPerson: new FakePerson() as unknown as LocalPerson,
    roomJoined: new EventChannel<void>(),
  };
  const wrapped: MediaStreamTrack[] = [];
  const transport = new SkyWayVoiceTransport(media, findWithinMs, (track) => {
    wrapped.push(track);
    return { wraps: track } as unknown as LocalAudioStream;
  });
  const person = () => media.roomPerson as unknown as FakePerson;
  return { room, media, transport, person, wrapped };
}

const track = { id: 'mic' } as MediaStreamTrack;

describe('the voices of a room carried by SkyWay', () => {
  beforeEach(() => {
    vi.stubGlobal('MediaStream', FakeMediaStream);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  describe('sending', () => {
    it('publishes the track as a voice and is found by the id of the publication', async () => {
      const { transport, person, wrapped } = setUp();

      const trackRef = await transport.send(track);

      expect(wrapped).toEqual([track]);
      expect(person().published).toHaveLength(1);
      expect(person().published[0].metadata).toBe(VOICE_METADATA);
      expect(trackRef).toBe('me-pub-1');
    });

    it('puts a new track in place of the old under the same publication', async () => {
      const { transport, person } = setUp();
      await transport.send(track);
      const usb = { id: 'usb' } as MediaStreamTrack;

      const trackRef = await transport.send(usb);

      expect(trackRef).toBe('me-pub-1');
      expect(person().published).toHaveLength(1);
      expect(person().published[0].publication.replaceStream).toHaveBeenCalledWith({ wraps: usb });
    });

    it('publishes anew under a new membership of the room', async () => {
      const { transport, media } = setUp();
      await transport.send(track);
      const rejoined = new FakePerson('me-again');
      media.roomPerson = rejoined as unknown as LocalPerson;

      const trackRef = await transport.send(track);

      expect(trackRef).toBe('me-again-pub-1');
    });

    it('refuses to send outside the room', async () => {
      const { transport, media } = setUp();
      media.roomPerson = null;

      await expect(transport.send(track)).rejects.toThrow();
    });

    it('takes the publication back on stopping, and only once', async () => {
      const { transport, person } = setUp();
      await transport.send(track);

      await transport.stopSending();
      await transport.stopSending();

      expect(person().unpublished.map((publication) => publication.id)).toEqual(['me-pub-1']);
    });

    it('takes back a publication made after it left the room meanwhile', async () => {
      const { transport, media, person } = setUp();
      const first = person();
      const sending = transport.send(track);
      media.roomPerson = new FakePerson('me-again') as unknown as LocalPerson;

      await expect(sending).rejects.toThrow();
      expect(first.unpublished.map((publication) => publication.id)).toEqual(['me-pub-1']);
    });
  });

  describe('taking a voice in', () => {
    it('subscribes to the voice a seat wrote it sends under and hands back its track', async () => {
      const { transport, room, person } = setUp();
      const remote = { id: 'remote-track' } as MediaStreamTrack;
      person().tracks.set('pub-a', remote);
      room.publish(publicationOf('pub-a', 'peer-a'));

      const stream = (await transport.receive('peer-a', 'pub-a')) as unknown as FakeMediaStream;

      expect(stream.tracks).toEqual([remote]);
      expect(person().subscriptions).toEqual([{ id: 'sub-pub-a' }]);
    });

    it('waits for a voice published after the seat wrote it, passing over everything else', async () => {
      const { transport, room, person } = setUp();

      const receiving = transport.receive('peer-a', 'pub-a');
      room.publish(publicationOf('pub-a', 'peer-a', 'udonarium-data-stream', 'data'));
      room.publish(publicationOf('pub-b', 'peer-a'));
      room.publish(publicationOf('pub-a', 'peer-b'));
      expect(person().subscriptions).toEqual([]);
      room.publish(publicationOf('pub-a', 'peer-a'));
      await receiving;

      expect(person().subscriptions).toEqual([{ id: 'sub-pub-a' }]);
      expect(room.listening).toBe(0);
    });

    it('gives up a voice that is not published in time', async () => {
      vi.useFakeTimers();
      const { transport, room } = setUp(1000);

      const receiving = transport.receive('peer-a', 'pub-a');
      await vi.advanceTimersByTimeAsync(999);
      expect(room.listening).toBe(1);
      await vi.advanceTimersByTimeAsync(1);

      await expect(receiving).resolves.toBeNull();
      expect(room.listening).toBe(0);
    });

    it('takes in nothing from a seat that wrote no voice', async () => {
      const { transport, room } = setUp();
      room.publish(publicationOf('', 'peer-a'));

      await expect(transport.receive('peer-a', '')).resolves.toBeNull();
    });

    it('lets go of the subscription, or calls off the wait, on stopping', async () => {
      const { transport, room, person } = setUp();
      room.publish(publicationOf('pub-a', 'peer-a'));
      await transport.receive('peer-a', 'pub-a');
      const waiting = transport.receive('peer-b', 'pub-b');

      await transport.stopReceiving('peer-a');
      await transport.stopReceiving('peer-b');

      expect(person().unsubscribed).toEqual(['sub-pub-a']);
      await expect(waiting).resolves.toBeNull();
      expect(room.listening).toBe(0);
    });

    it('lets go of what it held of a seat before taking it in anew', async () => {
      const { transport, room, person } = setUp();
      room.publish(publicationOf('pub-a1', 'peer-a'));
      room.publish(publicationOf('pub-a2', 'peer-a'));
      await transport.receive('peer-a', 'pub-a1');

      await transport.receive('peer-a', 'pub-a2');

      expect(person().unsubscribed).toEqual(['sub-pub-a1']);
      expect(person().subscriptions).toEqual([{ id: 'sub-pub-a2' }]);
    });
  });

  describe('a membership made anew', () => {
    it('forgets what went with the old membership and tells the call to send and take in again', async () => {
      const { transport, media, room } = setUp();
      const renewed = vi.fn();
      transport.onRenewed = renewed;
      await transport.send(track);
      const waiting = transport.receive('peer-b', 'pub-b');
      await vi.waitFor(() => expect(room.listening).toBe(1));
      media.roomPerson = new FakePerson('me-again') as unknown as LocalPerson;

      media.roomJoined.emit();

      expect(renewed).toHaveBeenCalledTimes(1);
      await expect(waiting).resolves.toBeNull();
      expect(room.listening).toBe(0);
      await expect(transport.send(track)).resolves.toBe('me-again-pub-1');
    });
  });

  describe('closing', () => {
    it('lets every voice go, takes its own back, and hears of the room no more', async () => {
      const { transport, room, person, media } = setUp();
      const renewed = vi.fn();
      transport.onRenewed = renewed;
      room.publish(publicationOf('pub-a', 'peer-a'));
      await transport.send(track);
      await transport.receive('peer-a', 'pub-a');

      await transport.close();
      media.roomJoined.emit();

      expect(person().unsubscribed).toEqual(['sub-pub-a']);
      expect(person().unpublished.map((publication) => publication.id)).toEqual(['me-pub-1']);
      expect(renewed).not.toHaveBeenCalled();
      await expect(transport.send(track)).rejects.toThrow();
      await expect(transport.receive('peer-a', 'pub-a')).resolves.toBeNull();
    });
  });
});
