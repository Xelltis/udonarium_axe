import type { ReadableChannel } from '@axe/core/event/event-channel';
import { Logger } from '@axe/core/logging/logger';
import type { VoiceTransport } from '@axe/core/voice/voice-transport';
import {
  type Channel,
  LocalAudioStream,
  type LocalPerson,
  type Publication,
  type RemoteAudioStream,
} from '@skyway-sdk/core';

/** What a seat's voice is published under in the room, beside its data stream. */
export const VOICE_METADATA = 'udonarium-voice';

/** How long to wait for a voice written on a seat to be published in the room, in milliseconds. */
const FIND_PUBLICATION_MS = 15_000;

/** The room's channel and this seat's membership in it, as the voices in the room need them. */
export interface SkyWayVoiceRoom {
  readonly room: Channel | null;
  readonly roomPerson: LocalPerson | null;
  /** Said each time this seat is in its room under a new membership. */
  readonly roomJoined: ReadableChannel<void>;
}

/**
 * The voices of a room carried by SkyWay, beside the data, between the seats directly.
 *
 * A seat publishes its track in the room and is found by the id of the publication, which it writes
 * on its cursor; a seat taking a voice in subscribes to that publication. The track is handed over
 * as it is, never stopped here, since the call turns it on and off and lets the microphone go itself.
 */
export class SkyWayVoiceTransport implements VoiceTransport {
  onRenewed: (() => void) | null = null;

  private publication: Publication | null = null;
  private publishedBy: LocalPerson | null = null;
  /** The subscriptions held, by the peer id of the seat taken in. */
  private readonly subscriptions = new Map<string, string>();
  /** How to call off each wait for a voice to be published, by peer id. */
  private readonly waits = new Map<string, () => void>();
  private closed = false;
  private readonly unlisten: () => void;

  /**
   * @param findWithinMs How long to wait for a voice written on a seat to be published in the room.
   * @param makeStream Wraps a track for SkyWay to publish.
   */
  constructor(
    private readonly media: SkyWayVoiceRoom,
    private readonly findWithinMs = FIND_PUBLICATION_MS,
    private readonly makeStream: (track: MediaStreamTrack) => LocalAudioStream = (track) => new LocalAudioStream(track)
  ) {
    this.unlisten = media.roomJoined.subscribe(() => this.renew());
  }

  async send(track: MediaStreamTrack): Promise<string> {
    const person = this.media.roomPerson;
    if (this.closed || !person) throw new Error('not in the room');
    const stream = this.makeStream(track);
    if (this.publication && this.publishedBy === person) {
      this.publication.replaceStream(stream);
      return this.publication.id;
    }
    this.publication = null;
    this.publishedBy = null;
    const publication = await person.publish(stream, { metadata: VOICE_METADATA });
    if (this.closed || this.media.roomPerson !== person) {
      await person.unpublish(publication).catch(() => undefined);
      throw new Error('left the room while sending');
    }
    this.publication = publication;
    this.publishedBy = person;
    return publication.id;
  }

  async stopSending(): Promise<void> {
    const publication = this.publication;
    const person = this.publishedBy;
    this.publication = null;
    this.publishedBy = null;
    if (!publication || person?.state !== 'joined') return;
    await person.unpublish(publication).catch((error) => Logger.warn('[SkyWay] 声の公開を取り下げられません', error));
  }

  async receive(peerId: string, trackRef: string): Promise<MediaStream | null> {
    await this.stopReceiving(peerId);
    const person = this.media.roomPerson;
    const room = this.media.room;
    if (this.closed || !person || !room || !trackRef) return null;
    const publication = await this.findPublication(room, peerId, trackRef);
    if (!publication || this.closed || this.media.roomPerson !== person) return null;
    try {
      const { subscription, stream } = await person.subscribe<RemoteAudioStream>(publication.id);
      if (this.closed || this.media.roomPerson !== person) {
        await person.unsubscribe(subscription.id).catch(() => undefined);
        return null;
      }
      this.subscriptions.set(peerId, subscription.id);
      return new MediaStream([stream.track]);
    } catch (error) {
      Logger.warn(`[SkyWay] 声を受けられません: ${peerId}`, error);
      return null;
    }
  }

  async stopReceiving(peerId: string): Promise<void> {
    this.waits.get(peerId)?.();
    const subscriptionId = this.subscriptions.get(peerId);
    this.subscriptions.delete(peerId);
    const person = this.media.roomPerson;
    if (!subscriptionId || person?.state !== 'joined') return;
    if (!person.subscriptions.some((held) => held.id === subscriptionId)) return;
    await person.unsubscribe(subscriptionId).catch(() => undefined);
  }

  async close(): Promise<void> {
    this.closed = true;
    this.unlisten();
    this.onRenewed = null;
    await Promise.all(
      [...new Set([...this.waits.keys(), ...this.subscriptions.keys()])].map((peerId) => this.stopReceiving(peerId))
    );
    await this.stopSending();
  }

  /** Finds the publication a seat wrote it sends under, waiting a while for it to come. */
  private findPublication(room: Channel, peerId: string, trackRef: string): Promise<Publication | null> {
    const found = room.publications.find((publication) => isVoiceOf(publication, peerId, trackRef));
    if (found) return Promise.resolve(found);
    return new Promise((resolve) => {
      const done = (publication: Publication | null) => {
        clearTimeout(timer);
        listener.removeListener();
        if (this.waits.get(peerId) === cancel) this.waits.delete(peerId);
        resolve(publication);
      };
      const cancel = () => done(null);
      const listener = room.onStreamPublished.add((event) => {
        if (isVoiceOf(event.publication, peerId, trackRef)) done(event.publication);
      });
      const timer = setTimeout(cancel, this.findWithinMs);
      this.waits.set(peerId, cancel);
    });
  }

  /** The membership was made anew: what was published and subscribed to went with the old one. */
  private renew(): void {
    if (this.closed) return;
    this.publication = null;
    this.publishedBy = null;
    this.subscriptions.clear();
    for (const cancel of [...this.waits.values()]) cancel();
    this.onRenewed?.();
  }
}

function isVoiceOf(publication: Publication, peerId: string, trackRef: string): boolean {
  return (
    publication.id === trackRef &&
    publication.contentType === 'audio' &&
    publication.metadata === VOICE_METADATA &&
    publication.publisher.name === peerId
  );
}
