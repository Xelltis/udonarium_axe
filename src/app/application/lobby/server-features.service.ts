import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Network } from '@axe/core/network/network';
import { networkMessage$, VOICE_CHANGED } from '@axe/core/network/network-messaging';
import { featureOffered, isServerBehind, ServerFeature } from '@axe/core/network/server/protocol-versions';

/** The events this seat tells itself after which the version a room server let it in at may differ. */
const LINK_EVENTS: ReadonlySet<string> = new Set([
  'OPEN_NETWORK',
  'CLOSE_NETWORK',
  'CONNECT_PEER',
  'DISCONNECT_PEER',
  'PEER_RECONNECT',
  'NETWORK_ERROR',
]);

/**
 * What the room server this seat is in takes, as signals: the protocol version it let the seat in at,
 * and from that, whether a feature that needs a newer server may be offered, and whether the room
 * carries the voice call. Among peers, and in no room server's room, every feature may. Both are read
 * from the network again each time this seat's link opens, closes, comes back or fails, and each time
 * a peer comes or goes, the room server among them; whether the room carries the call, also as the
 * room server's admin takes it away or lets it back.
 */
@Injectable({ providedIn: 'root' })
export class ServerFeaturesService {
  private readonly version = signal<number | null>(Network.serverProtocolVersion);
  private readonly voiceCarried = signal(Network.carriesVoice);

  /** The protocol version the room server let this seat in at; null with SkyWay, outside a room, or before it has. */
  readonly protocolVersion = this.version.asReadonly();

  /**
   * Whether the room server let this seat in at a version older than the newest this client speaks,
   * so that the features needing a newer one are kept from the reader until it is brought up to date.
   */
  readonly behind = computed(() => isServerBehind(this.version()));

  /**
   * Whether the room this seat is in carries the voice call: always among peers, and on a room server
   * where it says so and its admin has not stopped it. Never without a link.
   */
  readonly carriesVoice = this.voiceCarried.asReadonly();

  constructor() {
    networkMessage$.subscribe((message) => {
      if (LINK_EVENTS.has(message.eventName)) this.version.set(Network.serverProtocolVersion);
      if (LINK_EVENTS.has(message.eventName) || message.eventName === VOICE_CHANGED) {
        this.voiceCarried.set(Network.carriesVoice);
      }
    }, inject(DestroyRef));
  }

  /**
   * Whether a feature may be offered in this room: always among peers, and on a room server once the
   * version it let the seat in at takes the feature, nothing being offered there before it has (see
   * `featureOffered`). Read in a template, a computed or an effect, it follows that version.
   */
  supports(feature: ServerFeature): boolean {
    return featureOffered(feature, Network.transport, this.protocolVersion());
  }
}
