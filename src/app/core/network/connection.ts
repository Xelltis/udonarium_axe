import { IPeerContext } from '@axe/core/network/peer-context';
import { PeerLink } from '@axe/core/network/peer-link';
import { IRoomInfo } from '@axe/core/network/room-info';
import {
  AssetUploadPolicy,
  CreateRoomResponse,
  HandheldPass,
  HandheldWay,
  InviteMessage,
  PushRequest,
  ServerRole,
  TranscriptionMessage,
  TranscriptionState,
} from '@axe/core/network/server/server-protocol';
import type { VoiceTransport } from '@axe/core/voice/voice-transport';

/**
 * Where a dropped link stands: being tried again, back, given up on, or back on a new link the room
 * server asked for, which nobody is told of but everything that follows a return still runs for.
 */
export type PeerReconnectState = 'retrying' | 'recovered' | 'failed' | 'resumed';

/**
 * Where a seat stands on being let out of its room for the page left alone: about to be, back in use
 * before that, or let out, to come back only when its reader asks.
 */
export type IdleState = 'soon' | 'back' | 'left';

/**
 * How a room server took a clip of speech sent for its transcription: heard; lost, the next one sent
 * as ever; not taken while transcription is off, so none is sent until it is on again; or refused for
 * the seat as it stands, which sends no more.
 */
export type SpeechAnswer = 'heard' | 'dropped' | 'paused' | 'refused';

/**
 * The room's transcription as a connection tells of it: the room server's word on it now, null where
 * the room server transcribes none, and whether the room server's admin has just taken it away from a
 * call that goes on.
 */
export interface TranscriptionNews {
  readonly message: TranscriptionMessage | null;
  readonly withdrawn: boolean;
}

export class ConnectionCallback {
  onOpen!: (peer: IPeerContext) => void;
  onClose!: (peer: IPeerContext) => void;
  onConnect!: (peer: IPeerContext) => void;
  onDisconnect!: (peer: IPeerContext) => void;
  onReconnect!: (peer: IPeerContext, state: PeerReconnectState) => void;
  /**
   * Data arrived, from a peer, or with `own` set, this seat's own data handed back to it as it went
   * out, which is this seat's whatever its peer has come to be called since.
   */
  onData!: (peer: IPeerContext | null, data: unknown[], own?: boolean) => void;
  /** Whether this seat keeps no link with a peer, whichever of the two asks for one. */
  refuses?: (peerId: string) => boolean;
  /** A peer said that it keeps no link with this seat, as one the game master keeps out of the room. */
  onRefused?: (peer: IPeerContext) => void;
  onError!: (peer: IPeerContext, errorType: string, errorMessage: string, errorObject: unknown) => void;
  /** The room server gave this seat another role while it is in the room. */
  onRoleChange?: (role: ServerRole) => void;
  /** The seat is about to be let out, or was, for the page left alone, or the page is in use again. */
  onIdle?: (state: IdleState) => void;
  /**
   * The seat could not get back into the lobby it was dropped from, and goes on trying while it
   * plays in its room: others may meanwhile not find its room in the list.
   */
  onLobbyAdrift?: () => void;
  /**
   * The room's transcription as the room server tells of it now: as the seat is let in, as it changes,
   * as it answers this seat's own ask, and as the room server's admin takes it away or lets it back.
   */
  onTranscription?: (news: TranscriptionNews) => void;
  /**
   * The room server's admin took the room's voice call away (`withdrawn`), or let it back; whether the
   * room carries the call is read from `carriesVoice`. Told also when a seat let back into its room
   * finds the call it was carried gone.
   */
  onVoiceChange?: (withdrawn: boolean) => void;
}

/** How a seat reaches its room's pictures and sounds on the room server: the room and its token. */
export interface AssetAccess {
  roomKey: string;
  token: string;
  /** How the room server takes bytes, when its requests carry only so much; none for a single PUT. */
  upload?: AssetUploadPolicy;
  /** How far the room server's clock is ahead of this page's, for the times it hands out. */
  clockOffset?: number;
}

/** Who a hello to a room server says is connecting, when somebody is logged in. */
export interface ServerCredentials {
  userId: string;
  accessToken: string;
}

/**
 * The login a room server connection draws on, which lives above core: credentials for each hello,
 * a token for requests, and a new token after the server turned one down.
 */
export interface ServerCredentialSource {
  credentials(): Promise<ServerCredentials | null>;
  accessToken(): Promise<string | null>;
  replaceRejected(rejected: string): Promise<string | null>;
  /** Whether a user id is that of an account logged in while the page has been open, logged out or not. */
  isAccountUserId(userId: string): boolean;
}

export interface Connection {
  readonly peerId: string;
  readonly peerIds: string[];
  readonly peer: IPeerContext;
  readonly peers: IPeerContext[];
  /**
   * Ids of the other members the room lists, with or without a link to them, where the transport
   * can tell: SkyWay can, and a room server, which every seat reaches, has no need to.
   */
  readonly roomPeerIds?: string[];
  /**
   * How this seat reaches each of the others, those with a stream and those the room only lists,
   * where the seats link to each other; a room server, which every seat reaches, gives none.
   */
  readonly peerLinks?: PeerLink[];
  readonly callback: ConnectionCallback;
  readonly bandwidthUsage: number;
  /**
   * The peer id of the room server, which keeps the table and is the one peer to trade catalogs
   * with. Only a connection through a room server has one; it is never among `peers`.
   */
  readonly authorityPeerId?: string;
  /** Whether the link to the room server is up just now; false while it is down and being tried again. */
  readonly authorityOpen?: boolean;
  /** How far the room server's clock runs ahead of this one, once it has let the seat in. */
  readonly serverClockOffset?: number;
  /** The key a room server finds the open room by; SkyWay rooms have none. */
  readonly roomKey?: string;
  /** The role a room server gave this seat on letting it in; SkyWay leaves roles to the peers. */
  readonly serverRole?: ServerRole;
  /** The role a room server keeps for this seat logged in, to come back to from watching; none otherwise. */
  readonly keptRole?: ServerRole;
  /**
   * The protocol version a room server last let this seat in at, which it speaks with the server
   * while in the room; none before the server has let it in, and none with SkyWay.
   */
  readonly protocolVersion?: number;
  /** Whether a room server connection is holding sends back for seconds, to keep inside the server's limits. */
  readonly sendsPending?: boolean;
  /** How long the room server took to answer the last ping, in milliseconds; 0 before any answer. */
  readonly roundTripMs?: number;

  configure(config: Record<string, unknown>): void;
  openStandby(userId?: string): void;
  /** Opens a session in a room. A room server finds the room by its key, which SkyWay does not use. */
  open(userId: string, roomId: string, roomName: string, password: string, roomKey?: string): void;
  close(): void;
  leaveImmediately?(): void;
  rejoinAfterLeave?(): Promise<void>;
  connect(peer: IPeerContext): boolean | Promise<boolean>;
  disconnect(peer: IPeerContext): boolean;
  disconnectAll(): void;
  send(data: unknown, sendTo?: string): void;
  listAllPeers(): Promise<string[]>;
  listAllRooms(): Promise<IRoomInfo[]>;
  /** One room found by its key on a room server, null when there is none; SkyWay rooms have no key. */
  findRoom?(roomKey: string): Promise<IRoomInfo | null>;
  /** Creates a room on a room server; SkyWay rooms come into being as somebody opens them. */
  createRoom?(name: string, password: string, isKept?: boolean): Promise<CreateRoomResponse>;
  /** How many days the room stays for after the last one leaves; null for one kept no longer than any. */
  readonly keptDays?: number | null;
  /** The key a browser is subscribed with to be told of the room while its page is closed. */
  readonly pushKey?: string | null;
  /** Has this browser told of the room while its page is closed, or no more. */
  askPush?(request: Omit<PushRequest, 'type'>): void;
  /** Lets one phone in by a code this seat shows, or lets go of whoever came by it. */
  askHandheld?(code: string, way: HandheldWay, on: boolean): void;
  /** The code a phone comes in by, and as whose second screen where it is one. */
  useHandheld?(handheld: HandheldPass | null, actsFor: string): void;
  /** The room's pictures and sounds as this seat may reach them, while it is in a room server's room. */
  readonly assetAccess?: AssetAccess | null;
  /** Asks the room server for a fresh asset token, for one it turned down, and gives the access then. */
  refreshAssetAccess?(): Promise<AssetAccess | null>;
  deleteRoom?(roomKey: string): Promise<void>;
  /** The contact a room server's operator gives those it turned away, or null where none is given. */
  operatorContact?(): Promise<string | null>;
  /** Takes a seat let out of its room for the page left alone back in, when its reader asks. */
  comeBackFromIdle?(): void;
  /** Gives a room server connection the login to say hello with. */
  useCredentials?(source: ServerCredentialSource | null): void;
  /** An invitation for the next room opened, from a link, sent with its hello. */
  useInvite?(invite: string): void;
  /** Asks the room server for an invitation in a role. */
  requestInvite?(role: ServerRole): Promise<InviteMessage>;
  /** Pings the room server more often while somebody looks at how the link is doing, or as before. */
  watchLink?(closely: boolean): void;
  /** Asks the room server when it last heard from each of the others. */
  askSeen?(): void;
  /** When the room server last heard from that member, by this clock, or null before it has said. */
  heardAt?(peerId: string): number | null;
  /** When the room server last said when it heard from the others, by this clock, or null before it has. */
  readonly seenAnsweredAt?: number | null;
  /**
   * Opens the way the voice call's voices travel in the room this seat is in. Only builds made with
   * the voice call have it; it is null where what holds the room carries no call, and fails where the
   * seat is in no room.
   */
  openVoice?(): Promise<VoiceTransport> | null;
  /**
   * Whether the room this seat is in carries the voice call, as the room server last said; missing
   * where every room does, as among peers. Only `onVoiceChange` and the link opening, closing or coming
   * back change it.
   */
  readonly carriesVoice?: boolean;
  /** The room's transcription as the room server last told of it; null where it transcribes none, or outside a room. */
  readonly transcription?: TranscriptionState | null;
  /** Asks the room server to turn the room's transcription on or off, as only a game master may. */
  requestTranscription?(on: boolean, tab?: string, language?: string): void;
  /**
   * Sends a clip of this seat's speech, a WAV file, for the room's transcription, the speech having
   * ended at `endedAt` by this clock. Only builds made with the voice call send any.
   */
  speak?(clip: Blob, endedAt: number): Promise<SpeechAnswer>;
}
