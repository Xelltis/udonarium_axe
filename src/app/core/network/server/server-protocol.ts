/**
 * The protocol between Udonarium Axe and a room server (the Cloudflare backend's RoomDurableObject).
 *
 * The server owns it, in `apps/cloudflare/contracts` of udonarium_axe_backend. The client keeps
 * its own copy of the types here, and the fixtures in `contract/`, copied over by
 * `scripts/sync-server-contract.mjs`, hold both sides to the same messages.
 *
 * A WebSocket frame is binary: one envelope (a client or server message) in MessagePack, gzipped
 * as a whole when that is smaller, which the leading bytes 1f 8b give away. A text frame is only
 * ever `ping`, answered with `pong` without waking the server.
 */

/**
 * Raised whenever an envelope changes, and whenever what the server shows or lets through does; a
 * hello at another version is refused with protocol-mismatch. Each time it is raised, whether the
 * version before it goes on SPOKEN_PROTOCOL_VERSIONS is decided by hand.
 */
export const PROTOCOL_VERSION = 12;

/**
 * The versions this client says hello at, newest first: PROTOCOL_VERSION, then the older ones it may
 * come back in at when a room server not yet brought up to date refuses the newest with
 * protocol-mismatch. An older version goes on only by hand, once it is checked to carry every
 * envelope and event exactly as PROTOCOL_VERSION does and to differ only in what the server shows
 * each seat and lets through, so that whatever this client sends and reads means the same to a
 * server of either version. A version whose envelopes or events differ never goes on, and nothing
 * steps down to the version before by itself. What needs a newer server than the one the seat got in
 * at is in SERVER_FEATURE_VERSIONS (`protocol-versions`), and is kept from the reader there.
 *
 * None is on: version 9 added envelopes (the voice call in the welcome and the asset token, and the
 * room's transcription asked for and told of), so a server of 8 or older is met by no version here.
 * Version 10 changed only what the server shows, but a server of 9 hands a light, a white board, an
 * ambience, a range, a ruler, an effect left standing or a loose card the master put out of sight to
 * every seat whole, so 9 is not on either. Version 11 added events (a GM having somebody leave the
 * room), and a server of 10 hands a clock kept to the game master to every seat, so 10 is not on.
 * Version 12 added envelopes (phones let in by a code, and browsers told of a room while its page is
 * closed) and events between seats that a server of 11 hands to everybody, the back of a handout among
 * them, so 11 is not on either, and this client goes out together with the room server of 12.
 */
export const SPOKEN_PROTOCOL_VERSIONS: readonly number[] = [PROTOCOL_VERSION];

/** The room server's own peer id, a shape no client id can take. */
export const AUTHORITY_PEER_ID = '@authority';

export const PING = 'ping';
export const PONG = 'pong';

export const MAX_ROOM_NAME_LENGTH = 255;
export const MAX_PASSWORD_LENGTH = 64;
/** How many can be in one room at once. */
export const MAX_MEMBERS = 32;
/** The longest command the server rolls; a longer line is rolled here. */
export const MAX_ROLL_COMMAND_LENGTH = 4000;
/** The most lines a roll asked of the server rolls alike with the dice of its own (see `RollRequest.alike`). */
export const MAX_ROLL_ALIKE = 50;
/** The longest target name a roll may carry after its result, as ` [name]`. */
export const MAX_ROLL_TARGET_NAME_LENGTH = 128;
/** The window, in seconds, that a connection's sends and rolls are counted in, starting afresh each time. */
export const RATE_WINDOW_SECONDS = 10;
/** How many rolls one connection may ask for in RATE_WINDOW_SECONDS; more are refused as rate-limited. */
export const MAX_ROLLS_PER_WINDOW = 20;
/** How long a seat may go without saying active, in seconds, before the server lets it out as idle. */
export const IDLE_SECONDS = 3 * 60 * 60;
/** How often, at most, the page says active while it is being used, in seconds. */
export const ACTIVE_REPORT_SECONDS = 5 * 60;
/** The longest name an uploaded picture or sound keeps on the server. */
export const MAX_ASSET_NAME_LENGTH = 255;
/** The most catalog items one SYNCHRONIZE_GAME_OBJECT carries. */
export const CATALOG_BATCH = 2048;
/** How long an access token lasts, in seconds. */
export const ACCESS_TOKEN_SECONDS = 15 * 60;
/** How long an asset token lasts, in seconds. */
export const ASSET_TOKEN_SECONDS = 15 * 60;
/** How long a key to the room's voice routes lasts, in seconds. */
export const VOICE_TOKEN_SECONDS = 15 * 60;
/** How long an invitation lasts, in seconds. */
export const INVITE_SECONDS = 30 * 24 * 60 * 60;
/** The most stamps one seat's record of the stamps on one line may hold, as a server keeps a guest to. */
export const MAX_REACTION_STAMPS = 32;
/** The longest identifier of a stamp in a record of the stamps on a line, as a server keeps a guest to. */
export const MAX_REACTION_STAMP_LENGTH = 256;

/** The WebSocket close code the server closes with after an error message. */
export const CLOSE_CODE = 4000;
/**
 * The close code a room server asks a seat to come back on another link with (Service Restart): every
 * few minutes on a host that keeps a link only so long (`rotate`), and when the room moves to another
 * of its instances (`moved`). No error message comes before it.
 */
export const COME_BACK_CODE = 1012;
export const COME_BACK_REASONS: readonly string[] = ['rotate', 'moved'];

/** An event between clients. The server reads only the sync events and passes the rest on untouched. */
export interface EventContext {
  eventName: string;
  data: unknown;
  /** The sender's peer id, which the server overwrites with that of the connection it came on. */
  sendFrom: string;
}

/**
 * A part in the room, which the server decides and keeps; it overwrites the role on PeerCursors.
 *
 * The same values as the client's own roles: the room's creator and those the GM makes one are
 * `gm`, those logged in are `pl`, and those not logged in watch as `guest`.
 */
export const SERVER_ROLES = ['gm', 'pl', 'guest'] as const;
export type ServerRole = (typeof SERVER_ROLES)[number];

/** Whether a value is one of the server's roles. */
export function isServerRole(value: unknown): value is ServerRole {
  return (SERVER_ROLES as readonly unknown[]).includes(value);
}

/** Whether a value is a role or nothing, as a field the server may leave out. */
function isOptionalServerRole(value: unknown): boolean {
  return value === undefined || value === null || isServerRole(value);
}

/**
 * How the user id of somebody logged in begins. A hello without an access token may not claim
 * one, since what a member may see follows their user id.
 */
export const ACCOUNT_USER_ID_PREFIX = 'acct_';

/** Somebody in the room. */
export interface Member {
  peerId: string;
  userId: string;
  role: ServerRole;
  /** What it is held in hand as, where it is a phone let in by a code (see HandheldRequest). */
  handheld?: HandheldWay;
}

// ---- client to server ----

/** The first message on a connection; nothing before it is accepted. */
export interface HelloMessage {
  type: 'hello';
  protocolVersion: number;
  peerId: string;
  userId: string;
  /** For a room with a password, which the server checks. */
  password?: string;
  /** Logged in, the access token; without one the server seats a guest. The userId must be its account's. */
  accessToken?: string;
  /** An invitation from a link, deciding the role of somebody logged in on their first visit. */
  invite?: string;
  /**
   * How long ago the page was last used, in milliseconds, so that a page left alone does not count as
   * used again each time it connects. The server lets in no hello of IDLE_SECONDS or more.
   */
  idleMs?: number;
  /** For a phone, the code it was let in by and the word it made up to be known by from then on. */
  handheld?: HandheldPass;
}

/**
 * What a phone is let in as: a second screen of whoever shows the code (`screen`), of their user id and
 * role, or a seat of its own for somebody who has nothing else (`seat`), as a player.
 */
export type HandheldWay = 'screen' | 'seat';

export interface HandheldPass {
  code: string;
  pass: string;
}

/**
 * Lets one phone in by a code this seat shows, or no longer: the phones that came by it are closed as
 * handheld-gone then. The first phone to come by a code has it for itself, by its pass. Only a GM's seat
 * may let one in as a seat of its own.
 */
export interface HandheldRequest {
  type: 'handheld';
  code: string;
  way: HandheldWay;
  on: boolean;
}

/** The longest word a phone makes up to be known by. */
export const MAX_HANDHELD_PASS_LENGTH = 128;
/** How many codes for phones one person may have out at once, those read included. */
export const MAX_HANDHELD_CODES = 20;
/** How long a code nobody has read lets a phone in, in seconds. */
export const HANDHELD_CODE_SECONDS = 15 * 60;
/** How long a code that was read goes on letting its phone in, in seconds from the first time. */
export const HANDHELD_PASS_SECONDS = 24 * 60 * 60;
/** How long somebody waits between one safety signal and the next, in seconds; one sent sooner reaches nobody. */
export const SAFETY_SIGNAL_SECONDS = 30;
/** The longest address of a browser's push service. */
export const MAX_PUSH_ENDPOINT_LENGTH = 2048;
/** How many browsers one person may be told of a room at. */
export const MAX_PUSH_ADDRESSES = 5;
/** How many notices one room sends one person in an hour; the rest are told of in one. */
export const MAX_PUSHES_PER_HOUR = 10;
/** The longest words of a line a notice carries. */
export const MAX_PUSH_WORDS_LENGTH = 80;

/** What somebody may be told of while their page is closed. */
export type PushKind = 'turn' | 'whisper' | 'called' | 'asked';

/** How somebody would be told of things while their page is closed. */
export interface PushWishes {
  kinds: PushKind[];
  /** The hours of their day nothing is told in, from one to the other; the same twice for none. */
  quietFrom: number;
  quietTo: number;
  /** The time zone their hours are of, as Asia/Tokyo. */
  zone: string;
  /** Whether what was said is told as well. */
  words: boolean;
}

/** Has this browser told of the room at an address of its own while the page is closed, or no more, for no keys. */
export interface PushRequest {
  type: 'push';
  endpoint: string;
  keys: { p256dh: string; auth: string } | null;
  wishes?: PushWishes;
}

/** A batch of events, for one peer when `to` is given and for everybody else otherwise. */
export interface SendMessage {
  type: 'send';
  to?: string;
  events: EventContext[];
}

/** Asks the server for its clock. */
export interface TimeRequest {
  type: 'time';
}

/** Asks for an invitation to the room in a role; only a GM gets one. */
export interface InviteRequest {
  type: 'invite';
  role: ServerRole;
}

/**
 * Hands the server a fresh access token without reconnecting. A seat that logged in is closed as
 * unauthorized a minute after its token runs out unless a new one arrives.
 */
export interface AuthMessage {
  type: 'auth';
  accessToken: string;
}

/** Asks for a fresh asset token before the one held runs out; the answer comes as asset-token. */
export interface AssetTokenRequest {
  type: 'asset-token';
}

/**
 * Says the page has been used since the last one, at most once every ACTIVE_REPORT_SECONDS. A seat
 * that says none for IDLE_SECONDS is let out as idle.
 */
export interface ActiveMessage {
  type: 'active';
}

/**
 * Asks when the server last heard from each of the others in the room; the answer comes as seen.
 * Each ask wakes the room, so it is asked only while somebody looks at how the links are doing.
 */
export interface SeenRequest {
  type: 'seen';
}

/**
 * A game master turns the room's transcription on or off, and chooses the tab its lines go in and the
 * language the speech is heard in (TranscriptionState). Turning it on takes `tab`, a tab right under
 * the tab list, or the one chosen before; `language` stays as it was where it is left out. A tab is
 * left out, never sent empty, before one is chosen. Everyone in the room hears of the change as a
 * TranscriptionMessage; anyone but a game master is refused.
 */
export interface TranscriptionRequest {
  type: 'transcription';
  on: boolean;
  tab?: string;
  language?: string;
}

export type ClientMessage =
  | HelloMessage
  | SendMessage
  | TimeRequest
  | InviteRequest
  | AuthMessage
  | AssetTokenRequest
  | ActiveMessage
  | SeenRequest
  | TranscriptionRequest
  | HandheldRequest
  | PushRequest;

// ---- server to client ----

/** The answer to a hello that got in. The server's catalog follows straight after. */
export interface WelcomeMessage {
  type: 'welcome';
  protocolVersion: number;
  peerId: string;
  authorityPeerId: string;
  /** The role the server gives this client, which its own PeerCursor takes on. */
  role: ServerRole;
  /**
   * The role the room keeps for a seat logged in, which `role` differs from while it watches as a
   * guest: the one it comes back to. Missing for a seat not logged in, which has none to choose.
   */
  keptRole?: ServerRole;
  /** Who else is in the room: never this client, never the server. */
  members: Member[];
  /** The server's clock, in Unix milliseconds. */
  serverTime: number;
  /**
   * The token for this room's pictures and sounds at /v1/rooms/:roomKey/assets/:sha256, sent as a
   * Bearer token. Any seat may read with it; only a GM or a PL may put something up.
   */
  assetToken: string;
  /** When the asset token runs out, in Unix milliseconds; ask for another before then. */
  assetTokenExpiresAt: number;
  /**
   * How the room server takes pictures and sounds, from one whose requests carry only so much. Without
   * it, a single PUT takes each kind up to its limit.
   */
  assetUpload?: AssetUploadPolicy;
  /**
   * The key to the room's voice routes, and its transcription; missing where the room server carries no
   * call, or its admin stopped the room's call.
   */
  voice?: VoiceWelcome;
  /** For a room kept for play over days: how many it stays for after the last one leaves. */
  kept?: KeptRooms;
  /** The key a browser is subscribed with to be told of the room; missing where the server tells nobody. */
  push?: PushOffer;
}

/** How many days a room kept for play over days stays for. */
export interface KeptRooms {
  days: number;
}

export interface PushOffer {
  /** The server's public key, in base64url. */
  key: string;
}

/** How a room server whose requests carry only so much takes the room's pictures and sounds. */
export interface AssetUploadPolicy {
  /** The most bytes a single PUT takes; anything bigger is turned away as a PUT. */
  maxPutBytes: number;
  /** Whether anything bigger may be put up straight to the store, through a ticket. */
  directUpload: boolean;
}

export interface JoinMessage {
  type: 'join';
  member: Member;
}

export interface LeaveMessage {
  type: 'leave';
  peerId: string;
}

/**
 * A batch of events. The server may slip its own events into somebody else's batch, so each
 * event's `sendFrom`, not the batch's `from`, says who sent it.
 */
export interface DataMessage {
  type: 'data';
  from: string;
  events: EventContext[];
}

export interface TimeMessage {
  type: 'time';
  serverTime: number;
}

/** When the server last heard anything from someone in the room, a ping included, by its clock (Unix milliseconds). */
export interface MemberSeen {
  peerId: string;
  heardAt: number;
}

/** The answer to seen: when the server last heard from each of the others, and its time as it answered. */
export interface SeenMessage {
  type: 'seen';
  serverTime: number;
  members: MemberSeen[];
}

/** The answer to an invite request: the invitation and when it runs out, both null for a non-GM. */
export interface InviteMessage {
  type: 'invite';
  role: ServerRole;
  invite: string | null;
  /** Unix milliseconds. */
  expiresAt: number | null;
}

/** A fresh asset token, asked for or sent when the seat's role changed, to take the old one's place. */
export interface AssetTokenMessage {
  type: 'asset-token';
  assetToken: string;
  /** Unix milliseconds. */
  expiresAt: number;
  /** The seat's role now, which a role change makes a new one; missing from an older server. */
  role?: ServerRole;
  /** The role the room keeps for a seat logged in, as the welcome tells it. */
  keptRole?: ServerRole;
  /**
   * A fresh key to the room's voice routes, to take the old one's place; missing where there is no call.
   * Its missing never says the call was stopped: only the welcome and a VoiceMessage say that.
   */
  voice?: VoiceToken;
}

// ---- the voice call ----

/**
 * The key to the room's voice routes (VOICE_PATH), sent as a Bearer token on every request to them. It
 * names the room, the seat and the person in it, and runs out VOICE_TOKEN_SECONDS after it was made; a
 * fresh one comes with every asset token.
 */
export interface VoiceToken {
  token: string;
  /** When the key stops working, in Unix milliseconds. */
  expiresAt: number;
}

/** The voice call as the welcome tells of it. */
export interface VoiceWelcome extends VoiceToken {
  /**
   * The room's transcription; missing where the room server cannot transcribe, or its admin stopped the
   * room's transcription, which then shows none.
   */
  transcription?: TranscriptionState;
}

/**
 * The room's voice call as the room server's admin changed it, to every seat in the room with a key of
 * its own: the call and its transcription as a welcome would tell them now. Without `voice`, the admin
 * stopped the room's call, its transcription with it, and the room server has already closed every
 * seat's voices at the media relay: a seat in the call leaves it. With `voice` and no `transcription`,
 * the admin stopped the transcription alone, which the room server has turned off. With both, the admin
 * let the call back, its transcription off. It comes only after the welcome.
 */
export interface VoiceMessage {
  type: 'voice';
  voice?: VoiceWelcome;
}

/**
 * The room's transcription, which only a game master changes: while it is on, the room server hears
 * each microphone in the call and writes what is said as lines in `tab`.
 */
export interface TranscriptionState {
  on: boolean;
  /** The tab the lines go in, right under the tab list; empty until a game master first chooses one. */
  tab: string;
  /** The language the speech is heard in, as an ISO 639-1 code (TRANSCRIPTION_LANGUAGE). */
  language: string;
}

/** The language of a room whose game master has chosen none. */
export const DEFAULT_TRANSCRIPTION_LANGUAGE = 'ja';

/** The form of a language a TranscriptionRequest may name. */
export const TRANSCRIPTION_LANGUAGE = /^[a-z]{2,3}$/;

/**
 * Why a TranscriptionRequest was not done, told to the one who asked alone: not a game master; turning
 * it on, a tab that is not right under the tab list, or none chosen (`invalid`); a room server that
 * cannot transcribe, or whose admin stopped the room's transcription; and the room's minutes of
 * transcription used up for the day (UTC).
 */
export const TRANSCRIPTION_REFUSALS = ['not-game-master', 'invalid', 'unavailable', 'limit'] as const;
export type TranscriptionRefusal = (typeof TRANSCRIPTION_REFUSALS)[number];

/**
 * Why the room server turned transcription off by itself: the room's minutes used up for the day, the
 * tab gone or moved from under the tab list, and speech that could not be made text several times
 * running.
 */
export const TRANSCRIPTION_STOPS = ['limit', 'tab-gone', 'failed'] as const;
export type TranscriptionStop = (typeof TRANSCRIPTION_STOPS)[number];

/**
 * The room's transcription as it stands now: to everyone as it changes, and to the one who asked alone,
 * with `refused` and the state left as it was, where a change was not done.
 */
export interface TranscriptionMessage extends TranscriptionState {
  type: 'transcription';
  /** The peer id of the game master who changed it; missing where the room server did, or refused. */
  by?: string;
  stopped?: TranscriptionStop;
  refused?: TranscriptionRefusal;
}

/**
 * The field in the attributes of a line the room server wrote from the call: the peer id of the seat
 * that said it. Only the server sets it. Lines go out as their clips are heard, which may differ a
 * little from the order the speech ended; each one's timestamp is when it ended, which they sort by.
 */
export const TRANSCRIPTION_FIELD = 'transcription';

/**
 * The value of a seat's `voiceSpeakAs` under which its lines are written with its own name; any other
 * is the identifier of the character they are written under.
 */
export const SPEAK_AS_NAME = 'name';

/**
 * The room's voice routes under /v1/rooms/:roomKey/: the media relay's own routes, which the room
 * server passes on after checking them. A seat's session there is its own; a guest pushes nothing,
 * and a pull reaches only the call sessions of seats in the room now. While the room server's admin
 * has stopped the room's call, they answer 503 voice-unavailable.
 */
export const VOICE_PATH = 'voice';

/**
 * The route a game master's or player's page sends what it says to while the room's transcription is
 * on: POST, with the voice key, Content-Type audio/wav and one clip as the body. A clip is one stretch
 * of speech from the seat's own microphone, unchanged by any voice effect: a WAV file of PCM, mono,
 * SPEECH_SAMPLE_RATE Hz, 16-bit little-endian, MIN_SPEECH_CLIP_MS to MAX_SPEECH_CLIP_MS long and at most
 * MAX_SPEECH_BODY_BYTES in all. SPEECH_ENDED_AT, in the query, says when the speech ended by the
 * server's clock, which the line written from it takes as its time. The answer is 204 once the clip is
 * heard, a line written or not; a refusal is a VoiceRefusal.
 */
export const SPEECH_PATH = 'voice/speech';

/** The query parameter of SPEECH_PATH that says when the speech ended (Unix milliseconds, the server's clock). */
export const SPEECH_ENDED_AT = 'endedAt';

/** How long before a clip came its speech may say it ended, in milliseconds. */
export const SPEECH_ENDED_AT_SLACK_MS = 60_000;

/** The rate of a clip's samples, in Hz. */
export const SPEECH_SAMPLE_RATE = 16_000;

/** The shortest clip SPEECH_PATH takes, in milliseconds. */
export const MIN_SPEECH_CLIP_MS = 500;

/** The longest clip SPEECH_PATH takes, in milliseconds. */
export const MAX_SPEECH_CLIP_MS = 30_000;

/** The largest body SPEECH_PATH takes, in bytes. */
export const MAX_SPEECH_BODY_BYTES = 1024 * 1024;

/**
 * The refusals of SPEECH_PATH after which the seat sends no more clips while it stays as it is: it
 * holds no seat in the room, or only watches.
 */
export const SPEECH_REFUSALS_FOR_THE_SEAT = ['not-seated', 'not-a-player'] as const;

/**
 * The refusals of SPEECH_PATH after which the seat holds its clips back until a TranscriptionMessage
 * says transcription is on: it is off, the room's minutes are used up, or the server cannot transcribe,
 * as while its admin has stopped the room's transcription.
 */
export const SPEECH_REFUSALS_UNTIL_ON = [
  'transcription-off',
  'transcription-limit',
  'transcription-unavailable',
] as const;

/**
 * How the voice routes refuse a request: with `errorCode` and `errorDescription`, as the media relay
 * answers, and `error`, as the room server's other routes do.
 */
export interface VoiceRefusal {
  error: string;
  errorCode: string;
  errorDescription: string;
}

/** An ICE server, as RTCPeerConnection takes one. */
export interface IceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

/** The answer to GET …/voice/generate-ice-servers: STUN, and TURN where the room server has a key for one. */
export interface IceServersResponse {
  iceServers: IceServer[];
}

/**
 * Why the server is closing the connection. It sends this, then closes with CLOSE_CODE and the
 * code as the reason; `contract/errors.json` says when each comes.
 */
export const ERROR_CODES = [
  'protocol-mismatch',
  'room-not-found',
  'room-full',
  'wrong-password',
  'hello-required',
  'bad-message',
  'too-many-messages',
  'replaced',
  'unauthorized',
  'banned',
  'expelled',
  'room-deleted',
  'idle',
  'handheld-unknown',
  'handheld-used',
  'handheld-gone',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/**
 * The refusals that may go away, so that connecting again is worth trying: a full room or a busy
 * sender later, an expired access token once it is refreshed, and a seat let out as idle once its
 * reader is back, which only the reader asks for.
 */
export const RETRYABLE_ERROR_CODES: ReadonlySet<ErrorCode> = new Set<ErrorCode>([
  'room-full',
  'too-many-messages',
  'unauthorized',
  'idle',
]);

/** Whether a code the server closed with is one worth connecting again for. */
export function isRetryableError(code: string): boolean {
  return (RETRYABLE_ERROR_CODES as ReadonlySet<string>).has(code);
}

export interface ErrorMessage {
  type: 'error';
  code: string;
  /** The server's own version, which on protocol-mismatch says which version it takes a hello at. */
  protocolVersion?: number;
}

export type ServerMessage =
  | WelcomeMessage
  | JoinMessage
  | LeaveMessage
  | DataMessage
  | TimeMessage
  | InviteMessage
  | AssetTokenMessage
  | SeenMessage
  | TranscriptionMessage
  | VoiceMessage
  | ErrorMessage;

// ---- events with the server ----

/**
 * Events only the server and its members trade.
 *
 * - AUTHORITATIVE (from the server): an ObjectContext to take on whatever its version, clearing any
 *   deletion mark; it undoes a change the sender may not make, or hands over a thing that came
 *   into view
 * - WITHDRAW (from the server): `{ identifier }` to take away without marking it deleted, for a
 *   thing that went out of view or that the sender may not make
 * - ROLE_REQUEST (to the server): `{ peerId, role }`, a GM changing somebody's role, or somebody logged in
 *   asking for themselves to watch as a guest or to come back to the role the room keeps for them
 * - ROLE_REJECTED (from the server): `{ peerId, role, reason }`, a ROLE_REQUEST turned down
 * - ROLL_REQUEST (to the server): a RollRequest, rolled with BCDice and said to everybody
 * - ROLL_REJECTED (from the server): `{ identifier, reason }`, a ROLL_REQUEST not rolled, named by
 *   the identifier of the result line asked for
 * - EXPEL_REQUEST (to the server): `{ peerId, bar }`, a GM having somebody leave the room, and with
 *   `bar` keeping them from coming back. Their seats are closed with `expelled`
 * - EXPEL_REJECTED (from the server): `{ peerId, reason }`, an EXPEL_REQUEST turned down
 * - ADMIT_REQUEST (to the server): `{ userId }`, a GM letting somebody kept out come back
 * - BARRED_MEMBERS (from the server, to a GM's seat): `{ members: { userId, name, barredAt }[] }`,
 *   everybody kept out, the whole list each time; an empty one to a seat that is a GM's no more
 *
 * The server never passes on one of those it sends itself when a client sends it.
 */
export const AuthorityEvent = {
  AUTHORITATIVE: 'AUTHORITATIVE_OBJECT',
  WITHDRAW: 'WITHDRAW_GAME_OBJECT',
  ROLE_REQUEST: 'ROLE_REQUEST',
  ROLE_REJECTED: 'ROLE_REJECTED',
  ROLL_REQUEST: 'ROLL_REQUEST',
  ROLL_REJECTED: 'ROLL_REJECTED',
  EXPEL_REQUEST: 'EXPEL_REQUEST',
  EXPEL_REJECTED: 'EXPEL_REJECTED',
  ADMIT_REQUEST: 'ADMIT_REQUEST',
  BARRED_MEMBERS: 'BARRED_MEMBERS',
} as const;

/** The events only the server sends. */
export const AUTHORITY_ONLY_EVENTS: readonly string[] = [
  AuthorityEvent.AUTHORITATIVE,
  AuthorityEvent.WITHDRAW,
  AuthorityEvent.ROLE_REJECTED,
  AuthorityEvent.ROLL_REJECTED,
  AuthorityEvent.EXPEL_REJECTED,
  AuthorityEvent.BARRED_MEMBERS,
];

/** Why a ROLE_REQUEST was turned down. */
export const ROLE_REJECT_REASONS = ['not-game-master', 'unknown-peer', 'not-logged-in', 'last-game-master'] as const;
export type RoleRejectReason = (typeof ROLE_REJECT_REASONS)[number];

/** Why an EXPEL_REQUEST was turned down. */
export const EXPEL_REJECT_REASONS = ['not-game-master', 'unknown-peer', 'game-master'] as const;
export type ExpelRejectReason = (typeof EXPEL_REJECT_REASONS)[number];

/**
 * Why a ROLL_REQUEST was not rolled: a request of the wrong shape (a line not in a tab right under
 * the tab list, a version a line does not start at, a target of the wrong form, something too big),
 * a guest in a tab guests may not speak in, too many asked for at once, too many waiting in the
 * room, a line BCDice could not roll (which rolled here would show nothing either), or a failure on
 * the server.
 */
export const ROLL_REJECT_REASONS = [
  'invalid',
  'not-allowed',
  'rate-limited',
  'busy',
  'not-a-command',
  'failed',
] as const;
export type RollRejectReason = (typeof ROLL_REJECT_REASONS)[number];

/** Whether a value is one of the reasons a roll is refused for. */
export function isRollRejectReason(value: unknown): value is RollRejectReason {
  return (ROLL_REJECT_REASONS as readonly unknown[]).includes(value);
}

/** A thing as it travels between peers; ObjectNode SyncVars sit under `syncData.attributes`. */
export interface ServerObjectContext {
  aliasName: string;
  identifier: string;
  majorVersion: number;
  minorVersion: number;
  syncData: Record<string, unknown>;
}

/**
 * Asks the server to roll a chat line's dice. The message is the result line the client would
 * have said itself, not yet placed; the server fills in its text, roll detail, tag, name, sender
 * and SERVER_ROLL_FIELD and says it to everybody, the asker included.
 *
 * The line goes in a tab right under the tab list. The server pulls a time more than ten minutes
 * before its own forward to ten minutes before, leaving later ones be; keeps majorIndex at 0 and
 * minorIndex between 0 and 1; and brings in no stamp, attachment, reply, quote or mark of editing,
 * deletion, disclosure or after-the-fact whisper.
 */
export interface RollRequest {
  message: ServerObjectContext;
  /** The command in half-width characters, perhaps with a repeat count in front (`3 2d6`). */
  command: string;
  /** The game system's id; an unknown one rolls with the plain DiceBot. */
  gameSystem: string;
  /** The speaker's name, which the result line is named after. */
  speaker: string;
  /**
   * The targeted character's name after the result, as ` [name]` with no line break, square bracket
   * or `→` in the name; anything else is refused.
   */
  suffix?: string;
  /**
   * The same line filled in for other targets, each rolled with the dice `command` threw, in turn,
   * and said as a result line of its own, for a line aimed at several targets at once where each
   * target's own numbers make a command of its own. At most MAX_ROLL_ALIKE. The request is rolled
   * whole or not at all: where any of its lines does not pass the server's checks, every one of them
   * is refused for the same reason; a line found to be no command once rolled is refused alone.
   */
  alike?: RollLine[];
}

/**
 * One more line of a RollRequest, rolled with the dice of the lines before it. Its message, command
 * and suffix are checked and filled in as the request's own are, under the request's game system and
 * speaker. Each roll takes its turn through the dice thrown for the lines before it, from the first,
 * as `SharedFaces` gives a roll made here its faces.
 */
export interface RollLine {
  message: ServerObjectContext;
  command: string;
  suffix?: string;
}

/** The sender of a line the server rolled. */
export const DICE_BOT_SENDER = 'System-BCDice';

/** The attribute the server sets true on a line it rolled, and strips from any a client sends. */
export const SERVER_ROLL_FIELD = 'serverRoll';

// ---- HTTP ----

export interface CreateRoomRequest {
  name: string;
  password?: string;
  /** Whether it is to be kept for play over days. */
  kept?: true;
}

/** The answer to creating a room. The key finds the room again; the id is only shown. */
export interface CreateRoomResponse {
  roomKey: string;
  roomId: string;
}

export interface RoomSummary {
  roomKey: string;
  roomId: string;
  name: string;
  hasPassword: boolean;
  /** How many are in it now. */
  members: number;
  /** Whether whoever listed the rooms, with their access token, is a GM of this one and may delete it. */
  deletable?: boolean;
  /** Whether it is kept for play over days. */
  kept?: boolean;
}

export interface RoomListResponse {
  rooms: RoomSummary[];
}

/**
 * The header an upload names its picture or sound in, URI-encoded. The room's asset list gives the
 * name back, and so does a HEAD or GET of the asset, in this header the page may read.
 */
export const ASSET_NAME_HEADER = 'X-Asset-Name';

/** A picture or sound the room holds. */
export interface RoomAsset {
  /** The SHA-256 of its bytes, in lowercase hex. */
  id: string;
  /** Its media type, such as image/png or audio/ogg. */
  type: string;
  size: number;
  /** The name it was put up under; empty when none was given. */
  name: string;
}

/** GET /v1/rooms/:roomKey/assets: everything the room holds, asked for with its asset token. */
export interface RoomAssetListResponse {
  assets: RoomAsset[];
}

/** What a report to the room server's operator is about: a picture or sound in the room, or the room. */
export const REPORT_TARGETS = ['asset', 'room'] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];

/** The longest reason a report may give, in characters. */
export const MAX_REPORT_REASON_LENGTH = 500;

/**
 * The body of POST /v1/rooms/:roomKey/reports: a seat of the room, of any role, tells the room
 * server's operator of something in it, with the room's asset token.
 */
export interface ReportRequest {
  target: ReportTarget;
  /** The SHA-256 of the picture or sound, for a report of one. */
  assetId?: string;
  /** Why, in the reporter's words: 1 to MAX_REPORT_REASON_LENGTH characters. */
  reason: string;
}

/** The answer to a report: its id, to quote when asking about it. */
export interface ReportResponse {
  id: string;
}

/**
 * Where to send bytes straight to the store: the bytes alone, with this method and these headers and
 * never the asset token, before `expiresAt` in Unix milliseconds.
 */
export interface DirectUploadTarget {
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresAt: number;
}

/**
 * The answer to POST /v1/rooms/:roomKey/assets/:sha256/uploads: where to put the bytes, and the ticket
 * to hand POST …/uploads/complete once they are up.
 */
export interface UploadTicketResponse {
  ticket: string;
  upload: DirectUploadTarget;
}

/** GET /v1/auth/config: the login providers; none means the Worker has neither login nor rooms. */
export interface AuthConfigResponse {
  providers: string[];
  /** Where rooms may be kept for play over days: how long they stay. */
  keptRooms?: KeptRooms;
}

/** POST /v1/auth/token: a login code with its PKCE verifier, or a refresh token to trade in. */
export type TokenRequest =
  | { grant_type: 'login_code'; code: string; code_verifier: string }
  | { grant_type: 'refresh_token'; refresh_token: string };

/** Somebody logged in. */
export interface Account {
  /** Their lasting user id, beginning with ACCOUNT_USER_ID_PREFIX, which a hello carries. */
  userId: string;
  name: string;
  avatarUrl: string | null;
}

/** The answer to POST /v1/auth/token. */
export interface TokenResponse {
  accessToken: string;
  /** Seconds the access token lasts. */
  expiresIn: number;
  /** Trades in once for the next pair; a second use revokes the whole line. */
  refreshToken: string;
  account: Account;
}

/** What a hello may carry beyond who is saying it. */
export interface HelloOptions {
  password?: string;
  accessToken?: string;
  invite?: string;
  idleMs?: number;
  handheld?: HandheldPass;
  /** The version it is said at, one of SPOKEN_PROTOCOL_VERSIONS; PROTOCOL_VERSION when not given. */
  protocolVersion?: number;
}

/**
 * The hello for a peer, carrying the password, access token and invitation only when there are some,
 * and how long the page has gone unused whenever that is given, at the version given or the newest.
 */
export function helloMessage(peerId: string, userId: string, options: HelloOptions = {}): HelloMessage {
  const protocolVersion = options.protocolVersion ?? PROTOCOL_VERSION;
  const hello: HelloMessage = { type: 'hello', protocolVersion, peerId, userId };
  if (options.password) hello.password = options.password;
  if (options.accessToken) hello.accessToken = options.accessToken;
  if (options.invite) hello.invite = options.invite;
  if (options.idleMs !== undefined) hello.idleMs = Math.max(0, Math.round(options.idleMs));
  if (options.handheld) hello.handheld = options.handheld;
  return hello;
}

/** Says the page has been used. */
export function activeMessage(): ActiveMessage {
  return { type: 'active' };
}

/** Asks for an invitation in a role. */
export function inviteRequest(role: ServerRole): InviteRequest {
  return { type: 'invite', role };
}

/** Hands over a fresh access token. */
export function authMessage(accessToken: string): AuthMessage {
  return { type: 'auth', accessToken };
}

export function assetTokenRequest(): AssetTokenRequest {
  return { type: 'asset-token' };
}

/** Asks when the server last heard from each of the others. */
export function seenRequest(): SeenRequest {
  return { type: 'seen' };
}

/** Turns the room's transcription on or off, leaving out a tab not chosen and a language not given. */
export function transcriptionRequest(on: boolean, tab?: string, language?: string): TranscriptionRequest {
  const request: TranscriptionRequest = { type: 'transcription', on };
  if (tab) request.tab = tab;
  if (language) request.language = language;
  return request;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isMember = (value: unknown): value is Member =>
  isRecord(value) &&
  typeof value['peerId'] === 'string' &&
  typeof value['userId'] === 'string' &&
  isServerRole(value['role']);

const isStringOrNull = (value: unknown): boolean => value === null || typeof value === 'string';
const isNumberOrNull = (value: unknown): boolean => value === null || typeof value === 'number';
/** Whether a value is a number or nothing, as a field the server may leave out. */
const isOptionalNumber = (value: unknown): boolean => value === undefined || typeof value === 'number';

const isEvent = (value: unknown): value is EventContext => isRecord(value) && typeof value['eventName'] === 'string';

const isMemberSeen = (value: unknown): value is MemberSeen =>
  isRecord(value) && typeof value['peerId'] === 'string' && typeof value['heardAt'] === 'number';

/** How long a kept room stays, or null for a room that is none, or a shape it has not. */
export function readKeptRooms(value: unknown): KeptRooms | null {
  const days = isRecord(value) ? value['days'] : null;
  return typeof days === 'number' && Number.isFinite(days) && days > 0 ? { days } : null;
}

/** The key a browser is subscribed with, or null where nobody is told. */
export function readPushOffer(value: unknown): PushOffer | null {
  const key = isRecord(value) ? value['key'] : null;
  return typeof key === 'string' && key.length > 0 ? { key } : null;
}

const isVoiceToken = (value: unknown): value is VoiceToken =>
  isRecord(value) && typeof value['token'] === 'string' && typeof value['expiresAt'] === 'number';

const isTranscriptionState = (value: unknown): value is TranscriptionState =>
  isRecord(value) &&
  typeof value['on'] === 'boolean' &&
  typeof value['tab'] === 'string' &&
  typeof value['language'] === 'string';

/** Whether a value is the voice call of a welcome or nothing, as a field the server may leave out. */
const isOptionalVoiceWelcome = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (isVoiceToken(value) &&
    isRecord(value) &&
    (value['transcription'] === undefined ||
      value['transcription'] === null ||
      isTranscriptionState(value['transcription'])));

const isOptionalVoiceToken = (value: unknown): boolean => value === undefined || value === null || isVoiceToken(value);

/** Whether a value is one of the given words or nothing, as a field the server may leave out. */
const isOptionalOneOf = (value: unknown, words: readonly string[]): boolean =>
  value === undefined || (typeof value === 'string' && words.includes(value));

/**
 * A decoded frame from the server as a message, or null when it has a shape no message has.
 *
 * Fields the client does not read are let through, and optional ones may be missing or null.
 */
export function readServerMessage(value: unknown): ServerMessage | null {
  if (!isRecord(value)) return null;
  switch (value['type']) {
    case 'welcome':
      return typeof value['protocolVersion'] === 'number' &&
        typeof value['peerId'] === 'string' &&
        typeof value['authorityPeerId'] === 'string' &&
        isServerRole(value['role']) &&
        isOptionalServerRole(value['keptRole']) &&
        Array.isArray(value['members']) &&
        value['members'].every(isMember) &&
        typeof value['serverTime'] === 'number' &&
        typeof value['assetToken'] === 'string' &&
        typeof value['assetTokenExpiresAt'] === 'number' &&
        isOptionalVoiceWelcome(value['voice'])
        ? (value as unknown as WelcomeMessage)
        : null;
    case 'join':
      return isMember(value['member']) ? (value as unknown as JoinMessage) : null;
    case 'leave':
      return typeof value['peerId'] === 'string' ? (value as unknown as LeaveMessage) : null;
    case 'data':
      return typeof value['from'] === 'string' && Array.isArray(value['events']) && value['events'].every(isEvent)
        ? (value as unknown as DataMessage)
        : null;
    case 'time':
      return typeof value['serverTime'] === 'number' ? (value as unknown as TimeMessage) : null;
    case 'invite':
      return isServerRole(value['role']) && isStringOrNull(value['invite']) && isNumberOrNull(value['expiresAt'])
        ? (value as unknown as InviteMessage)
        : null;
    case 'asset-token':
      return typeof value['assetToken'] === 'string' &&
        typeof value['expiresAt'] === 'number' &&
        isOptionalServerRole(value['role']) &&
        isOptionalServerRole(value['keptRole']) &&
        isOptionalVoiceToken(value['voice'])
        ? (value as unknown as AssetTokenMessage)
        : null;
    case 'transcription':
      return isTranscriptionState(value) &&
        (value['by'] === undefined || typeof value['by'] === 'string') &&
        isOptionalOneOf(value['stopped'], TRANSCRIPTION_STOPS) &&
        isOptionalOneOf(value['refused'], TRANSCRIPTION_REFUSALS)
        ? (value as unknown as TranscriptionMessage)
        : null;
    case 'voice':
      return isOptionalVoiceWelcome(value['voice']) ? (value as unknown as VoiceMessage) : null;
    case 'seen':
      return typeof value['serverTime'] === 'number' &&
        Array.isArray(value['members']) &&
        value['members'].every(isMemberSeen)
        ? (value as unknown as SeenMessage)
        : null;
    case 'error':
      return typeof value['code'] === 'string' && isOptionalNumber(value['protocolVersion'])
        ? (value as unknown as ErrorMessage)
        : null;
    default:
      return null;
  }
}

/** The code a voice route refused with, or null where the answer is not a refusal. */
export function readVoiceRefusal(value: unknown): string | null {
  return isRecord(value) && typeof value['errorCode'] === 'string' ? value['errorCode'] : null;
}

/** The ICE servers the voice routes answered with, or null when the answer is not a list of them. */
export function readIceServers(value: unknown): IceServer[] | null {
  if (!isRecord(value) || !Array.isArray(value['iceServers'])) return null;
  const servers = value['iceServers'];
  const valid = servers.every(
    (server) =>
      isRecord(server) &&
      Array.isArray(server['urls']) &&
      server['urls'].every((url) => typeof url === 'string') &&
      (server['username'] === undefined || typeof server['username'] === 'string') &&
      (server['credential'] === undefined || typeof server['credential'] === 'string')
  );
  return valid ? (servers as IceServer[]) : null;
}

/** The way the welcome says pictures and sounds go up, or null for a single PUT or a shape it has not. */
export function readAssetUploadPolicy(value: unknown): AssetUploadPolicy | null {
  return isRecord(value) && typeof value['maxPutBytes'] === 'number' && typeof value['directUpload'] === 'boolean'
    ? { maxPutBytes: value['maxPutBytes'], directUpload: value['directUpload'] }
    : null;
}

/** The upload ticket the server answered with, or null when it is not one. */
export function readUploadTicket(value: unknown): UploadTicketResponse | null {
  if (!isRecord(value) || typeof value['ticket'] !== 'string' || !isRecord(value['upload'])) return null;
  const upload = value['upload'];
  const headers = upload['headers'];
  return typeof upload['url'] === 'string' &&
    upload['method'] === 'PUT' &&
    isRecord(headers) &&
    Object.values(headers).every((header) => typeof header === 'string') &&
    typeof upload['expiresAt'] === 'number'
    ? (value as unknown as UploadTicketResponse)
    : null;
}

/** The answer to a report the server took, or null when it is not one. */
export function readReportResponse(value: unknown): ReportResponse | null {
  return isRecord(value) && typeof value['id'] === 'string' && value['id'].length > 0 ? { id: value['id'] } : null;
}

/** The room's asset list the server answered with, or null when it is not one. */
export function readRoomAssetList(value: unknown): RoomAsset[] | null {
  if (!isRecord(value) || !Array.isArray(value['assets'])) return null;
  const assets = value['assets'];
  const valid = assets.every(
    (asset) =>
      isRecord(asset) &&
      typeof asset['id'] === 'string' &&
      typeof asset['type'] === 'string' &&
      typeof asset['size'] === 'number' &&
      typeof asset['name'] === 'string'
  );
  return valid ? (assets as RoomAsset[]) : null;
}

/** Whether a value is a room as the server sums one up. */
function isRoomSummary(room: unknown): room is RoomSummary {
  return (
    isRecord(room) &&
    typeof room['roomKey'] === 'string' &&
    typeof room['roomId'] === 'string' &&
    typeof room['name'] === 'string' &&
    typeof room['hasPassword'] === 'boolean' &&
    typeof room['members'] === 'number' &&
    (room['deletable'] === undefined || typeof room['deletable'] === 'boolean')
  );
}

/** The room list the server answered with, or null when it is not one. */
export function readRoomList(value: unknown): RoomSummary[] | null {
  if (!isRecord(value) || !Array.isArray(value['rooms'])) return null;
  const rooms = value['rooms'];
  return rooms.every(isRoomSummary) ? rooms : null;
}

/** The one room the server answered GET /v1/rooms/:roomKey with, or null when it is not one. */
export function readRoom(value: unknown): RoomSummary | null {
  return isRecord(value) && isRoomSummary(value['room']) ? value['room'] : null;
}
