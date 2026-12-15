import type { ReadableChannel } from '@axe/core/event/event-channel';
import { Logger } from '@axe/core/logging/logger';
import { readIceServers } from '@axe/core/network/server/server-protocol';
import type { VoiceTransport } from '@axe/core/voice/voice-transport';
import { PartyTracks } from 'partytracks/client';
import { BehaviorSubject, type Observable, of, type Subscription } from 'rxjs';

/** How long to wait for a track to go up, or for another seat's to come in, in milliseconds. */
const TRACK_WITHIN_MS = 20_000;

/** The room server's voice routes, as a seat in its room reaches them. */
export interface ServerVoiceRoom {
  /** Where the voice routes start: `<room server>/v1/rooms/<roomKey>/voice`. */
  readonly prefix: string;
  /** What every request to them carries, the seat's key to them swapped in as each fresh one comes. */
  readonly headers: Headers;
  /**
   * Said each time the seat comes back into the room after it left for good, as after a link that
   * dropped: the room server closed whatever it pushed and pulled as it left.
   */
  readonly seatRenewed: ReadableChannel<void>;
}

/** Where a track went up in the media relay: the session that pushed it and its name there. */
export interface TrackPlace {
  location?: 'local' | 'remote';
  sessionId?: string;
  trackName?: string;
}

/** What the voices travel through: the media relay's client, as this transport uses it. */
export interface MediaRelay {
  /** Pushes a track, and the track each later emission brings in its place; emits where it went up, again as it goes up anew. */
  push(track$: Observable<MediaStreamTrack>): Observable<TrackPlace>;
  /** Pulls a track pushed by another session; emits it, and again each time it is pulled anew. */
  pull(place$: Observable<TrackPlace>): Observable<MediaStreamTrack>;
}

/** Makes the media relay's client for a room's voice routes. */
export type MakeMediaRelay = (prefix: string, headers: Headers, iceServers: RTCIceServer[]) => MediaRelay;

const makePartyTracks: MakeMediaRelay = (prefix, headers, iceServers) =>
  new PartyTracks({ prefix, headers, iceServers });

/**
 * Opens the voices of a room held by a room server: asks for the ICE servers with the seat's key,
 * which the media relay's client would ask for without it, and gives them to the transport.
 */
export async function openServerVoice(
  room: ServerVoiceRoom,
  fetchImpl: typeof fetch = fetch,
  makeRelay: MakeMediaRelay = makePartyTracks
): Promise<ServerVoiceTransport> {
  const response = await fetchImpl(`${room.prefix}/generate-ice-servers`, { headers: room.headers });
  if (!response.ok) throw new Error(`the voice routes answered ${response.status}`);
  const iceServers = readIceServers(await response.json());
  if (!iceServers) throw new Error('the voice routes answered no ICE servers');
  return new ServerVoiceTransport(room, iceServers, makeRelay);
}

/** What a track that went up is found by, written on the seat: its session and its name, as `session/name`. */
export function trackRefOf(place: TrackPlace): string | null {
  return place.sessionId && place.trackName ? `${place.sessionId}/${place.trackName}` : null;
}

/** Where a track a seat wrote it sends went up, or null where what it wrote is not one. */
export function trackPlaceOf(trackRef: string): TrackPlace | null {
  const [sessionId, trackName, ...rest] = trackRef.split('/');
  return sessionId && trackName && rest.length === 0 ? { location: 'remote', sessionId, trackName } : null;
}

/** A track pulled from another seat: what to let go to stop taking it in. */
interface Pull {
  readonly subscription: Subscription;
  readonly cancel: () => void;
}

/**
 * The voices of a room held by a room server, carried by the media relay the room server passes the
 * seat's requests on to after checking them.
 *
 * A seat pushes its track and writes where it went up on its cursor; another seat pulls it from there.
 * The relay's client makes its own session on the first push or pull, and makes it anew where its link
 * fails, pushing and pulling again by itself; the call is then told to write where its track went up
 * again and to take the voices in again (`onRenewed`). A seat that comes back after it left for good
 * finds everything it pushed and pulled closed by the room server, so the client is let go and made
 * anew before the call is told.
 *
 * The track is handed over as it is, never stopped here, since the call turns it on and off and lets
 * the microphone go itself.
 */
export class ServerVoiceTransport implements VoiceTransport {
  onRenewed: (() => void) | null = null;

  private relay: MediaRelay;
  private outgoing: {
    readonly track$: BehaviorSubject<MediaStreamTrack>;
    readonly subscription: Subscription;
    readonly placed: Promise<string>;
  } | null = null;
  private readonly pulls = new Map<string, Pull>();
  private closed = false;
  private renewing = false;
  private readonly unlisten: () => void;

  /**
   * @param makeRelay Makes the media relay's client.
   * @param withinMs How long to wait for a track to go up, or to come in.
   */
  constructor(
    private readonly room: ServerVoiceRoom,
    private readonly iceServers: RTCIceServer[],
    private readonly makeRelay: MakeMediaRelay = makePartyTracks,
    private readonly withinMs = TRACK_WITHIN_MS
  ) {
    this.relay = makeRelay(room.prefix, room.headers, iceServers);
    this.unlisten = room.seatRenewed.subscribe(() => this.startAnew());
  }

  send(track: MediaStreamTrack): Promise<string> {
    if (this.closed) return Promise.reject(new Error('the call is over'));
    if (this.outgoing) {
      this.outgoing.track$.next(track);
      return this.outgoing.placed;
    }
    const track$ = new BehaviorSubject(track);
    let place: (trackRef: string) => void = () => undefined;
    let fail: (error: unknown) => void = () => undefined;
    const placed = new Promise<string>((resolve, reject) => {
      place = resolve;
      fail = reject;
    });
    let first: string | null = null;
    const timer = setTimeout(() => fail(new Error('the track did not go up')), this.withinMs);
    const subscription = this.relay.push(track$).subscribe({
      next: (where) => {
        const trackRef = trackRefOf(where);
        if (!trackRef) return;
        if (first === null) {
          first = trackRef;
          clearTimeout(timer);
          place(trackRef);
        } else if (trackRef !== first) {
          first = trackRef;
          if (this.outgoing?.subscription === subscription) {
            this.outgoing = { track$, subscription, placed: Promise.resolve(trackRef) };
          }
          this.renewSoon();
        }
      },
      error: (error: unknown) => {
        clearTimeout(timer);
        fail(error);
        Logger.warn('[部屋のサーバー] 声を上げられません', error);
        if (this.outgoing?.subscription === subscription) this.outgoing = null;
      },
    });
    this.outgoing = { track$, subscription, placed };
    placed.catch(() => {
      if (this.outgoing?.subscription !== subscription) return;
      this.outgoing = null;
      subscription.unsubscribe();
    });
    return placed;
  }

  async stopSending(): Promise<void> {
    const outgoing = this.outgoing;
    this.outgoing = null;
    outgoing?.subscription.unsubscribe();
  }

  receive(peerId: string, trackRef: string): Promise<MediaStream | null> {
    this.dropPull(peerId);
    const place = trackPlaceOf(trackRef);
    if (this.closed || !place) return Promise.resolve(null);
    return new Promise((resolve) => {
      let taken = false;
      const done = (stream: MediaStream | null) => {
        clearTimeout(timer);
        resolve(stream);
      };
      const cancel = () => {
        if (taken) return;
        taken = true;
        done(null);
      };
      const timer = setTimeout(() => {
        if (!taken) this.dropPull(peerId);
      }, this.withinMs);
      const subscription = this.relay.pull(of(place)).subscribe({
        next: (track) => {
          if (!taken) {
            taken = true;
            done(new MediaStream([track]));
          } else {
            this.renewSoon();
          }
        },
        error: (error: unknown) => {
          Logger.warn(`[部屋のサーバー] 声を受けられません: ${peerId}`, error);
          if (this.pulls.get(peerId)?.subscription === subscription) this.pulls.delete(peerId);
          cancel();
        },
      });
      if (!subscription.closed) this.pulls.set(peerId, { subscription, cancel });
    });
  }

  async stopReceiving(peerId: string): Promise<void> {
    this.dropPull(peerId);
  }

  async close(): Promise<void> {
    this.closed = true;
    this.unlisten();
    this.onRenewed = null;
    this.letGo();
  }

  /** Stops pulling a seat's voice, and answers a wait for it with nothing. */
  private dropPull(peerId: string): void {
    const pull = this.pulls.get(peerId);
    this.pulls.delete(peerId);
    if (!pull) return;
    pull.subscription.unsubscribe();
    pull.cancel();
  }

  /** Lets go of everything pushed and pulled, which lets the relay's client close its link. */
  private letGo(): void {
    for (const peerId of [...this.pulls.keys()]) this.dropPull(peerId);
    const outgoing = this.outgoing;
    this.outgoing = null;
    outgoing?.subscription.unsubscribe();
  }

  /** The room server closed everything the seat pushed and pulled: starts again with a client of its own. */
  private startAnew(): void {
    if (this.closed) return;
    this.letGo();
    this.relay = this.makeRelay(this.room.prefix, this.room.headers, this.iceServers);
    this.renewSoon();
  }

  /** Tells the call once, after whatever else went anew just now, to send again and take the voices in again. */
  private renewSoon(): void {
    if (this.renewing || this.closed) return;
    this.renewing = true;
    queueMicrotask(() => {
      this.renewing = false;
      if (!this.closed) this.onRenewed?.();
    });
  }
}
