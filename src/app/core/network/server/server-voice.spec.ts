import { EventChannel } from '@axe/core/event/event-channel';
import {
  type MediaRelay,
  openServerVoice,
  type ServerVoiceRoom,
  ServerVoiceTransport,
  type TrackPlace,
  trackPlaceOf,
  trackRefOf,
} from '@axe/core/network/server/server-voice';
import { Observable, type Subscriber } from 'rxjs';

/** A stand-in for the media relay's client: what was pushed and pulled, and a hand on each. */
class FakeRelay implements MediaRelay {
  readonly pushes: { tracks: MediaStreamTrack[]; place: Subscriber<TrackPlace>; closed: boolean }[] = [];
  readonly pulls: { place: TrackPlace; take: Subscriber<MediaStreamTrack>; closed: boolean }[] = [];

  push(track$: Observable<MediaStreamTrack>): Observable<TrackPlace> {
    return new Observable<TrackPlace>((place) => {
      const push = { tracks: [] as MediaStreamTrack[], place, closed: false };
      this.pushes.push(push);
      const watching = track$.subscribe((track) => push.tracks.push(track));
      return () => {
        push.closed = true;
        watching.unsubscribe();
      };
    });
  }

  pull(place$: Observable<TrackPlace>): Observable<MediaStreamTrack> {
    return new Observable<MediaStreamTrack>((take) => {
      const pull = { place: {} as TrackPlace, take, closed: false };
      this.pulls.push(pull);
      place$.subscribe((place) => (pull.place = place));
      return () => {
        pull.closed = true;
      };
    });
  }
}

function track(id: string): MediaStreamTrack {
  return { id, kind: 'audio' } as MediaStreamTrack;
}

describe('the voices of a room held by a room server', () => {
  const OriginalMediaStream = globalThis.MediaStream;
  let relays: FakeRelay[];
  let renewed: EventChannel<void>;
  let room: ServerVoiceRoom;
  let transport: ServerVoiceTransport;

  const relay = () => relays[relays.length - 1];

  beforeEach(() => {
    globalThis.MediaStream = class {
      constructor(readonly tracks: MediaStreamTrack[]) {}
    } as unknown as typeof MediaStream;
    relays = [];
    renewed = new EventChannel<void>();
    room = { prefix: 'https://rooms.example/v1/rooms/k1/voice', headers: new Headers(), seatRenewed: renewed };
    transport = new ServerVoiceTransport(
      room,
      [],
      () => {
        const made = new FakeRelay();
        relays.push(made);
        return made;
      },
      1000
    );
  });

  afterEach(() => {
    globalThis.MediaStream = OriginalMediaStream;
    vi.useRealTimers();
  });

  it('writes where a track went up as its session and name, and reads it back', () => {
    expect(trackRefOf({ sessionId: 's1', trackName: 't1' })).toBe('s1/t1');
    expect(trackRefOf({ sessionId: 's1' })).toBeNull();
    expect(trackPlaceOf('s1/t1')).toEqual({ location: 'remote', sessionId: 's1', trackName: 't1' });
    expect(trackPlaceOf('')).toBeNull();
    expect(trackPlaceOf('s1/t1/x')).toBeNull();
  });

  it('asks the room server for the ICE servers with the seat’s key, and gives them to the relay', async () => {
    room.headers.set('Authorization', 'Bearer key');
    const fetchImpl = vi.fn(async () => Response.json({ iceServers: [{ urls: ['stun:stun.example'] }] }));
    const made = vi.fn(() => new FakeRelay());

    await openServerVoice(room, fetchImpl, made);

    expect(fetchImpl).toHaveBeenCalledWith(`${room.prefix}/generate-ice-servers`, { headers: room.headers });
    expect(made).toHaveBeenCalledWith(room.prefix, room.headers, [{ urls: ['stun:stun.example'] }]);
  });

  it('opens no voices where the room server refuses the ICE servers', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ error: 'not-seated' }, { status: 403 }));

    await expect(openServerVoice(room, fetchImpl, () => new FakeRelay())).rejects.toThrow();
  });

  it('sends a track and answers where it went up, and swaps a later one in on the same push', async () => {
    const sending = transport.send(track('a'));
    relay().pushes[0].place.next({ location: 'local', sessionId: 's1', trackName: 't1' });

    await expect(sending).resolves.toBe('s1/t1');

    await expect(transport.send(track('b'))).resolves.toBe('s1/t1');
    expect(relay().pushes).toHaveLength(1);
    expect(relay().pushes[0].tracks.map((each) => each.id)).toEqual(['a', 'b']);

    await transport.stopSending();
    expect(relay().pushes[0].closed).toBe(true);
  });

  it('fails to send where the track does not go up in time, and pushes afresh the next time', async () => {
    vi.useFakeTimers();
    const sending = transport.send(track('a'));
    const failed = expect(sending).rejects.toThrow();
    vi.advanceTimersByTime(1000);
    await failed;
    expect(relay().pushes[0].closed).toBe(true);

    void transport.send(track('a'));
    expect(relay().pushes).toHaveLength(2);
  });

  it('takes in another seat’s voice from where it went up, and lets it go', async () => {
    const receiving = transport.receive('p2', 's2/t2');
    expect(relay().pulls[0].place).toEqual({ location: 'remote', sessionId: 's2', trackName: 't2' });
    relay().pulls[0].take.next(track('theirs'));

    const stream = (await receiving) as unknown as { tracks: MediaStreamTrack[] };
    expect(stream.tracks.map((each) => each.id)).toEqual(['theirs']);

    await transport.stopReceiving('p2');
    expect(relay().pulls[0].closed).toBe(true);
  });

  it('takes in nothing from a seat that wrote no place, or whose track does not come in time', async () => {
    vi.useFakeTimers();
    await expect(transport.receive('p2', 'nowhere')).resolves.toBeNull();
    expect(relay().pulls).toHaveLength(0);

    const receiving = transport.receive('p3', 's3/t3');
    vi.advanceTimersByTime(1000);

    await expect(receiving).resolves.toBeNull();
    expect(relay().pulls[0].closed).toBe(true);
  });

  it('tells the call once where the relay pushed and pulled anew, so it writes the new place and takes the voices in again', async () => {
    const onRenewed = vi.fn();
    transport.onRenewed = onRenewed;
    const sending = transport.send(track('a'));
    relay().pushes[0].place.next({ sessionId: 's1', trackName: 't1' });
    await sending;
    const receiving = transport.receive('p2', 's2/t2');
    relay().pulls[0].take.next(track('theirs'));
    await receiving;

    relay().pushes[0].place.next({ sessionId: 's9', trackName: 't1' });
    relay().pulls[0].take.next(track('theirs again'));
    await Promise.resolve();

    expect(onRenewed).toHaveBeenCalledTimes(1);
    await expect(transport.send(track('a'))).resolves.toBe('s9/t1');
  });

  it('starts again with a relay of its own where the seat came back after leaving for good', async () => {
    const onRenewed = vi.fn();
    transport.onRenewed = onRenewed;
    const sending = transport.send(track('a'));
    relay().pushes[0].place.next({ sessionId: 's1', trackName: 't1' });
    await sending;
    const receiving = transport.receive('p2', 's2/t2');
    relay().pulls[0].take.next(track('theirs'));
    await receiving;
    const first = relay();

    renewed.emit();
    await Promise.resolve();

    expect(first.pushes[0].closed).toBe(true);
    expect(first.pulls[0].closed).toBe(true);
    expect(relays).toHaveLength(2);
    expect(onRenewed).toHaveBeenCalledTimes(1);
    void transport.send(track('a'));
    expect(relay().pushes).toHaveLength(1);
  });

  it('lets everything go as the call ends, and hears no more of the room', async () => {
    const onRenewed = vi.fn();
    transport.onRenewed = onRenewed;
    void transport.send(track('a'));
    const receiving = transport.receive('p2', 's2/t2');

    await transport.close();

    await expect(receiving).resolves.toBeNull();
    expect(relay().pushes[0].closed).toBe(true);
    expect(relay().pulls[0].closed).toBe(true);
    renewed.emit();
    await Promise.resolve();
    expect(onRenewed).not.toHaveBeenCalled();
    expect(relays).toHaveLength(1);
    await expect(transport.send(track('a'))).rejects.toThrow();
  });
});
