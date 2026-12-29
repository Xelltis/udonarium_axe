import { EventChannel } from '@axe/core/event/event-channel';
import { Logger } from '@axe/core/logging/logger';
import { readBackendUrl } from '@axe/core/network/backend-url';
import {
  AssetAccess,
  Connection,
  ConnectionCallback,
  ServerCredentials,
  ServerCredentialSource,
  SpeechAnswer,
} from '@axe/core/network/connection';
import { IPeerContext, PeerContext } from '@axe/core/network/peer-context';
import { PEER_RECONNECT_BACKOFF_MS, PeerReconnectScheduler } from '@axe/core/network/peer-reconnect-scheduler';
import { peerStatsUpdated$ } from '@axe/core/network/peer-stats-events';
import { IRoomInfo } from '@axe/core/network/room-info';
import { IdleWatch } from '@axe/core/network/server/idle-watch';
import { LinkHeartbeat, SOCKET_OPEN } from '@axe/core/network/server/link-heartbeat';
import { LinkReturn } from '@axe/core/network/server/link-return';
import {
  CHANGE,
  COMING_BACK,
  DELETION,
  identifierOf,
  keptWhileAway,
  latestChanges,
  MAX_HELD_BROADCASTS,
  MAX_HELD_EVENTS,
  Outbound,
} from '@axe/core/network/server/outbound-events';
import { pageActivity } from '@axe/core/network/server/page-activity';
import { protocolVersionAfterMismatch } from '@axe/core/network/server/protocol-versions';
import { SendPacer } from '@axe/core/network/server/send-pacer';
import { NO_BACKEND, SERVER_UNREACHABLE } from '@axe/core/network/server/server-errors';
import { decodeFrame, encodeFrame, encodeSendFrames } from '@axe/core/network/server/server-frames';
import {
  ACCOUNT_USER_ID_PREFIX,
  activeMessage,
  assetTokenRequest,
  AssetUploadPolicy,
  authMessage,
  AuthorityEvent,
  ClientMessage,
  CLOSE_CODE,
  COME_BACK_CODE,
  COME_BACK_REASONS,
  CreateRoomResponse,
  DataMessage,
  EventContext,
  type HandheldPass,
  type HandheldWay,
  helloMessage,
  InviteMessage,
  inviteRequest,
  isRetryableError,
  Member,
  PONG,
  PushRequest,
  readAssetUploadPolicy,
  readKeptRooms,
  readPushOffer,
  readServerMessage,
  SeenMessage,
  seenRequest,
  ServerMessage,
  ServerRole,
  SPEECH_PATH,
  SPOKEN_PROTOCOL_VERSIONS,
  TranscriptionMessage,
  transcriptionRequest,
  TranscriptionState,
  VOICE_PATH,
  VoiceToken,
  VoiceWelcome,
  WelcomeMessage,
} from '@axe/core/network/server/server-protocol';
import {
  apiUrl,
  createRoom,
  deleteRoom,
  fetchOperatorContact,
  findRoom,
  isBanned,
  listRooms,
  roomInfoOf,
  roomSocketUrl,
  ServerRoomApiError,
} from '@axe/core/network/server/server-room-api';
import { AccessTokenRenewal, AssetTokenRenewal } from '@axe/core/network/server/token-renewal';
import { WrittenDeletions } from '@axe/core/network/server/written-deletions';
import type { VoiceTransport } from '@axe/core/voice/voice-transport';

/**
 * How long a member missing from the welcome on getting back in is kept for, before it is taken to
 * have left: a room server spread over instances that changed hands lets everybody back in one by
 * one, and the others coming back meanwhile is no leaving and joining. The same as its seats are
 * kept for a socket it asked to come back.
 */
export const MISSING_MEMBER_GRACE_MS = 15_000;

/** How long each further try to get back into the room waits, once the first few have failed. */
export const SERVER_RECONNECT_STEADY_MS = 15_000;

/**
 * How long a seat that was in the room goes on trying to get back in after its link dropped, before
 * the session ends: long enough for a line that went for some minutes, or a phone put down, to come
 * back to the same room without anybody letting the seat in again.
 */
export const SERVER_RECONNECT_GIVE_UP_MS = 10 * 60_000;
/**
 * How long sends gather before they go out as one frame. It keeps a busy table, sixty frames a
 * second at most, well inside the server's limit of 2000 frames in ten seconds.
 */
export const SEND_GATHER_MS = 16;
/** How many events go out in one batch at most, so that the budget fills in steps. */
const SEND_CHUNK_EVENTS = 1_500;
/** How long an invite request waits for the server's answer. */
export const INVITE_TIMEOUT_MS = 10_000;
/** The refusal for a hello whose login is gone or belongs to somebody else. */
const UNAUTHORIZED = 'unauthorized';
/** The refusal for a seat whose page was left alone, which comes back only when its reader asks. */
const IDLE = 'idle';
/** The refusal for a seat whose sender or account the room server's operator banned. */
const BANNED = 'banned';
/** The refusal for a hello at a version the room server does not speak, which names the one it does. */
const PROTOCOL_MISMATCH = 'protocol-mismatch';

const SOCKET_KEY = 'room-server';

/** What the room server's admin took away from the room's voice call: the call, or its transcription alone. */
interface VoiceWithdrawal {
  readonly call: boolean;
  readonly transcription: boolean;
}

interface InviteWaiter {
  role: ServerRole;
  resolve: (message: InviteMessage) => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * A connection through a room server: one WebSocket to the room's Durable Object, which relays
 * between the members and keeps the table as the authority peer.
 *
 * The members are the peers. The authority is not among them: it is reported once as connected,
 * so that the catalogs are traded with it, and named by authorityPeerId. Nothing is echoed back;
 * Network hands a sender its own messages.
 *
 * A connection lost after getting in is tried again with the same peer id, after 1, 2, 4, 8 and
 * 15 seconds; the server lets the new one in and closes nothing, since the old one is gone. A
 * refusal ends the session with an error, except for a full room or too many messages once in the
 * room, which are tried again in the same way. Joining a full room is refused at once.
 *
 * Logged in, the seat is the account's: its user id replaces the one the session was opened with,
 * and every hello carries a fresh access token. A token the server turns down is refreshed and
 * tried once more. Not logged in, the seat is a guest's, whose user id may not look like an
 * account's.
 *
 * The first hello is said at the newest protocol version. A room server not yet brought up to date
 * refuses it with protocol-mismatch, naming its own version, and the hello is said again at that one
 * where this client speaks it (SPOKEN_PROTOCOL_VERSIONS): at once on the way into the room, and as
 * the next try for a seat getting back in. Each version is refused once at most on a way in; with
 * none left, the refusal ends the session as any other does. Getting back in says the version the
 * server last let the seat in at, so that a link the server asks back every few minutes does not
 * start with a refusal each time; a server brought up to date meanwhile refuses that one, naming its
 * new version, which the next try says.
 */
export class ServerConnection implements Connection {
  readonly callback: ConnectionCallback = new ConnectionCallback();
  bandwidthUsage: number = 0;

  /** This device's peer id, or the placeholder '???' until a session opens. */
  get peerId(): string {
    return this.me.peerId;
  }
  /** Ids of the other members in the room, sorted. */
  get peerIds(): string[] {
    return [...this.members.keys()].sort();
  }
  get peer(): IPeerContext {
    return this.me;
  }
  /** The other members in the room. */
  get peers(): IPeerContext[] {
    return [...this.members.values()];
  }
  get authorityPeerId(): string | undefined {
    return this.authority?.peerId;
  }
  get authorityOpen(): boolean {
    return this.authority?.isOpen ?? false;
  }
  get serverClockOffset(): number | undefined {
    return this.everWelcomed ? this.clockOffset : undefined;
  }
  get roomKey(): string | undefined {
    return this.room?.roomKey;
  }
  get serverRole(): ServerRole | undefined {
    return this.role ?? undefined;
  }
  get keptRole(): ServerRole | undefined {
    return this.keptServerRole ?? undefined;
  }
  /** The protocol version the server last let this seat in at; none before it has, or once closed. */
  get protocolVersion(): number | undefined {
    return this.welcomedVersion ?? undefined;
  }
  /** How long the room server took to answer the last ping, in milliseconds; 0 before any answer on this link. */
  get roundTripMs(): number {
    return this.heartbeat.roundTripMs;
  }

  private baseUrl = '';
  private me: PeerContext = PeerContext.parse('???');
  private authority: PeerContext | null = null;
  private readonly members: Map<string, PeerContext> = new Map();
  private room: { roomKey: string; password: string } | null = null;
  private role: ServerRole | null = null;
  /** The role the room keeps for this seat logged in, as the server last told it. */
  private keptServerRole: ServerRole | null = null;
  private credentialSource: ServerCredentialSource | null = null;
  /**
   * Whether the seat was opened for the login's account, and so says hello with the login's token.
   * The login decides it, not whether the user id looks like an account's.
   */
  private accountSeat = false;
  private invite = '';
  private handheld: HandheldPass | null = null;
  private actsFor = '';
  /** How many days the room stays for after the last one leaves, where it is kept for play over days. */
  keptDays: number | null = null;
  /** The key a browser is subscribed with to be told of the room while its page is closed. */
  pushKey: string | null = null;
  /** How the room server takes pictures and sounds, from the welcome; none for a single PUT. */
  private assetUpload: AssetUploadPolicy | null = null;
  /**
   * How far the server's clock is ahead of this one, in milliseconds, from the welcome. The asset
   * token runs out by the server's clock, so a clock running behind would renew it too late.
   */
  private clockOffset = 0;
  private retriedUnauthorized = false;
  private inviteWaiters: InviteWaiter[] = [];
  /** When the room server last heard from each of the others, by this clock, as it last answered seen. */
  private readonly heard = new Map<string, number>();
  /** When the room server last answered seen, by this clock, or null before it has. */
  private heardAnsweredAt: number | null = null;
  /**
   * What every request to the room's voice routes carries: the seat's key to them, swapped in as each
   * fresh one comes with the asset token.
   */
  private readonly voiceHeaders = new Headers();
  /** Whether the room server carries the voice call, as its last welcome said. */
  private voiceCarried = false;
  /**
   * Said each time the seat comes back into the room after it left for good, as after a link that
   * dropped, the room server having closed whatever its voice pushed and pulled as it left.
   */
  private readonly seatRenewed = new EventChannel<void>();
  /** The room's transcription as the server last told of it; null where it transcribes none, or outside a room. */
  private transcribing: TranscriptionState | null = null;

  private socket: WebSocket | null = null;
  private welcomed = false;
  private everWelcomed = false;
  /** Whether the server closed the link asking the seat to come back on another. */
  private askedBack = false;
  /**
   * Whether the seat is coming back on a new link the server asked for, with nobody told it went.
   * Should that link fail, they are told then, and the seat gets back in as after any dropped link.
   */
  private comingBack = false;
  private stopped = false;
  private refusal: string | null = null;
  /** The version the server named as its own with its refusal of the link going, or null where it named none. */
  private refusalVersion: number | null = null;
  /**
   * The version the next hello says: the newest spoken on opening, another after a refusal for
   * protocol-mismatch, and the one the server last let the seat in at for getting back in.
   */
  private helloVersion: number;
  /** The versions refused for protocol-mismatch since the seat was last let in, none of which is said again. */
  private refusedVersions: number[] = [];
  /** The version the server last let the seat in at. */
  private welcomedVersion: number | null = null;
  /** The tries of a seat that was in the room to get back in, which go on for some minutes. */
  private readonly reconnectScheduler = new PeerReconnectScheduler(
    PEER_RECONNECT_BACKOFF_MS,
    SERVER_RECONNECT_STEADY_MS,
    SERVER_RECONNECT_GIVE_UP_MS
  );
  /** The tries of a seat not yet in the room, asked back on another link, which are few. */
  private readonly entryScheduler = new PeerReconnectScheduler();
  /** Whether the reader was told the seat is getting back in, since it was last in the room. */
  private retryingTold = false;
  private readonly linkReturn = new LinkReturn();
  /** The last use the hello on its way says, which the server takes up once it lets the seat in. */
  private helloInputAt = 0;
  /** Let out of the room for the page left alone; the seat comes back only when its reader asks. */
  private leftAlone = false;

  private outbound: Outbound[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private sending: Promise<void> = Promise.resolve();
  /** The writing of the connection's own messages, such as the hello or an invitation asked for, which is not paced. */
  private posting: Promise<void> = Promise.resolve();
  private inbound: Promise<void> = Promise.resolve();
  /** The members missing from the welcome on getting back in, each until taken to have left. */
  private readonly missing = new Map<string, ReturnType<typeof setTimeout>>();
  /** Requests to the server sent while getting back into the room, to send once back in. */
  private held: Outbound[] = [];
  /** Batches handed on to be written to the link and not written yet, oldest first. */
  private unwritten: Outbound[] = [];
  private readonly pacer = new SendPacer();
  private readonly deletionsWritten = new WrittenDeletions();
  private readonly heartbeat = new LinkHeartbeat({
    isCurrent: (socket) => socket === this.socket,
    welcomed: () => this.welcomed,
    lost: (socket, code, reason) => {
      socket.close(code, reason);
      if (socket === this.socket) this.socketClosed();
    },
  });
  private readonly idleWatch = new IdleWatch({
    inRoom: () => this.welcomed,
    reportActive: () => this.post(activeMessage()),
    tell: (state) => this.callback.onIdle?.(state),
  });
  private readonly accessTokenRenewal = new AccessTokenRenewal({
    userId: () => this.me.userId,
    inRoom: () => this.welcomed,
    credentials: () => this.credentialSource?.credentials(),
    hand: (accessToken) => this.post(authMessage(accessToken)),
  });
  private readonly assetTokenRenewal = new AssetTokenRenewal({
    inRoom: () => this.welcomed,
    clockOffset: () => this.clockOffset,
    ask: () => this.post(assetTokenRequest()),
  });

  /**
   * A connection that says hello at the versions given, newest first: those this client speaks,
   * unless a spec stands in a list of its own.
   */
  constructor(private readonly spokenVersions: readonly number[] = SPOKEN_PROTOCOL_VERSIONS) {
    this.helloVersion = spokenVersions[0];
  }

  /** Takes the room server's address from the app config's backend url. */
  configure(config: Record<string, unknown>): void {
    this.baseUrl = readBackendUrl(config);
  }

  /** Opens a session in no room. Nothing connects; the lobby lists the rooms over HTTP. */
  openStandby(userId?: string): void {
    this.stopped = false;
    pageActivity.watch();
    void this.standBy(userId ?? PeerContext.generateUserId());
  }

  private async standBy(userId: string): Promise<void> {
    const peer = await this.makePeer(() => PeerContext.create(userId));
    if (!peer || this.stopped) return;
    this.me = peer;
    this.accountSeat = false;
    peer.isOpen = true;
    this.callback.onOpen?.(peer);
  }

  /** The peer made, or null once the session has been ended for its failing to be made. */
  private async makePeer(make: () => Promise<PeerContext>): Promise<PeerContext | null> {
    try {
      return await make();
    } catch (reason) {
      const error = reason instanceof Error ? reason : new Error(String(reason));
      if (!this.stopped) this.fail(error.name, `the peer could not be made: ${error.message}`);
      return null;
    }
  }

  /** Gives the connection the login to say hello with; without one every seat is a guest's. */
  useCredentials(source: ServerCredentialSource | null): void {
    this.credentialSource = source;
  }

  /** The code a phone comes in by, and as whose second screen where it is one, for the room opened next. */
  useHandheld(handheld: HandheldPass | null, actsFor: string): void {
    this.handheld = handheld;
    this.actsFor = handheld ? actsFor : '';
  }

  /** An invitation for the room opened next, carried by its hello until the server lets it in. */
  useInvite(invite: string): void {
    this.invite = invite;
  }

  /**
   * Opens a session in the room the key finds. The peer id carries the room but no password:
   * the server checks the password, which travels in the hello. Logged in, the seat takes the
   * account's user id in place of the one given.
   */
  open(userId: string, roomId: string, roomName: string, password: string, roomKey?: string): void {
    this.stopped = false;
    pageActivity.watch();
    void this.openAs(userId, roomId, roomName, password, roomKey);
  }

  private async openAs(userId: string, roomId: string, roomName: string, password: string, roomKey?: string) {
    let credentials: ServerCredentials | null | undefined;
    try {
      // A phone is let in by its code, whoever its browser is logged in as.
      credentials = this.handheld ? null : await this.credentialSource?.credentials();
    } catch (reason) {
      if (!this.stopped) this.fail(isBanned(reason) ? BANNED : SERVER_UNREACHABLE, 'the login could not be refreshed');
      return;
    }
    const seatedAs = this.actsFor || (credentials?.userId ?? this.guestUserId(userId));
    const code = this.handheld?.code;
    const peer = await this.makePeer(() =>
      code
        ? PeerContext.createPhone(seatedAs, roomId, roomName, code)
        : PeerContext.createRoom(seatedAs, roomId, roomName, '')
    );
    if (!peer || this.stopped) return;
    peer.password = password;
    this.me = peer;
    this.accountSeat = credentials != null;
    if (!roomKey) {
      this.fail('room-not-found', 'no key to find the room by');
      return;
    }
    this.room = { roomKey, password };
    this.helloVersion = this.spokenVersions[0];
    this.refusedVersions = [];
    this.connectSocket();
  }

  /**
   * A guest's user id, never an account's, which a hello without a token may not claim: neither one
   * that looks like an account's, nor that of an account the page was logged in as.
   */
  private guestUserId(userId: string): string {
    const isAccount = userId.startsWith(ACCOUNT_USER_ID_PREFIX) || this.credentialSource?.isAccountUserId(userId);
    return isAccount ? PeerContext.generateUserId() : userId;
  }

  /** Leaves the room for good, without reporting anything. */
  close(): void {
    this.stopped = true;
    this.teardown();
    this.me.isOpen = false;
    this.members.clear();
    this.heard.clear();
    this.heardAnsweredAt = null;
    this.transcribing = null;
    this.voiceCarried = false;
    this.keptDays = null;
    this.pushKey = null;
    this.authority = null;
    this.welcomedVersion = null;
    this.rejectInviteWaiters('the connection closed');
  }

  /** Lets go of the server at once, for a page being hidden or unloaded. */
  leaveImmediately(): void {
    this.stopped = true;
    const kept = [...this.held, ...this.keptBatchesOf([...this.unwritten, ...this.outbound])];
    if (this.authority) this.authority.isOpen = false;
    this.teardown();
    // A page left for the cache may be shown again, and then sends what it would have held.
    this.held = kept;
  }

  /** Comes back after leaveImmediately, when the page stayed after all, saying the link went meanwhile. */
  async rejoinAfterLeave(): Promise<void> {
    if (!this.room) return;
    this.stopped = false;
    if (this.authority && this.everWelcomed) this.callback.onDisconnect?.(this.authority);
    this.connectSocket();
  }

  /**
   * Whether sends are on their way out to the link, as a big load or deletion is for seconds while
   * held back to keep inside the server's limits, or held to go once back in; unlike what is only
   * gathering to go out in a moment.
   */
  get sendsPending(): boolean {
    return this.unwritten.length > 0 || this.held.length > 0;
  }

  /** The server decides who is in the room; there is nobody to connect to by hand. */
  connect(_peer: IPeerContext): boolean {
    return false;
  }

  disconnect(_peer: IPeerContext): boolean {
    return false;
  }

  disconnectAll(): void {}

  /**
   * Queues events for one peer, or for everybody else when sendTo is omitted. They go out
   * together after SEND_GATHER_MS. Nothing is sent outside the room, as SkyWay sends nothing
   * with nobody connected; the catalogs traded on getting back in mend what was missed.
   */
  send(data: unknown, sendTo?: string): void {
    if (!Array.isArray(data) || data.length === 0) return;
    const events = data as EventContext[];
    if (!this.welcomed) {
      this.hold(events, sendTo);
      return;
    }
    const last = this.outbound.at(-1);
    if (last && last.to === sendTo) {
      last.events.push(...events);
    } else {
      this.outbound.push({ to: sendTo, events: [...events] });
    }
    if (this.flushTimer == null) {
      this.flushTimer = setTimeout(() => {
        this.flushTimer = null;
        this.flush();
      }, SEND_GATHER_MS);
    }
  }

  /**
   * Keeps the requests to the server, and the changes, deletions and words on what comes back sent
   * to everybody, among events sent while getting back into the room, to send once back in; the rest
   * go, as SkyWay drops what it sends with nobody connected. Only deletions count toward the limit:
   * a word that something comes back is kept past it, as without it what came back would be deleted
   * again, and the changes kept are only the last of each object between deletions.
   */
  private hold(events: EventContext[], sendTo: string | undefined): void {
    if (!this.everWelcomed || this.stopped) return;
    const limit = sendTo === undefined ? MAX_HELD_BROADCASTS : MAX_HELD_EVENTS;
    const counts = (event: EventContext) => event.eventName !== COMING_BACK && event.eventName !== CHANGE;
    const held = this.held.filter((batch) => batch.to === sendTo);
    let room = limit - held.reduce((count, batch) => count + batch.events.filter(counts).length, 0);
    const kept = this.keptOf(events, sendTo).filter((event) => {
      if (!counts(event)) return true;
      room--;
      return room >= 0;
    });
    if (kept.length > 0) this.held = latestChanges([...this.held, { to: sendTo, events: kept }]);
  }

  /** The batches with only what is kept while getting back into the room, those left with nothing dropped. */
  private keptBatchesOf(batches: Outbound[]): Outbound[] {
    return batches.flatMap((batch) => {
      const events = this.keptOf(batch.events, batch.to);
      return events.length > 0 ? [{ to: batch.to, events }] : [];
    });
  }

  /** What among events for one peer, or for everybody, is kept while getting back into the room. */
  private keptOf(events: EventContext[], sendTo: string | undefined): EventContext[] {
    return keptWhileAway(events, sendTo, this.authority?.peerId);
  }

  async listAllPeers(): Promise<string[]> {
    return this.peerIds;
  }

  /**
   * The rooms on the server, those the reader may delete marked when logged in. A login that cannot
   * be refreshed just now lists them unmarked. It rejects when the server cannot be reached or refuses.
   */
  async listAllRooms(): Promise<IRoomInfo[]> {
    const accessToken = await (this.credentialSource?.accessToken() ?? Promise.resolve(null)).catch(() => null);
    return (await listRooms(this.baseUrl, accessToken)).map(roomInfoOf);
  }

  /** One room on the server found by its key, null when there is none; it rejects when the server cannot say. */
  async findRoom(roomKey: string): Promise<IRoomInfo | null> {
    const accessToken = await (this.credentialSource?.accessToken() ?? Promise.resolve(null)).catch(() => null);
    const room = await findRoom(this.baseUrl, roomKey, accessToken);
    return room && roomInfoOf(room);
  }

  /**
   * Creates a room on the server as whoever is logged in, sending the password only when there is one,
   * and to be kept for play over days where that is asked.
   */
  createRoom(name: string, password: string, isKept = false): Promise<CreateRoomResponse> {
    const request = { name, ...(password.length > 0 ? { password } : {}), ...(isKept ? { kept: true as const } : {}) };
    return this.asLoggedIn((accessToken) => createRoom(this.baseUrl, request, accessToken));
  }

  /** Deletes a room on the server as whoever is logged in, which only a GM of the room may. */
  deleteRoom(roomKey: string): Promise<void> {
    return this.asLoggedIn((accessToken) => deleteRoom(this.baseUrl, roomKey, accessToken));
  }

  /** The contact the operator gives those the server turned away, or null where none is given. */
  operatorContact(): Promise<string | null> {
    return fetchOperatorContact(this.baseUrl);
  }

  /**
   * Makes a request as whoever is logged in, and once more with a fresh access token should the
   * server turn the one held down while it still looked good here, as after its signing key changed.
   */
  private async asLoggedIn<T>(request: (accessToken: string | null) => Promise<T>): Promise<T> {
    const accessToken = (await this.credentialSource?.accessToken()) ?? null;
    try {
      return await request(accessToken);
    } catch (error) {
      if (!(error instanceof ServerRoomApiError) || error.status !== 401 || !accessToken) throw error;
      const fresh = await this.credentialSource?.replaceRejected(accessToken);
      if (!fresh || fresh === accessToken) throw error;
      return request(fresh);
    }
  }

  /**
   * Asks the server for an invitation in a role. A GM gets one; anybody else gets a null
   * invitation. It rejects outside the room or when the server does not answer in time.
   */
  requestInvite(role: ServerRole): Promise<InviteMessage> {
    if (!this.welcomed) return Promise.reject(new Error('not in a room'));
    return new Promise<InviteMessage>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.inviteWaiters = this.inviteWaiters.filter((waiter) => waiter.timer !== timer);
        reject(new Error('the room server did not answer the invite request'));
      }, INVITE_TIMEOUT_MS);
      this.inviteWaiters.push({ role, resolve, reject, timer });
      this.post(inviteRequest(role));
    });
  }

  private connectSocket(): void {
    if (!this.room || this.stopped) return;
    let url: string;
    try {
      url = roomSocketUrl(this.baseUrl, this.room.roomKey);
    } catch {
      this.fail(NO_BACKEND, 'no room server is configured');
      return;
    }
    const socket = new WebSocket(url);
    socket.binaryType = 'arraybuffer';
    this.socket = socket;
    this.welcomed = false;
    this.refusal = null;
    this.refusalVersion = null;
    socket.onopen = () => {
      if (socket !== this.socket) return;
      void this.sayHello(socket);
      this.heartbeat.start(socket);
    };
    socket.onmessage = (event: MessageEvent) => {
      if (socket !== this.socket) return;
      if (typeof event.data !== 'string') {
        this.heartbeat.heard();
        this.receive(socket, new Uint8Array(event.data as ArrayBuffer));
        return;
      }
      if (event.data !== PONG) {
        this.heartbeat.heard();
        return;
      }
      this.heartbeat.answered();
      peerStatsUpdated$.emit();
    };
    socket.onclose = (event: CloseEvent) => {
      if (socket !== this.socket) return;
      // The reason repeats the error message's code, should the close overtake the message.
      if (this.refusal == null && event.code === CLOSE_CODE && event.reason) this.refusal = event.reason;
      this.askedBack = event.code === COME_BACK_CODE && COME_BACK_REASONS.includes(event.reason);
      this.socketClosed();
    };
    socket.onerror = () => {
      // a close always follows, and decides what comes next
    };
  }

  /**
   * Says hello with a fresh access token for the seat's account. A login that is gone, or that is
   * now somebody else's, cannot speak for the seat, so the session ends as unauthorized.
   */
  private async sayHello(socket: WebSocket): Promise<void> {
    const userId = this.me.userId;
    let accessToken = '';
    if (this.accountSeat) {
      let credentials;
      try {
        credentials = await this.credentialSource?.credentials();
      } catch (reason) {
        if (socket !== this.socket) return;
        if (isBanned(reason)) this.fail(BANNED, 'the login could not be refreshed for a ban');
        else socket.close(4001, 'the login could not be refreshed');
        return;
      }
      if (socket !== this.socket) return;
      if (credentials?.userId !== userId) {
        this.fail(UNAUTHORIZED, 'the login for this seat is gone');
        return;
      }
      accessToken = credentials.accessToken;
    }
    this.accessTokenRenewal.carried = accessToken || null;
    this.helloInputAt = pageActivity.lastInputAt;
    this.post(
      helloMessage(this.me.peerId, userId, {
        password: this.room?.password,
        accessToken,
        invite: this.invite,
        idleMs: Date.now() - this.helloInputAt,
        handheld: this.handheld ?? undefined,
        protocolVersion: this.helloVersion,
      })
    );
  }

  private receive(socket: WebSocket, bytes: Uint8Array): void {
    this.bandwidthUsage += bytes.byteLength;
    this.inbound = this.inbound.then(async () => {
      try {
        const message = readServerMessage(await decodeFrame(bytes));
        if (message) {
          this.handle(message, socket);
        } else {
          Logger.warn('[ServerConnection] a frame of no known shape');
        }
      } catch (e) {
        Logger.warn('[ServerConnection] an unreadable frame', e);
      } finally {
        this.bandwidthUsage -= bytes.byteLength;
      }
    });
  }

  /**
   * Takes a message from the server as it came on the link given, while that link is still the one in
   * use. One read only after its link closed, or after the seat left the room, is let go, as a frame
   * that comes in on a link no longer in use is: a refusal on it was already taken from the close, and
   * a welcome would let into the room a seat that has left it or is on its way back in on another link.
   */
  private handle(message: ServerMessage, socket: WebSocket): void {
    if (socket !== this.socket) return;
    switch (message.type) {
      case 'welcome':
        this.welcome(message);
        return;
      case 'join':
        this.addMember(message.member);
        return;
      case 'leave':
        this.removeMember(message.peerId);
        return;
      case 'data':
        this.deliver(message);
        return;
      case 'time':
        return;
      case 'invite':
        this.answerInvite(message);
        return;
      case 'asset-token':
        this.assetTokenRenewal.take(message.assetToken, message.expiresAt);
        this.takeVoiceKey(message.voice);
        this.takeRole(message.role, message.keptRole);
        return;
      case 'seen':
        this.takeSeen(message);
        return;
      case 'transcription':
        this.takeTranscription(message);
        return;
      case 'voice':
        if (this.welcomed) this.tellVoiceCall(this.takeVoiceCall(message.voice, true), true);
        return;
      case 'error':
        this.refusal = message.code;
        this.refusalVersion = message.protocolVersion ?? null;
        return;
    }
  }

  /** Keeps when the server last heard from each of the others, as a while before now by this clock. */
  private takeSeen(message: SeenMessage): void {
    const now = Date.now();
    this.heardAnsweredAt = now;
    this.heard.clear();
    for (const member of message.members) {
      this.heard.set(member.peerId, now - Math.max(0, message.serverTime - member.heardAt));
    }
    peerStatsUpdated$.emit();
  }

  private welcome(message: WelcomeMessage): void {
    this.welcomed = true;
    this.welcomedVersion = this.helloVersion;
    this.refusedVersions = [];
    const cameBack = this.comingBack;
    this.comingBack = false;
    // A role changed while the link was down is told as any change is, once the seat is back.
    const roleBefore = this.everWelcomed ? this.role : message.role;
    this.role = message.role;
    this.keptServerRole = message.keptRole ?? null;
    this.keptDays = readKeptRooms(message.kept)?.days ?? null;
    this.pushKey = readPushOffer(message.push)?.key ?? null;
    this.clockOffset = message.serverTime - Date.now();
    this.assetUpload = readAssetUploadPolicy(message.assetUpload);
    // Taken before anybody hears the seat is in, so that what they do then may reach the room's
    // pictures and sounds already.
    this.assetTokenRenewal.take(message.assetToken, message.assetTokenExpiresAt);
    this.assetTokenRenewal.start();
    const withdrawn = this.takeVoiceCall(message.voice, this.everWelcomed);
    // A guest's invitation waits for a login; only an account's first visit takes it. A seat
    // watching is welcomed as a guest, but the role the room keeps for it tells it is an account.
    if (message.role !== 'guest' || message.keptRole) this.invite = '';
    this.retriedUnauthorized = false;
    this.reconnectScheduler.reset(SOCKET_KEY);
    this.entryScheduler.reset(SOCKET_KEY);
    this.retryingTold = false;
    this.linkReturn.start(() => this.linkMayBeBack());
    this.idleWatch.start(this.helloInputAt);
    const authority = PeerContext.parse(message.authorityPeerId);
    authority.isOpen = true;
    this.authority = authority;
    this.me.isOpen = true;
    if (this.everWelcomed) {
      this.callback.onReconnect?.(this.me, cameBack ? 'resumed' : 'recovered');
      if (!cameBack) this.seatRenewed.emit();
    } else {
      this.everWelcomed = true;
      this.callback.onOpen?.(this.me);
    }
    this.callback.onConnect?.(authority);
    if (roleBefore !== message.role) this.callback.onRoleChange?.(message.role);
    this.tellVoiceCall(withdrawn, withdrawn.call);
    const present = new Set(message.members.map((member) => member.peerId));
    for (const peerId of [...this.members.keys()]) {
      if (present.has(peerId) || this.missing.has(peerId)) continue;
      this.missing.set(
        peerId,
        setTimeout(() => this.removeMember(peerId), MISSING_MEMBER_GRACE_MS)
      );
    }
    for (const member of message.members) this.addMember(member);
    const held = latestChanges(this.held);
    this.held = [];
    for (const batch of held) this.send(batch.events, batch.to);
    if (this.accountSeat) this.accessTokenRenewal.start();
  }

  /**
   * At a sign that the network or the page is back: a seat waiting to get back in tries at once, and a
   * link that looks open is made sure of at once, as it may have gone meanwhile without a word.
   */
  private linkMayBeBack(): void {
    if (!this.reconnectScheduler.runNow(SOCKET_KEY)) this.heartbeat.confirm();
  }

  /** Takes the room's transcription as it stands now, and tells of it. */
  private takeTranscription(message: TranscriptionMessage): void {
    if (!this.welcomed) return;
    this.transcribing = { on: message.on, tab: message.tab, language: message.language };
    this.callback.onTranscription?.({ message, withdrawn: false });
  }

  /**
   * Takes the room's voice call as a welcome or a VoiceMessage tells of it now: whether the room carries
   * it, the seat's key to it, and its transcription. Says what the room server's admin has taken away
   * since the room server last told of them, where it told of them before (`toldBefore`): the call, or
   * the transcription of a call that goes on.
   */
  private takeVoiceCall(voice: VoiceWelcome | undefined, toldBefore: boolean): VoiceWithdrawal {
    const carriedBefore = toldBefore && this.voiceCarried;
    const transcribedBefore = toldBefore && this.transcribing !== null;
    this.voiceCarried = voice != null;
    if (voice) this.takeVoiceKey(voice);
    else this.voiceHeaders.delete('Authorization');
    const transcription = voice?.transcription;
    this.transcribing = transcription
      ? { on: transcription.on, tab: transcription.tab, language: transcription.language }
      : null;
    return { call: carriedBefore && !voice, transcription: transcribedBefore && voice != null && !transcription };
  }

  /**
   * Tells of the room's transcription as it stands now and whether it was taken away, and, where asked
   * (`toldCall`), of the call: whether it was taken away.
   */
  private tellVoiceCall(withdrawn: VoiceWithdrawal, toldCall: boolean): void {
    const message: TranscriptionMessage | null = this.transcribing
      ? { type: 'transcription', ...this.transcribing }
      : null;
    this.callback.onTranscription?.({ message, withdrawn: withdrawn.transcription });
    if (toldCall) this.callback.onVoiceChange?.(withdrawn.call);
  }

  /** Whether the room carries the voice call, as the room server last said; false outside a room. */
  get carriesVoice(): boolean {
    return this.voiceCarried;
  }

  /** The room's transcription as the server last told of it; null where it transcribes none, or outside a room. */
  get transcription(): TranscriptionState | null {
    return this.transcribing;
  }

  /** Lets one phone in by a code this seat shows, or lets go of whoever came by it. */
  askHandheld(code: string, way: HandheldWay, on: boolean): void {
    if (this.welcomed) this.post({ type: 'handheld', code, way, on });
  }

  /** Has this browser told of the room while its page is closed, or no more. */
  askPush(request: Omit<PushRequest, 'type'>): void {
    if (this.welcomed) this.post({ type: 'push', ...request });
  }

  /** Asks the server to turn the room's transcription on or off, once the seat is in the room. */
  requestTranscription(on: boolean, tab?: string, language?: string): void {
    if (this.welcomed) this.post(transcriptionRequest(on, tab, language));
  }

  /**
   * Sends a clip of this seat's speech for the room's transcription, the speech having ended at
   * `endedAt` by this clock, which the server is told by its own. Only builds made with the voice call
   * send any; a clip made while the seat is between links is lost, and one where the server carries
   * no call is refused.
   */
  speak(clip: Blob, endedAt: number): Promise<SpeechAnswer> {
    if (AXE_EXPERIMENTAL_VOICE) {
      const room = this.room;
      if (!room || !this.welcomed) return Promise.resolve('dropped');
      if (!this.voiceCarried) return Promise.resolve('refused');
      const route = {
        url: apiUrl(this.baseUrl, `/v1/rooms/${encodeURIComponent(room.roomKey)}/${SPEECH_PATH}`),
        headers: this.voiceHeaders,
        renewKey: async () => (await this.refreshAssetAccess()) !== null,
      };
      const serverEndedAt = endedAt + this.clockOffset;
      return import('@axe/core/network/server/server-speech').then(({ sendSpeech }) =>
        sendSpeech(route, clip, serverEndedAt)
      );
    }
    return Promise.resolve('refused');
  }

  /** Takes a fresh key to the room's voice routes, for every request to them from now on. */
  private takeVoiceKey(voice: VoiceToken | undefined): void {
    if (voice) this.voiceHeaders.set('Authorization', `Bearer ${voice.token}`);
  }

  /**
   * The room's voices, carried by the media relay the room server passes the seat's requests on to;
   * loaded only by builds made with the voice call, and null where the room server carries no call or
   * the seat is in no room.
   */
  openVoice(): Promise<VoiceTransport> | null {
    if (AXE_EXPERIMENTAL_VOICE) {
      const room = this.room;
      if (!room || !this.welcomed || !this.voiceCarried) return null;
      const voiceRoom = {
        prefix: apiUrl(this.baseUrl, `/v1/rooms/${encodeURIComponent(room.roomKey)}/${VOICE_PATH}`),
        headers: this.voiceHeaders,
        seatRenewed: this.seatRenewed,
      };
      return import('@axe/core/network/server/server-voice').then(({ openServerVoice }) => openServerVoice(voiceRoom));
    }
    return null;
  }

  /**
   * Takes on a role the server says the seat has now, and the role the room keeps for it where the
   * server says, and tells of it when either changed: a GM making a seat that watches a guest leaves
   * its role as it was, but takes away the one it would come back to.
   */
  private takeRole(role: ServerRole | undefined, keptRole?: ServerRole): void {
    if (!role || !this.welcomed) return;
    const kept = keptRole ?? this.keptServerRole;
    if (role === this.role && kept === this.keptServerRole) return;
    this.role = role;
    this.keptServerRole = kept;
    this.callback.onRoleChange?.(role);
  }

  /** The room's pictures and sounds as this seat may reach them: the room and the token, while in it. */
  get assetAccess(): AssetAccess | null {
    const token = this.assetTokenRenewal.token;
    if (!this.welcomed || !this.room || !token) return null;
    const access: AssetAccess = { roomKey: this.room.roomKey, token };
    if (this.assetUpload) access.upload = this.assetUpload;
    access.clockOffset = this.clockOffset;
    return access;
  }

  /**
   * Asks for a fresh asset token now, for one the asset store turned down, and gives the access once
   * it comes. Outside a room, without an answer after a while, or on leaving the room, it gives null.
   */
  refreshAssetAccess(): Promise<AssetAccess | null> {
    if (!this.welcomed) return Promise.resolve(null);
    return this.assetTokenRenewal.whenFresh(() => this.assetAccess);
  }

  private addMember(member: Member): void {
    this.stopMissing(member.peerId);
    if (this.members.has(member.peerId) || member.peerId === this.me.peerId) return;
    const peer = PeerContext.parse(member.peerId);
    peer.userId = member.userId;
    peer.isOpen = true;
    this.members.set(member.peerId, peer);
    this.callback.onConnect?.(peer);
  }

  private stopMissing(peerId: string): void {
    clearTimeout(this.missing.get(peerId));
    this.missing.delete(peerId);
  }

  private removeMember(peerId: string): void {
    this.stopMissing(peerId);
    const peer = this.members.get(peerId);
    if (!peer) return;
    this.members.delete(peerId);
    this.heard.delete(peerId);
    peer.isOpen = false;
    this.callback.onDisconnect?.(peer);
  }

  /**
   * Hands on a batch. The server sets each event's sender, and slips its own events into other
   * batches, so an event keeps its own `sendFrom`; only one without it takes the batch's.
   */
  private deliver(message: DataMessage): void {
    const from =
      this.members.get(message.from) ??
      (message.from === this.authority?.peerId ? this.authority : PeerContext.parse(message.from));
    for (const event of message.events) {
      if (typeof event.sendFrom !== 'string' || event.sendFrom.length === 0) event.sendFrom = message.from;
    }
    this.keepWhatTheServerHandsBack(message.events);
    this.callback.onData?.(from, this.withoutWhatIsBeingDeleted(message.events));
  }

  /**
   * Leaves out what the server hands back of something whose deletion is yet to go out from here,
   * as one turned down for a change made before it: taken back now, it would stay on this seat
   * alone once the deletion goes through, which the server tells back only when it got the
   * deletion before handing the object back. What the server says once it has the deletion is
   * taken as usual.
   */
  private withoutWhatIsBeingDeleted(events: EventContext[]): EventContext[] {
    const authority = this.authority?.peerId;
    const handedBack = (event: EventContext) =>
      event.eventName === AuthorityEvent.AUTHORITATIVE && event.sendFrom === authority;
    if (!events.some(handedBack)) return events;
    const deleting = new Set<string>();
    for (const batch of [...this.held, ...this.unwritten, ...this.outbound]) {
      for (const event of batch.events) if (event.eventName === DELETION) deleting.add(identifierOf(event) ?? '');
    }
    return events.filter((event) => !handedBack(event) || !deleting.has(identifierOf(event) ?? ''));
  }

  /**
   * Drops the deletions yet to go out of what the server hands back on turning down a deletion this
   * link carried, as a tab a player may not delete and its lines, which come back with it: sent
   * after the server's while for keeping them is up, as after getting back into the room, they would
   * delete those lines for everyone. Only what was deleted here, and what comes back under it, is
   * taken so. What else comes back with it, handed back for a change turned down, keeps the
   * deletions behind it, the server not having turned those down, or only the object would stay,
   * emptied.
   */
  private keepWhatTheServerHandsBack(events: EventContext[]): void {
    const kept = this.deletionsWritten.takenBack(events, this.authority?.peerId);
    if (kept.size === 0) return;
    const unless = (event: EventContext) => event.eventName !== DELETION || !kept.has(identifierOf(event) ?? '');
    for (const batch of [...this.held, ...this.unwritten, ...this.outbound]) {
      if (batch.events.some((event) => !unless(event))) batch.events = batch.events.filter(unless);
    }
  }

  private answerInvite(message: InviteMessage): void {
    const waiter = this.inviteWaiters.find((candidate) => candidate.role === message.role);
    if (!waiter) return;
    this.inviteWaiters = this.inviteWaiters.filter((candidate) => candidate !== waiter);
    clearTimeout(waiter.timer);
    waiter.resolve(message);
  }

  private rejectInviteWaiters(reason: string): void {
    for (const waiter of this.inviteWaiters) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error(reason));
    }
    this.inviteWaiters = [];
  }

  private socketClosed(): void {
    const wasWelcomed = this.welcomed;
    const askedBack = this.askedBack;
    this.askedBack = false;
    this.socket = null;
    this.welcomed = false;
    this.heartbeat.stop();
    this.accessTokenRenewal.stop();
    this.assetTokenRenewal.stop();
    this.idleWatch.stop();
    this.keepUnsent();
    if (askedBack && this.tryComingBack(wasWelcomed)) return;
    const wasComingBack = this.comingBack;
    this.comingBack = false;
    if ((wasWelcomed || wasComingBack) && this.authority) {
      this.authority.isOpen = false;
      this.callback.onDisconnect?.(this.authority);
    }
    for (const peerId of [...this.members.keys()]) this.removeMember(peerId);
    if (this.stopped) return;
    this.decideAfterDrop();
  }

  /**
   * Lets what was still gathering to go out go with the link, but for the requests kept for later,
   * those already on their way out ahead of the rest.
   */
  private keepUnsent(): void {
    this.keepRequests(this.unwritten);
    this.unwritten = [];
    this.stopPacing();
    this.keepRequests(this.outbound);
    this.dropQueued();
  }

  /**
   * Whether a seat the server asked back on another link is on its way back, so that nobody is told
   * it went. One that was in the room comes straight back: the welcome sets the members right. Asked
   * back before its first welcome, as while the room changes hands, a seat coming in tries again
   * after the usual wait. One that was coming back unseen, one stopped and one refused are told of
   * the drop instead, as after any link that failed.
   */
  private tryComingBack(wasWelcomed: boolean): boolean {
    if (this.stopped || this.refusal != null) return false;
    if (wasWelcomed) {
      this.comingBack = true;
      this.connectSocket();
      return true;
    }
    return !this.everWelcomed && this.entryScheduler.schedule(SOCKET_KEY, () => this.connectSocket()) != null;
  }

  /**
   * What follows a link that dropped, for a seat not stopped: it leaves for the page left alone,
   * tries the login again for a token turned down, says hello at another version for one the server
   * does not speak, ends the session for a refusal it cannot try again after or for a server never
   * reached, and otherwise tries the link again, ending the session where no try is left.
   */
  private decideAfterDrop(): void {
    const refusal = this.refusal;
    const refusalVersion = this.refusalVersion;
    this.refusal = null;
    this.refusalVersion = null;
    if (refusal === IDLE) {
      this.leaveForIdle();
      return;
    }
    if (refusal === UNAUTHORIZED) {
      void this.retryUnauthorized();
      return;
    }
    if (refusal === PROTOCOL_MISMATCH && this.sayHelloAtAnotherVersion(refusalVersion)) return;
    if (refusal != null && (!isRetryableError(refusal) || !this.everWelcomed)) {
      this.fail(refusal, `the room server refused: ${refusal}`);
      return;
    }
    if (refusal == null && !this.everWelcomed) {
      this.fail(SERVER_UNREACHABLE, 'the room server could not be reached');
      return;
    }
    this.tryGettingBackIn();
  }

  /**
   * Says hello again at another version this client speaks, after the server refused the last one for
   * protocol-mismatch: the version the server named where it did. A seat on its way into the room
   * says it at once, the server having answered; a seat getting back in says it as its next try, which
   * keeps the waits and the end of the tries. Tells whether there was a version left to say it at.
   */
  private sayHelloAtAnotherVersion(serverVersion: number | null): boolean {
    this.refusedVersions.push(this.helloVersion);
    const next = protocolVersionAfterMismatch(this.refusedVersions, serverVersion, this.spokenVersions);
    if (next === null) return false;
    Logger.info(`[ServerConnection] the room server refused version ${this.helloVersion}; saying hello at ${next}`);
    this.helloVersion = next;
    if (this.everWelcomed) this.tryGettingBackIn();
    else this.connectSocket();
    return true;
  }

  /**
   * Schedules the next try of a seat that was in the room to get back in, telling its reader so at
   * the first of them, or ends the session where the tries have gone on as long as they are given.
   */
  private tryGettingBackIn(): void {
    if (this.reconnectScheduler.schedule(SOCKET_KEY, () => this.connectSocket()) == null) {
      this.fail(SERVER_UNREACHABLE, 'the room server stayed out of reach');
      return;
    }
    if (this.retryingTold) return;
    this.retryingTold = true;
    this.callback.onReconnect?.(this.me, 'retrying');
  }

  /**
   * Tries once more with a refreshed access token after the server turned one down, as it does
   * a token that ran out. A second refusal, or a login that is gone, ends the session.
   */
  private async retryUnauthorized(): Promise<void> {
    const rejected = this.accessTokenRenewal.carried;
    if (this.retriedUnauthorized || !rejected || !this.credentialSource) {
      this.fail(UNAUTHORIZED, 'the room server refused the login');
      return;
    }
    this.retriedUnauthorized = true;
    let replaced: string | null;
    try {
      replaced = await this.credentialSource.replaceRejected(rejected);
    } catch (reason) {
      if (this.stopped) return;
      if (isBanned(reason)) {
        this.fail(BANNED, 'the login could not be refreshed for a ban');
        return;
      }
      // The login could not be refreshed just now, with the server out of reach: that says nothing
      // of the login, so the seat gets back in as after a dropped link, which asks again.
      this.retriedUnauthorized = false;
      if (!this.everWelcomed) this.fail(SERVER_UNREACHABLE, 'the login could not be refreshed');
      else this.tryGettingBackIn();
      return;
    }
    if (this.stopped) return;
    if (!replaced) {
      this.fail(UNAUTHORIZED, 'the login could not be refreshed');
      return;
    }
    this.connectSocket();
  }

  /** Ends the session and says why. A session that was in the room is reported closed first. */
  private fail(code: string, message: string): void {
    const wasOpen = this.me.isOpen;
    this.stopped = true;
    this.teardown();
    this.me.isOpen = false;
    if (wasOpen) this.callback.onClose?.(this.me);
    this.rejectInviteWaiters(message);
    this.callback.onError?.(this.me, code, message, null);
  }

  private teardown(): void {
    this.reconnectScheduler.cancelAll();
    this.entryScheduler.cancelAll();
    this.retryingTold = false;
    this.linkReturn.end();
    this.idleWatch.end();
    this.leftAlone = false;
    for (const peerId of [...this.missing.keys()]) this.stopMissing(peerId);
    this.askedBack = false;
    this.comingBack = false;
    this.heartbeat.stop();
    this.accessTokenRenewal.stop();
    this.assetTokenRenewal.stop();
    this.held = [];
    this.unwritten = [];
    this.stopPacing();
    this.dropQueued();
    const socket = this.socket;
    this.socket = null;
    this.welcomed = false;
    // Out of the room, there is no fresh token to wait for.
    this.assetTokenRenewal.release();
    if (socket && socket.readyState <= SOCKET_OPEN) socket.close(1000);
  }

  /**
   * Holds for the next link the requests to the server, and the deletions and words on what comes
   * back, among batches sent while in the room that never went out, all of them whatever the limits
   * on what is sent while getting back in; the rest are left to the catalogs traded on getting back in.
   */
  private keepRequests(batches: Outbound[]): void {
    if (!this.everWelcomed || this.stopped) return;
    this.held.push(...this.keptBatchesOf(batches));
  }

  private dropQueued(): void {
    if (this.flushTimer != null) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    this.outbound = [];
  }

  private flush(): void {
    const batches = this.outbound.flatMap((batch) =>
      Array.from({ length: Math.ceil(batch.events.length / SEND_CHUNK_EVENTS) }, (_, index) => ({
        to: batch.to,
        events: batch.events.slice(index * SEND_CHUNK_EVENTS, (index + 1) * SEND_CHUNK_EVENTS),
      }))
    );
    this.outbound = [];
    this.unwritten.push(...batches);
    const socket = this.socket;
    this.sending = this.sending
      .then(() => this.write(socket, batches))
      .catch((e) => Logger.warn('[ServerConnection] a send failed', e));
  }

  /**
   * Writes batches to the link in order, each once the window has room. A link that goes, or is
   * going, keeps what was not written yet for socketClosed, which holds the requests among them
   * ahead of what gathered behind them.
   */
  private async write(socket: WebSocket | null, batches: Outbound[]): Promise<void> {
    for (const batch of batches) {
      if (!this.unwritten.includes(batch)) return;
      const encoded = batch.events;
      let frames = await encodeSendFrames(encoded, batch.to);
      await this.pacer.roomFor(batch, frames.length, () => this.unwritten.includes(batch));
      if (!this.unwritten.includes(batch)) return;
      if (batch.events !== encoded) frames = await encodeSendFrames(batch.events, batch.to);
      if (socket == null || socket !== this.socket || socket.readyState !== SOCKET_OPEN) return;
      for (const frame of frames) socket.send(frame);
      this.pacer.wrote(batch.events.length, frames.length);
      this.deletionsWritten.note(batch.events);
      this.unwritten = this.unwritten.filter((waiting) => waiting !== batch);
    }
  }

  /** Forgets what the link had written, a new one being counted afresh, and ends any wait for it. */
  private stopPacing(): void {
    this.pacer.reset();
    this.deletionsWritten.clear();
  }

  /**
   * Sends one message of the connection's own, such as the hello, never held back behind a big load
   * going out. None of them has to keep its place among the events.
   */
  private post(message: ClientMessage): void {
    const socket = this.socket;
    this.posting = this.posting
      .then(async () => {
        const frame = await encodeFrame(message);
        if (socket != null && socket === this.socket && socket.readyState === SOCKET_OPEN) socket.send(frame);
      })
      .catch((e) => Logger.warn('[ServerConnection] a send failed', e));
  }

  /** Asks the server for its pings more often while somebody looks at how the link is doing, or as before. */
  watchLink(closely: boolean): void {
    this.heartbeat.watch(closely);
  }

  /** Asks the server when it last heard from each of the others, once the seat is in the room. */
  askSeen(): void {
    if (this.welcomed) this.post(seenRequest());
  }

  /** When the server last heard from that member, by this clock, or null before it has said. */
  heardAt(peerId: string): number | null {
    return this.heard.get(peerId) ?? null;
  }

  /** When the server last said when it heard from the others, by this clock, or null before it has. */
  get seenAnsweredAt(): number | null {
    return this.heardAnsweredAt;
  }

  /**
   * Takes a seat let out for the page left alone back into its room, on the same peer id, once its
   * reader asks. Nothing happens unless it was let out so.
   */
  comeBackFromIdle(): void {
    if (!this.leftAlone || this.stopped) return;
    this.leftAlone = false;
    this.reconnectScheduler.reset(SOCKET_KEY);
    this.connectSocket();
  }

  /**
   * Stays out of the room the server let the seat out of for the page left alone, connecting again
   * only when its reader asks, and says so.
   */
  private leaveForIdle(): void {
    this.leftAlone = true;
    this.idleWatch.end();
    this.reconnectScheduler.cancelAll();
    this.entryScheduler.cancelAll();
    this.callback.onIdle?.('left');
  }
}
