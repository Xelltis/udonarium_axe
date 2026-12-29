import { domainPeerDisconnect$ } from '@axe/core/event/domain-events';
import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { getAuthorityPeerId, getMyPeerId, getPeerContext, getPeerIds } from '@axe/core/network/peer-context-source';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { GameObject, ObjectContext } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DEFAULT_CHAT_BUBBLE_CODES, DEFAULT_CHAT_COLOR_CODES } from '@axe/domain/chat/constants';
import { DEFAULT_PEER_ROLE, PeerRole } from '@axe/domain/peer/peer-role';
import { Vote } from '@axe/domain/vote/vote';

const PEER_DISCONNECT_TIMEOUT_MS = 30_000;

/** How many cursors that went are remembered by the user they stood for. */
const GONE_CURSORS_KEPT = 256;

/** The name a cursor starts with, until the reader gives one. */
export const DEFAULT_CURSOR_NAME = 'プレイヤー';
/** The picture a cursor starts with, the plain avatar, until the reader chooses one. */
export const DEFAULT_CURSOR_IMAGE_IDENTIFIER = 'none_icon';

type UserId = string;
type PeerId = string;
type ObjectIdentifier = string;

@SyncObject('PeerCursor')
export class PeerCursor extends GameObject {
  @SyncVar() userId: UserId = '';
  @SyncVar() peerId: PeerId = '';
  @SyncVar() name = '';
  @SyncVar() imageIdentifier = '';
  @SyncVar() role: PeerRole = DEFAULT_PEER_ROLE;

  @SyncVar() lastControlImageIdentifier = '';
  @SyncVar() lastControlCharacterName = '';
  @SyncVar() lastControlImageIndex = 0;
  @SyncVar() lastControlSendFrom = '';

  // The answer given to a vote or a roll call, and which vote it was.
  // The move this peer is working out under strict play, so the table watches it being made
  // rather than only seeing where the piece ended up. Cleared the moment the piece is set down.
  /** The piece being walked, or nothing where this peer is not walking one. */
  @SyncVar() movingCharacterIdentifier = '';
  /** The table it is being walked on, since a cell means nothing without the grid it is in. */
  @SyncVar() movingTableIdentifier = '';
  /** The way it is being walked, as cell numbers separated by commas. */
  @SyncVar() movingWay = '';
  /** Whether that move is being taken over what stands in the way. Written as a word, not a flag. */
  @SyncVar() movingJumping = '';
  /** The name of the kind of move being worked out, empty for the room's first or plain kind. */
  @SyncVar() movingKind = '';
  /**
   * The way a move on a table with no grid is drawn along, as `x,y` points in table pixels joined by
   * spaces; empty for a move counted in cells, or no move at all. Kept apart from `movingWay`, whose
   * cells an older version would read these points as.
   */
  @SyncVar() movingPoints = '';
  /**
   * The move this peer has stopped to let the room step into, by an id of its own, while it waits for
   * the answers; empty otherwise. The way is the one written above.
   */
  @SyncVar() movingDeclared = '';
  /**
   * This peer's answer to a move another peer declared: `id|pass`, or `id|along|piece,piece` for the
   * pieces stepping in together that far along the way, in table pixels.
   */
  @SyncVar() interruptAnswer = '';
  /** A game master's word on a declared move: `id|now` to settle it with the answers in, `id|drop` to let it go. */
  @SyncVar() interruptVerdict = '';
  /**
   * The ruler this peer is laying on the table, as `encodeRulerLine` writes it, for the room to see it
   * measure; empty while it has none laid.
   */
  @SyncVar() measuring = '';
  /** The table that ruler is laid on, since a point means nothing on another table. */
  @SyncVar() measuringTable = '';
  /**
   * `2` once this peer's version keeps engagement zones in order as the room asks, the pieces standing
   * in one counted in it and its tokens stood as the room says, so it may be the one that writes what
   * follows from them. `1` on a cursor from a version that keeps them in order without those, and empty
   * on one from a version that knows nothing of zones.
   */
  @SyncVar() zoneProtocol = '';
  /**
   * `1` once this peer's version draws the raised ground of a table and stands what is on it there.
   * Empty on a cursor from a version that knows nothing of the ground, to which the table is flat.
   */
  @SyncVar() groundProtocol = '';
  /**
   * `1` once this peer's version counts a turn down again when it comes back to a piece that had the
   * countdown of its opening given back as it waited. Empty on a cursor from a version before that.
   */
  @SyncVar() turnProtocol = '';
  /**
   * `1` once this peer's version knows the hands characters hold, and shows the cards in a hand of a
   * piece it owns as its own. Empty on a cursor from a version before that, to which such a hand is
   * the hand of somebody who has left.
   */
  @SyncVar() handProtocol = '';
  /**
   * `1` once this peer's version knows the pictures laid on the floor of a table. Empty on a cursor
   * from a version before that, which shows none of them and leaves them out of a room it saves.
   */
  @SyncVar() floorPictureProtocol = '';
  /**
   * `1` once this peer's version keeps to the limits a room puts on its players and guests (see
   * `readPlayLimits`). Empty on a cursor from a version before that, on whose screen none of them
   * holds: a player there handles what the room keeps from players, and a guest there is offered no
   * stamp to put on a line.
   */
  @SyncVar() playLimitsProtocol = '';
  /**
   * `1` once this peer's version knows doors locked with a key and switches that work doors. Empty on
   * a cursor from a version before that, on whose screen a locked door opens to a hand, and a switch
   * that works a door does nothing to it when pressed there.
   */
  @SyncVar() doorLockProtocol = '';
  /**
   * `2` once this peer's version goes on adventures (see `DungeonRun`) as this one does. `1` on a cursor
   * from a version that goes on them by fewer rules, and empty on one from a version before that, whose
   * seat sees the pieces of one move. Neither of those runs any of it.
   */
  @SyncVar() adventureProtocol = '';
  /**
   * `1` once this peer's version lets a body have its parts each take a turn of their own (see
   * `readPartTurns`). Empty on a cursor from a version before that, which lists no part in the round,
   * so while one that may take turns is in the room the parts act in their body's turn.
   */
  @SyncVar() partTurnProtocol = '';
  /**
   * `1` once this peer's version shows the safety signal. Empty on a cursor from a version before that, on whose
   * screen no signal ever shows and which offers no button to give one.
   */
  @SyncVar() safetyProtocol = '';
  /**
   * `1` once this peer's version is handed the roles of a scenario. Empty on a cursor from a version before that, which
   * has nowhere to show what it is handed.
   */
  @SyncVar() handoutProtocol = '';
  /**
   * The phones this user holds beside this screen, by their peer ids with commas between (see `HandheldDeskService`). Each
   * is a peer of its own with no cursor, so that whoever has one is one person still.
   */
  @SyncVar() handheld = '';

  /**
   * The mark of the piece of an adventure this peer is carrying by hand, which is nowhere until it is put
   * down; empty otherwise.
   */
  @SyncVar() carrying = '';

  /**
   * This seat's bet at the chō-han table, as `writeBet` writes it; empty while it has none. Kept here so
   * every seat writes only its own.
   */
  @SyncVar() chohanBet = '';

  /**
   * This seat's bet at the sic bo table, as `writeBet` writes it; empty while it has none. Kept here so
   * every seat writes only its own.
   */
  @SyncVar() sicboBets = '';

  /**
   * Where this seat stands in the voice call, as only the seat itself writes it: empty while it is
   * out of the call, `listen` while it only listens, `on` or `off` with its microphone. Builds made
   * without the voice call leave it empty and pass on what others write.
   */
  @SyncVar() voice = '';

  /**
   * How the others reach this seat's voice, as the seat itself writes it: its publication in a SkyWay
   * room, its track on a room server; empty while the seat sends none.
   */
  @SyncVar() voiceTrack = '';

  /**
   * Under which name the room server's transcription of the call writes this seat's lines: `name` for
   * the seat's own, or the identifier of the character it speaks as.
   */
  @SyncVar() voiceSpeakAs = '';

  /**
   * The character this seat speaks as in the chat while it is in the voice call, whose piece is ringed
   * on the table as the seat speaks; empty out of the call or speaking as itself.
   */
  @SyncVar() voiceCharacter = '';

  /** Whether this seat is keeping the voices of the call in its recording of the session just now. */
  @SyncVar() voiceRecording = false;

  @SyncVar() voteAnswer = -1; // the index of the option chosen in the vote; -2 for an abstention
  @SyncVar() voteId = -1; // the ID of the vote answered

  private _reConnectPass = '';

  private _timestampSend = -1;
  private _timestampReceive = -1;

  private _timeDiffUp = 0;
  private _timeDiffDown = 0;
  private _timeLatency = 99999;

  private _firstTimeSignNo = -1;
  private _lastTimeSignNo = -1;
  private _totalTimeSignNum = 0;

  private _timeout = 40; // in seconds
  private _isDisConnect = true;

  private _debugTimeShift = 0;
  private _debugReceiveDelay = 0;

  /**
   * Whether this peer has gone silent: no heartbeat has arrived within the timeout or, through a
   * room server, which sends no heartbeats, the server no longer lists it.
   *
   * Local to each screen and not synced; true until the first heartbeat is heard.
   */
  get isDisConnect(): boolean {
    return this._isDisConnect;
  }
  set isDisConnect(flag: boolean) {
    this._isDisConnect = flag;
  }

  /** The send time, by the sender's clock, stamped on the last heartbeat received from this peer. */
  get timestampSend(): number {
    return this._timestampSend;
  }
  set timestampSend(time: number) {
    this._timestampSend = time;
  }

  /**
   * The local time the last heartbeat from this peer arrived, which the disconnect check measures from.
   *
   * Writing it adds the local debug receive delay.
   */
  get timestampReceive(): number {
    return this._timestampReceive;
  }
  set timestampReceive(time: number) {
    this._timestampReceive = time + this._debugReceiveDelay;
  }

  /** How far behind a heartbeat from us arrived at this peer, as that peer measured and reported it, in ms. */
  get timeDiffUp(): number {
    return this._timeDiffUp;
  }
  set timeDiffUp(time: number) {
    this._timeDiffUp = time;
  }

  /** How far this peer's last heartbeat arrived behind its send time, measured here, in ms. */
  get timeDiffDown(): number {
    return this._timeDiffDown;
  }
  set timeDiffDown(time: number) {
    this._timeDiffDown = time;
  }

  /**
   * The round-trip delay to this peer, the sum of the two one-way differences, in ms.
   *
   * Clock differences between the two machines cancel out in the sum. It stays at a very large placeholder
   * until the peer has reported a measurement back.
   */
  get timeLatency(): number {
    return this._timeLatency;
  }
  set timeLatency(time: number) {
    this._timeLatency = time;
  }

  /** Milliseconds added to the timestamps this user sends in heartbeats, to try out clock skew when debugging. */
  get debugTimeShift(): number {
    return this._debugTimeShift;
  }
  set debugTimeShift(time: number) {
    this._debugTimeShift = time;
  }

  /** Milliseconds added to heartbeat receive times, to try out a slow connection when debugging. */
  get debugReceiveDelay(): number {
    return this._debugReceiveDelay;
  }
  set debugReceiveDelay(time: number) {
    this._debugReceiveDelay = time;
  }

  /** Seconds without a heartbeat before a peer is announced as disconnected; never less than one. */
  get timeout(): number {
    return this._timeout > 0 ? this._timeout : 1;
  }
  set timeout(time: number) {
    this._timeout = time;
  }

  /** The sequence number of the first heartbeat received from this peer; -1 until one arrives. */
  get firstTimeSignNo(): number {
    return this._firstTimeSignNo;
  }
  set firstTimeSignNo(num: number) {
    this._firstTimeSignNo = num;
  }

  /** The sequence number of the latest heartbeat received from this peer. */
  get lastTimeSignNo(): number {
    return this._lastTimeSignNo;
  }
  set lastTimeSignNo(num: number) {
    this._lastTimeSignNo = num;
  }

  /**
   * How many heartbeats have been received from this peer.
   *
   * Compared with the span of sequence numbers, it shows how many were lost on the way.
   */
  get totalTimeSignNum(): number {
    return this._totalTimeSignNum;
  }
  set totalTimeSignNum(num: number) {
    this._totalTimeSignNum = num;
  }

  /** The room password this user joined with, kept locally and never synced so a reconnect can rejoin. */
  get reConnectPass(): string {
    return this._reConnectPass;
  }
  set reConnectPass(pass: string) {
    this._reConnectPass = pass;
  }

  /** The room's shared vote, which this peer's answer belongs to. */
  get vote(): Vote | null {
    return ObjectStore.instance.get<Vote>('Vote');
  }

  static myCursor: PeerCursor = null!;
  private static userIdMap: Map<UserId, ObjectIdentifier> = new Map();
  private static peerIdMap: Map<PeerId, ObjectIdentifier> = new Map();
  /** The user each cursor that left the store stood for, by its identifier, the latest last. */
  private static goneUserIds: Map<ObjectIdentifier, UserId> = new Map();

  /**
   * Forgets my own cursor and which cursor stands for which user and peer, so the next test starts
   * with nobody known. Only a test between two of its own has any reason to say this.
   */
  static forget(): void {
    PeerCursor.myCursor = null!;
    PeerCursor.userIdMap = new Map();
    PeerCursor.peerIdMap = new Map();
    PeerCursor.goneUserIds = new Map();
  }

  chatColorCode: string[] = [...DEFAULT_CHAT_COLOR_CODES];
  /** Which of the three this seat speaks in as itself, from 0: as its browser keeps it, like the colours themselves. */
  chatColorSlot = 0;
  /** The bubble each colour is shown on, per theme. An empty entry is worked out instead. */
  chatBubbleLight: string[] = [...DEFAULT_CHAT_BUBBLE_CODES];
  chatBubbleDark: string[] = [...DEFAULT_CHAT_BUBBLE_CODES];
  private cleanups: (() => void)[] = [];

  /** Whether this cursor stands for the local user. */
  get isMine(): boolean {
    return PeerCursor.myCursor && PeerCursor.myCursor === this;
  }
  /** Whether this peer is the game master. */
  get isGameMaster(): boolean {
    return this.role === PeerRole.GameMaster;
  }
  /** Whether this peer joined as a guest who watches without changing anything. */
  get isGuest(): boolean {
    return this.role === PeerRole.Guest;
  }
  /** Whether this peer is a player. */
  get isPlayer(): boolean {
    return this.role === PeerRole.Player;
  }

  /**
   * The local user's id: the one on their own cursor, or before that exists, outside a room, the one
   * the peer context holds; empty before either has one, the peer context of a line not yet open
   * included, which holds none at all.
   */
  static get myUserId(): string {
    const fromCursor = PeerCursor.myCursor?.userId ?? '';
    return fromCursor.length > 0 ? fromCursor : (getPeerContext().userId ?? '');
  }

  /** The local user's role; a player until their own cursor exists. */
  static get myRole(): PeerRole {
    return PeerCursor.myCursor?.role ?? DEFAULT_PEER_ROLE;
  }
  /** This seat as a chat tab asks about it: the local user's role and id. */
  static get mySeat(): { role: PeerRole; userId: string } {
    return { role: PeerCursor.myRole, userId: PeerCursor.myUserId };
  }
  /** Whether the local user is the game master; false until their own cursor exists. */
  static get isMyselfGameMaster(): boolean {
    return PeerCursor.myCursor?.isGameMaster ?? false;
  }
  /** Whether the local user is a guest; false until their own cursor exists. */
  static get isMyselfGuest(): boolean {
    return PeerCursor.myCursor?.isGuest ?? false;
  }
  /**
   * Whether the local user is a guest on a room server, which takes back whatever a guest writes to
   * the table; among peers a guest's writes go through.
   */
  static get isMyselfKeptOffTable(): boolean {
    return getAuthorityPeerId() !== null && PeerCursor.myRole === PeerRole.Guest;
  }
  /** The peer's own avatar image, or null when none is set or it has not arrived. */
  get image(): ImageFile | null {
    return ImageStorage.instance.get(this.imageIdentifier);
  }
  /** The image of the character this peer last acted as, or null when none is known. */
  get lastControlImage(): ImageFile | null {
    return ImageStorage.instance.get(this.lastControlImageIdentifier);
  }

  // GameObject Lifecycle
  /**
   * For another peer's cursor, starts watching for that peer to drop out.
   *
   * When they disconnect and have not come back within 30 seconds, the cursor is removed from this peer's
   * object store. When they came back with a new cursor under the same peer id, as a seat loading the
   * page again does, the old one is deleted here for good, so that a peer offering it again is told
   * to delete it too. A cursor under this seat's own peer id that is not its own is one it left behind
   * before loading the page again, which it deletes for every peer as it arrives. One under this
   * seat's own cursor's identifier is its own, put back as a replay hands the table back, and one
   * shown while a replay keeps the seat off the network is left alone.
   */
  override onStoreAdded() {
    super.onStoreAdded();
    if (this.isMine || this.identifier === PeerCursor.myCursor?.identifier) return;
    if (this.peerId.length > 0 && this.peerId === getMyPeerId() && !isNetworkIsolated()) {
      queueMicrotask(() => {
        if (ObjectStore.instance.get(this.identifier) === this) ObjectStore.instance.delete(this);
      });
      return;
    }
    this.cleanups.push(
      domainPeerDisconnect$.subscribe((data) => {
        if (data.peerId !== this.peerId) return;
        setTimeout(() => {
          if (!getPeerIds().includes(this.peerId)) ObjectStore.instance.remove(this);
          else if (PeerCursor.findByPeerId(this.peerId) !== this) ObjectStore.instance.delete(this, false);
        }, PEER_DISCONNECT_TIMEOUT_MS);
      })
    );
  }

  // GameObject Lifecycle
  /**
   * Stops watching for disconnects and forgets this cursor in the user and peer id lookups, unless a
   * newer cursor has taken its ids there.
   */
  override onStoreRemoved() {
    super.onStoreRemoved();
    this.cleanups.forEach((c) => c());
    this.cleanups = [];
    if (PeerCursor.userIdMap.get(this.userId) === this.identifier) PeerCursor.userIdMap.delete(this.userId);
    if (PeerCursor.peerIdMap.get(this.peerId) === this.identifier) PeerCursor.peerIdMap.delete(this.peerId);
    if (this.userId.length < 1) return;
    PeerCursor.goneUserIds.delete(this.identifier);
    PeerCursor.goneUserIds.set(this.identifier, this.userId);
    if (PeerCursor.goneUserIds.size > GONE_CURSORS_KEPT) {
      PeerCursor.goneUserIds.delete(PeerCursor.goneUserIds.keys().next().value as ObjectIdentifier);
    }
  }

  /**
   * The user a cursor stands for, by its identifier: while it is here, or after it went, as when
   * its seat opened the page again and came back on a cursor of another name. Empty for one never
   * seen here.
   */
  static userIdOf(identifier: ObjectIdentifier): UserId {
    const cursor = ObjectStore.instance.get(identifier);
    if (cursor instanceof PeerCursor) return cursor.userId;
    return PeerCursor.goneUserIds.get(identifier) ?? '';
  }

  /**
   * The cursor that stands now for the user a cursor stood for: the cursor itself while it is here,
   * or the one its user came back on. Null when the user is not here.
   */
  static standingFor(identifier: ObjectIdentifier): PeerCursor | null {
    const cursor = ObjectStore.instance.get(identifier);
    if (cursor instanceof PeerCursor) return cursor;
    return PeerCursor.findByUserId(PeerCursor.userIdOf(identifier));
  }

  /**
   * The cursors of the seats linked now, this one's included, one for each: a seat that loads the page
   * again comes back under the same peer id with a new cursor, and the one it left behind is not
   * counted while it waits to be cleared away.
   */
  static linkedCursors(): PeerCursor[] {
    const linked = new Set(getPeerIds());
    return ObjectStore.instance
      .getObjects<PeerCursor>(PeerCursor)
      .filter(
        (cursor) =>
          cursor === PeerCursor.myCursor ||
          (linked.has(cursor.peerId) && PeerCursor.findByPeerId(cursor.peerId) === cursor)
      );
  }

  /**
   * The cursor of the user with this user id, which stays the same across reconnects.
   *
   * Null for an empty id or a user not in the room.
   */
  static findByUserId(userId: UserId): PeerCursor | null {
    return this.find(PeerCursor.userIdMap, userId, true);
  }

  /** Who holds a peer that is a phone beside a screen of theirs (`handheld`); null for one that is no phone. */
  static holderOf(peerId: PeerId): PeerCursor | null {
    if (peerId.length < 1) return null;
    const cursors = ObjectStore.instance.getObjects<PeerCursor>(PeerCursor);
    return cursors.find(({ handheld }) => `${handheld}`.split(',').includes(peerId)) ?? null;
  }

  /** The cursor for a connection's peer id, which changes when a user reconnects; null for an empty or unknown id. */
  static findByPeerId(peerId: PeerId): PeerCursor | null {
    return this.find(PeerCursor.peerIdMap, peerId, false);
  }

  private static find(map: Map<string, string>, key: string, isUserId: boolean): PeerCursor | null {
    if (key.length < 1) return null;

    // The id on a cursor can be written straight over, as it is when the seat's own user id
    // changes, leaving the lookup pointing at it under the old id; it holds only while it matches.
    const identifier = map.get(key);
    const known = identifier != null ? ObjectStore.instance.get<PeerCursor>(identifier) : null;
    if (known && (isUserId ? known.userId : known.peerId) === key) return known;
    if (identifier != null) map.delete(key);
    const cursors = ObjectStore.instance.getObjects<PeerCursor>(PeerCursor);
    for (const cursor of cursors) {
      const id = isUserId ? cursor.userId : cursor.peerId;
      if (id === key) {
        map.set(id, cursor.identifier);
        return cursor;
      }
    }
    return null;
  }

  /**
   * The cursor that stands for whoever is reading, built afresh.
   *
   * One already in place is thrown away rather than handed back. It carries a name, a role
   * and a picture that were settled by whatever put it there, and a caller asking for its
   * own cursor is asking for one whose state it can count on.
   *
   * One not shared stands for the reader on this screen alone, as on a phone held beside another screen of the same
   * person, whose cursor there is the one everybody else sees.
   */
  static createMyCursor(isShared = true): PeerCursor {
    const previous = PeerCursor.myCursor;
    if (previous) ObjectStore.instance.remove(previous);
    PeerCursor.myCursor = new PeerCursor();
    PeerCursor.myCursor.peerId = getMyPeerId();
    PeerCursor.myCursor.isDisConnect = false;
    if (isShared) PeerCursor.myCursor.initialize();
    return PeerCursor.myCursor;
  }

  /**
   * Takes in synced state, keeping the user and peer id lookups in step with it.
   *
   * When the peer has answered a different vote, the room's vote is checked to see whether it has
   * finished, where the room holds one.
   */
  override apply(context: ObjectContext) {
    const syncData = context.syncData as Record<string, unknown>;
    const userId = syncData['userId'] as string;
    const peerId = syncData['peerId'] as string;
    if (userId !== this.userId) {
      PeerCursor.userIdMap.set(userId, this.identifier);
      PeerCursor.userIdMap.delete(this.userId);
    }
    if (peerId !== this.peerId) {
      PeerCursor.peerIdMap.set(peerId, this.identifier);
      PeerCursor.peerIdMap.delete(this.peerId);
    }

    const voteId = this.voteId;
    super.apply(context);

    if (voteId !== this.voteId) {
      this.vote?.chkFinishVote();
    }
  }
}
