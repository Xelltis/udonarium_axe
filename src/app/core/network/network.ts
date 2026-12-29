import { Logger } from '@axe/core/logging/logger';
import {
  AssetAccess,
  Connection,
  ConnectionCallback,
  ServerCredentialSource,
  SpeechAnswer,
} from '@axe/core/network/connection';
import { IPeerContext, PeerContext } from '@axe/core/network/peer-context';
import { PeerLink } from '@axe/core/network/peer-link';
import { IRoomInfo } from '@axe/core/network/room-info';
import {
  CreateRoomResponse,
  HandheldPass,
  HandheldWay,
  InviteMessage,
  PushRequest,
  ServerRole,
  TranscriptionState,
} from '@axe/core/network/server/server-protocol';
import { Transport, transportOf } from '@axe/core/network/transport';
import { clearZeroTimeout, setZeroTimeout } from '@axe/core/util/zero-timeout';
import type { VoiceTransport } from '@axe/core/voice/voice-transport';

type QueueItem = { data: unknown; sendTo: string | undefined; turn: number };
type ConnectionClass = new (...args: never[]) => Connection;

const unknownPeer = PeerContext.parse('???');

export class Network {
  private static _instance: Network;
  /** The network shared by the whole app, created on first use. */
  static get instance(): Network {
    if (!Network._instance) Network._instance = new Network();
    return Network._instance;
  }

  /** Whether this device has an open SkyWay session. */
  static get isOpen(): boolean {
    return Network.instance.isOpen;
  }
  /** The room the network was last asked to open, at once as it is asked; empty once asked to wait outside any. */
  static get requestedRoomId(): string {
    return Network.instance.requestedRoomId;
  }
  /** How many times the network has been asked to open a room or to wait outside any. */
  static get openRequests(): number {
    return Network.instance.openRequests;
  }
  /** This device's peer id, or the placeholder '???' before a session exists. */
  static get peerId(): string {
    return Network.instance.peerId;
  }
  /** Ids of the peers with an open connection, as a new array; empty without a connection. */
  static get peerIds(): string[] {
    return Network.instance.peerIds;
  }
  /** This device's peer context, or a placeholder before a session exists. */
  static get peer(): IPeerContext {
    return Network.instance.peer;
  }
  /** Contexts of every peer connected or still connecting, as a new array. */
  static get peers(): IPeerContext[] {
    return Network.instance.peers;
  }
  /**
   * Ids of the peers the room lists that this device has no open connection to, so that nothing
   * sent to one peer alone reaches them; empty on a room server or without a connection.
   */
  static get unreachablePeerIds(): string[] {
    return Network.instance.unreachablePeerIds;
  }
  /**
   * How this device reaches each of the others in a room where the seats link to each other, those
   * the room only lists among them, as a new array; empty on a room server or without a connection.
   */
  static get peerLinks(): PeerLink[] {
    return Network.instance.peerLinks;
  }
  /** This device's peer context; the same value as peer. */
  static get peerContext(): IPeerContext {
    return Network.instance.peerContext;
  }
  /** Contexts of every peer connected or still connecting; the same value as peers. */
  static get peerContexts(): IPeerContext[] {
    return Network.instance.peerContexts;
  }
  /** Bytes in transit: sent but not yet on the channel, or received but not yet handed on. */
  static get bandwidthUsage(): number {
    return Network.instance.bandwidthUsage;
  }
  /** The room server's peer id when connected through one; null with SkyWay or without a connection. */
  static get authorityPeerId(): string | null {
    return Network.instance.authorityPeerId;
  }
  /** Whether the link to the room server is up just now; false with SkyWay, or while it is down. */
  static get isAuthorityOpen(): boolean {
    return Network.instance.isAuthorityOpen;
  }
  /** Whether the connection is holding sends back for seconds, as a room server's does for a big load. */
  static get hasSendsPending(): boolean {
    return Network.instance.hasSendsPending;
  }
  /** How far the room server's clock runs ahead of this one; null with SkyWay or before it let the seat in. */
  static get serverClockOffset(): number | null {
    return Network.instance.serverClockOffset;
  }
  /** How this deployment connects players, as config.json names it. */
  static get transport(): Transport {
    return Network.instance.transport;
  }
  /** The key of the open room on a room server; null with SkyWay or outside a room. */
  static get roomKey(): string | null {
    return Network.instance.roomKey;
  }
  /** The role a room server gave this seat; null with SkyWay or outside a room. */
  static get serverRole(): ServerRole | null {
    return Network.instance.serverRole;
  }
  /**
   * The role a room server keeps for this seat logged in, which differs from serverRole while it
   * watches as a guest; null with SkyWay or without a login.
   */
  static get keptRole(): ServerRole | null {
    return Network.instance.keptRole;
  }
  /**
   * The protocol version the room server let this seat in at, which may be older than the newest
   * this client speaks; null with SkyWay, outside a room, or before the server has let it in.
   */
  static get serverProtocolVersion(): number | null {
    return Network.instance.serverProtocolVersion;
  }
  /**
   * Lets the page be left without the browser asking whether to, for a reload or a leave the reader
   * has already chosen and been told of.
   */
  static letPageGo(): void {
    Network.instance.letPageGo();
  }
  /** Keeps the app config, such as the backend URL, for the connection made on the next open. */
  static configure(config: Record<string, unknown>) {
    Network.instance.configure(config);
  }
  /** Keeps the login a room server connection says hello with, for this connection and every later one. */
  static setServerCredentials(source: ServerCredentialSource | null) {
    Network.instance.setServerCredentials(source);
  }
  /**
   * Keeps an invitation from a link for the room it invites to, carried by every hello to that room
   * until a logged-in seat gets in with it; a guest's seat leaves it for after a login.
   */
  static setServerInvite(invite: string, roomKey: string) {
    Network.instance.setServerInvite(invite, roomKey);
  }
  /** The invitation kept for the room it was given for, until a logged-in seat is let in with it. */
  static get pendingServerInvite(): { invite: string; roomKey: string } | null {
    return Network.instance.pendingServerInvite;
  }
  /** How many days the room stays for after the last one leaves, on a room server that keeps it so; null elsewhere. */
  static get keptDays(): number | null {
    return Network.instance.keptDays;
  }
  /** The key a browser is subscribed with to be told of the room while its page is closed; null where nobody is told. */
  static get pushKey(): string | null {
    return Network.instance.pushKey;
  }
  /** Has this browser told of the room while its page is closed, or no more; nothing with SkyWay. */
  static askPush(request: Omit<PushRequest, 'type'>): void {
    Network.instance.askPush(request);
  }
  /** Has the room server let one phone in by a code, or let go of whoever came by it; nothing with SkyWay. */
  static askHandheld(code: string, way: HandheldWay, on: boolean): void {
    Network.instance.askHandheld(code, way, on);
  }
  /** Keeps the code a phone comes in by for every room server it says hello to, and as whose second screen it is. */
  static setHandheld(handheld: HandheldPass, actsFor: string): void {
    Network.instance.setHandheld(handheld, actsFor);
  }
  /** Asks the room server for an invitation in a role; rejects with SkyWay or outside a room. */
  static requestInvite(role: ServerRole): Promise<InviteMessage> {
    return Network.instance.requestInvite(role);
  }
  /** Takes a seat let out of its room for the page left alone back in; nothing with SkyWay. */
  static comeBackFromIdle(): void {
    Network.instance.comeBackFromIdle();
  }
  /** How long the room server took to answer the last ping, in milliseconds; 0 with SkyWay or before any answer. */
  static get roundTripMs(): number {
    return Network.instance.roundTripMs;
  }
  /** Pings the room server more often while somebody looks at how the link is doing, or as before; nothing with SkyWay. */
  static watchLink(closely: boolean): void {
    Network.instance.watchLink(closely);
  }
  /** Asks the room server when it last heard from each of the others; nothing with SkyWay. */
  static askSeen(): void {
    Network.instance.askSeen();
  }
  /**
   * Opens the way the voice call's voices travel in the room this seat is in, or null where the
   * connection has none: without a connection, or in builds made without the voice call.
   */
  static openVoice(): Promise<VoiceTransport> | null {
    return Network.instance.openVoice();
  }
  /**
   * Whether the room this seat is in carries the voice call: always among peers, on a room server as
   * it last said, and never without a connection.
   */
  static get carriesVoice(): boolean {
    return Network.instance.carriesVoice;
  }
  /** The room's transcription as the room server last told of it; null with SkyWay, outside a room, or where it transcribes none. */
  static get transcription(): TranscriptionState | null {
    return Network.instance.transcription;
  }
  /** Asks the room server to turn the room's transcription on or off; nothing with SkyWay. */
  static requestTranscription(on: boolean, tab?: string, language?: string): void {
    Network.instance.requestTranscription(on, tab, language);
  }
  /**
   * Sends a clip of this seat's speech, a WAV file, for the room's transcription, the speech having
   * ended at `endedAt` by this clock; refused with SkyWay and in builds made without the voice call.
   */
  static speak(clip: Blob, endedAt: number): Promise<SpeechAnswer> {
    return Network.instance.speak(clip, endedAt);
  }
  /** When the room server last heard from that member, by this clock; null with SkyWay or before it has said. */
  static heardAt(peerId: string): number | null {
    return Network.instance.heardAt(peerId);
  }
  /** When the room server last said when it heard from the others, by this clock; null with SkyWay or before it has. */
  static get seenAnsweredAt(): number | null {
    return Network.instance.seenAnsweredAt;
  }
  /**
   * Opens a network session in no room, closing any session first.
   *
   * The connection code loads on first use, so this returns before the session is open; the
   * OPEN_NETWORK event follows once it is.
   */
  static openStandby(userId?: string): void {
    Network.instance.openStandby(userId);
  }
  /**
   * Opens a network session in a room, closing any session first.
   *
   * This returns before the session is open; the OPEN_NETWORK event follows once it is. From then
   * on, leaving the page asks for confirmation and hiding it leaves the room.
   */
  static open(userId: string, roomId: string, roomName: string, password: string, roomKey?: string): void {
    Network.instance.open(userId, roomId, roomName, password, roomKey);
  }
  /**
   * Has this device play as a user with no connection, as a browser set to play alone does: while
   * no session is open, its peer context is that user's, so what it says and rolls is its own. Given
   * none, it plays as nobody again.
   */
  static playAlone(userId: string | null): void {
    Network.instance.playAlone(userId);
  }
  /**
   * Lets go of what is queued to go out and has not gone yet, as a page just opened has nothing
   * queued: none of it is sent, and none of it comes back to this device.
   */
  static forgetPendingSends(): void {
    Network.instance.forgetPendingSends();
  }

  get isOpen(): boolean {
    return this.connection ? this.connection.peer.isOpen : false;
  }

  get peerId(): string {
    return this.connection ? this.connection.peerId : unknownPeer.peerId;
  }
  get peerIds(): string[] {
    return this.connection ? [...this.connection.peerIds] : [];
  }

  get peer(): IPeerContext {
    return this.connection ? this.connection.peer : (this.alone ?? unknownPeer);
  }
  get peers(): IPeerContext[] {
    return this.connection ? [...this.connection.peers] : [];
  }

  get unreachablePeerIds(): string[] {
    const listed = this.connection?.roomPeerIds ?? [];
    if (listed.length < 1) return [];
    const open = new Set(this.connection?.peerIds);
    return listed.filter((peerId) => !open.has(peerId));
  }

  get peerLinks(): PeerLink[] {
    return [...(this.connection?.peerLinks ?? [])];
  }

  get peerContext(): IPeerContext {
    return this.peer;
  }
  get peerContexts(): IPeerContext[] {
    return this.peers;
  }

  readonly callback: ConnectionCallback = new ConnectionCallback();
  get bandwidthUsage(): number {
    return this.connection ? this.connection.bandwidthUsage : 0;
  }
  get authorityPeerId(): string | null {
    return this.connection?.authorityPeerId ?? null;
  }
  get isAuthorityOpen(): boolean {
    return this.connection?.authorityOpen ?? false;
  }
  get hasSendsPending(): boolean {
    return this.connection?.sendsPending ?? false;
  }
  get serverClockOffset(): number | null {
    return this.connection?.serverClockOffset ?? null;
  }
  get transport(): Transport {
    return transportOf(this.config);
  }
  get roomKey(): string | null {
    return this.connection?.roomKey ?? null;
  }
  get serverRole(): ServerRole | null {
    return this.connection?.serverRole ?? null;
  }
  get keptRole(): ServerRole | null {
    return this.connection?.keptRole ?? null;
  }
  get serverProtocolVersion(): number | null {
    return this.connection?.protocolVersion ?? null;
  }

  private config: Record<string, unknown> = {};
  private credentialSource: ServerCredentialSource | null = null;
  private handheld: { handheld: HandheldPass; actsFor: string } | null = null;
  private pendingInvite: { invite: string; roomKey: string } | null = null;
  private _requestedRoomId = '';

  /**
   * The room the network was last asked to open, set as it is asked, before the session going is
   * closed or the new one has a peer id; empty once asked to wait outside any. A join still waiting
   * on another room tells by it that the seat has moved on, which the peer id says only later.
   */
  get requestedRoomId(): string {
    return this._requestedRoomId;
  }
  private _openRequests = 0;

  /**
   * How many times the network has been asked to open a room or to wait outside any, counted as it
   * is asked. A step put off for later tells by it whether the seat was sent somewhere meanwhile.
   */
  get openRequests(): number {
    return this._openRequests;
  }
  private connectionClassPromise: Promise<ConnectionClass> | null = null;
  private connectionClass!: ConnectionClass;
  private connection: Connection | null = null;
  /** The user this device plays as with no connection, where it plays alone. */
  private alone: IPeerContext | null = null;

  private queue: Map<string | symbol, QueueItem> = new Map();
  private lastTurn = 0;
  private lastBroadcastTurn = 0;
  private readonly lastTurnByPeer: Map<string, number> = new Map();
  private sendInterval: number | null = null;
  private sendCallback = () => {
    this.sendQueue();
  };

  private callbackPageHide: (e: PageTransitionEvent) => void = (e: PageTransitionEvent) => {
    if (this.connection?.leaveImmediately) {
      this.connection.leaveImmediately();
    }
    if (!e.persisted) this.close();
  };

  /**
   * Comes back into a room server's room when a page left for the back-forward cache is shown
   * again; without this, the restored page looked open while it sent and heard nothing. SkyWay is
   * left as it was.
   */
  private callbackPageShow: (e: PageTransitionEvent) => void = (e: PageTransitionEvent) => {
    if (e.persisted && this.transport === 'server') void this.connection?.rejoinAfterLeave?.();
  };

  private callbackBeforeUnload: (e: BeforeUnloadEvent) => void = (e: BeforeUnloadEvent) => {
    e.preventDefault();
  };

  private constructor() {}

  configure(config: Record<string, unknown>) {
    this.config = config;
  }

  playAlone(userId: string | null): void {
    if (userId === null) {
      this.alone = null;
      return;
    }
    const peer = PeerContext.parse(unknownPeer.peerId);
    peer.userId = userId;
    this.alone = peer;
  }

  forgetPendingSends(): void {
    if (this.sendInterval !== null) clearZeroTimeout(this.sendInterval);
    this.sendInterval = null;
    this.queue.clear();
    this.lastTurnByPeer.clear();
  }

  letPageGo(): void {
    window.removeEventListener('beforeunload', this.callbackBeforeUnload);
  }

  setServerCredentials(source: ServerCredentialSource | null) {
    this.credentialSource = source;
    this.connection?.useCredentials?.(source);
  }

  setHandheld(handheld: HandheldPass, actsFor: string): void {
    this.handheld = { handheld, actsFor };
    this.connection?.useHandheld?.(handheld, actsFor);
  }

  askHandheld(code: string, way: HandheldWay, on: boolean): void {
    this.connection?.askHandheld?.(code, way, on);
  }

  get keptDays(): number | null {
    return this.connection?.keptDays ?? null;
  }

  get pushKey(): string | null {
    return this.connection?.pushKey ?? null;
  }

  askPush(request: Omit<PushRequest, 'type'>): void {
    this.connection?.askPush?.(request);
  }

  setServerInvite(invite: string, roomKey: string) {
    this.pendingInvite = invite && roomKey ? { invite, roomKey } : null;
  }

  /** The invitation kept for the room it was given for, until a logged-in seat is let in with it. */
  get pendingServerInvite(): { invite: string; roomKey: string } | null {
    return this.pendingInvite;
  }

  comeBackFromIdle(): void {
    this.connection?.comeBackFromIdle?.();
  }

  get roundTripMs(): number {
    return this.connection?.roundTripMs ?? 0;
  }

  watchLink(closely: boolean): void {
    this.connection?.watchLink?.(closely);
  }

  openVoice(): Promise<VoiceTransport> | null {
    return this.connection?.openVoice?.() ?? null;
  }

  get carriesVoice(): boolean {
    return this.connection ? (this.connection.carriesVoice ?? true) : false;
  }

  get transcription(): TranscriptionState | null {
    return this.connection?.transcription ?? null;
  }

  requestTranscription(on: boolean, tab?: string, language?: string): void {
    this.connection?.requestTranscription?.(on, tab, language);
  }

  speak(clip: Blob, endedAt: number): Promise<SpeechAnswer> {
    return this.connection?.speak?.(clip, endedAt) ?? Promise.resolve('refused');
  }

  askSeen(): void {
    this.connection?.askSeen?.();
  }

  heardAt(peerId: string): number | null {
    return this.connection?.heardAt?.(peerId) ?? null;
  }

  get seenAnsweredAt(): number | null {
    return this.connection?.seenAnsweredAt ?? null;
  }

  requestInvite(role: ServerRole): Promise<InviteMessage> {
    if (!this.connection?.requestInvite) return Promise.reject(new Error('invitations come from a room server'));
    return this.connection.requestInvite(role);
  }

  open(userId: string, roomId: string, roomName: string, password: string, roomKey?: string): void {
    this._requestedRoomId = roomId;
    this._openRequests++;
    if (this.connectionClassPromise != null) {
      Logger.warn('[Network] 既に接続済みです');
      this.close();
    }
    const pending = this.pendingInvite;
    const invite = pending && pending.roomKey === roomKey ? pending.invite : '';
    this.openAsync((connection) => {
      if (invite) connection.useInvite?.(invite);
      connection.open(userId, roomId, roomName, password, roomKey);
    });
  }

  openStandby(userId?: string): void {
    this._requestedRoomId = '';
    this._openRequests++;
    if (this.connectionClassPromise != null) {
      Logger.warn('[Network] 既に接続済みです');
      this.close();
    }
    this.openAsync((connection) => connection.openStandby(userId));
  }

  private async openAsync(connectFn: (connection: Connection) => void) {
    const promise = this.dynamicImport();
    this.connectionClassPromise = promise;
    this.connectionClass = await promise;
    if (this.connectionClassPromise !== promise) return;

    Logger.debug('[Network] open');
    const connection = this.initializeConnection();
    this.connection = connection;
    connectFn(connection);

    window.addEventListener('pagehide', this.callbackPageHide);
    window.addEventListener('pageshow', this.callbackPageShow);
    window.addEventListener('beforeunload', this.callbackBeforeUnload);
  }

  private close() {
    if (this.connection) this.connection.close();
    this.connection = null;
    this.connectionClassPromise = null;
    window.removeEventListener('pagehide', this.callbackPageHide);
    window.removeEventListener('pageshow', this.callbackPageShow);
    window.removeEventListener('beforeunload', this.callbackBeforeUnload);
    Logger.debug('[Network] close');
  }

  /**
   * Whether this seat keeps no link with a peer, whichever of the two asks for one, and takes nothing it
   * sends, handed on by another or not. What decides it lives above core; until it is given, nobody is refused.
   */
  refusesPeer: (peerId: string) => boolean = () => false;

  /** Starts connecting to a peer; false when there is no connection or the peer is refused. */
  async connect(peer: IPeerContext): Promise<boolean> {
    if (this.connection) return this.connection.connect(peer);
    return false;
  }

  /** Closes the connection to a peer without reconnecting; does nothing without a connection. */
  disconnect(peer: IPeerContext) {
    if (!this.connection) return;
    if (this.connection.disconnect(peer)) {
      Logger.debug('[Network] disconnect', peer.peerId);
    }
  }

  /**
   * Queues a message for the next send.
   *
   * A message given a replaceKey takes the place of one queued under the same key and
   * destination that has not gone out yet. It keeps that one's turn while nothing that reaches
   * any of the same peers has been queued behind it, and otherwise goes to the back, so it never
   * overtakes a message queued after the one it replaces.
   */
  send(data: unknown, sendTo?: string, replaceKey?: string) {
    const queueKey = replaceKey == null ? Symbol() : `${sendTo ?? ''}\n${replaceKey}`;
    const waiting = this.queue.get(queueKey);
    if (waiting && !this.hasQueuedBehind(waiting)) {
      waiting.data = data;
    } else {
      this.queue.delete(queueKey);
      this.queue.set(queueKey, { data, sendTo, turn: this.takeTurn(sendTo) });
    }
    if (this.sendInterval === null) {
      this.sendInterval = setZeroTimeout(this.sendCallback);
    }
  }

  private takeTurn(sendTo: string | undefined): number {
    const turn = ++this.lastTurn;
    if (sendTo == null) {
      this.lastBroadcastTurn = turn;
    } else {
      this.lastTurnByPeer.set(sendTo, turn);
    }
    return turn;
  }

  /** Whether a message reaching any of the peers this one reaches was queued after it. */
  private hasQueuedBehind(item: QueueItem): boolean {
    if (item.sendTo == null) return item.turn < this.lastTurn;
    return item.turn < this.lastBroadcastTurn || item.turn < (this.lastTurnByPeer.get(item.sendTo) ?? 0);
  }

  private sendQueue() {
    const broadcast: unknown[] = [];
    const unicast: { [sendTo: string]: unknown[] } = {};
    const echocast: unknown[] = [];

    let loopCount = this.queue.size < 128 ? this.queue.size : 128;
    for (const [queueKey, item] of this.queue) {
      if (loopCount <= 0) break;
      loopCount--;
      this.queue.delete(queueKey);
      if (item.sendTo == null) {
        broadcast.push(item.data);
      } else if (item.sendTo === this.peerId) {
        echocast.push(item.data);
      } else {
        if (!(item.sendTo in unicast)) unicast[item.sendTo] = [];
        unicast[item.sendTo].push(item.data);
      }
    }

    if (this.connection) {
      if (broadcast.length) this.connection.send(broadcast);
      for (const [sendTo, data] of Object.entries(unicast)) this.connection.send(data, sendTo);
    }

    if (this.callback.onData) {
      this.callback.onData(null, broadcast, true);
      this.callback.onData(this.peer, echocast, true);
    }

    if (this.queue.size > 0) {
      this.sendInterval = setZeroTimeout(this.sendCallback);
    } else {
      this.sendInterval = null;
      this.lastTurnByPeer.clear();
    }
  }

  /** Peer ids of every lobby member, refreshed at most every 10 s; empty without a connection. */
  listAllPeers(): Promise<string[]> {
    return this.connection ? this.connection.listAllPeers() : Promise.resolve([]);
  }

  /** The rooms listed in the lobby; empty without a connection. */
  listAllRooms(): Promise<IRoomInfo[]> {
    return this.connection ? this.connection.listAllRooms() : Promise.resolve([]);
  }

  /**
   * One room found by its key, null when the room server has none. It rejects where rooms are not
   * found by key, as on SkyWay, and when the server cannot say.
   */
  findRoom(roomKey: string): Promise<IRoomInfo | null> {
    if (!this.connection?.findRoom) return Promise.reject(new Error('rooms are not found by key here'));
    return this.connection.findRoom(roomKey);
  }

  /** The room's pictures and sounds as this seat may reach them, while in a room server's room. */
  get assetAccess(): AssetAccess | null {
    return this.connection?.assetAccess ?? null;
  }

  /** Asks the room server for a fresh asset token, once the store has been turned down with the one held. */
  refreshAssetAccess(): Promise<AssetAccess | null> {
    return this.connection?.refreshAssetAccess?.() ?? Promise.resolve(null);
  }

  /**
   * Creates a room on the room server, which answers with the key to open it by. It rejects
   * without a connection, and with SkyWay, where a room needs no creating.
   */
  createRoom(name: string, password: string, isKept = false): Promise<CreateRoomResponse> {
    if (!this.connection?.createRoom) return Promise.reject(new Error('rooms are not created on this transport'));
    return this.connection.createRoom(name, password, isKept);
  }

  /**
   * Deletes a room on the room server, closing it for everybody in it. It rejects without a
   * connection, and with SkyWay, where a room is gone once everybody has left.
   */
  deleteRoom(roomKey: string): Promise<void> {
    if (!this.connection?.deleteRoom) return Promise.reject(new Error('rooms are not deleted on this transport'));
    return this.connection.deleteRoom(roomKey);
  }

  /**
   * The contact a room server's operator gives those it turned away, for a seat told of a ban or a
   * stop with no contact of its own. Null where none is given, and on SkyWay.
   */
  operatorContact(): Promise<string | null> {
    return this.connection?.operatorContact?.() ?? Promise.resolve(null);
  }

  private initializeConnection(): Connection {
    const connection = new this.connectionClass();
    connection.configure(this.config);
    connection.useCredentials?.(this.credentialSource);
    if (this.handheld) connection.useHandheld?.(this.handheld.handheld, this.handheld.actsFor);

    connection.callback.onOpen = (peer) => {
      // A logged-in seat got into the invited room, and the invitation has done its work. A seat
      // watching comes in as a guest, but the role the room keeps for it tells it is logged in.
      const loggedIn = (connection.serverRole && connection.serverRole !== 'guest') || connection.keptRole;
      if (loggedIn && connection.roomKey === this.pendingInvite?.roomKey) {
        this.pendingInvite = null;
      }
      if (this.callback.onOpen) this.callback.onOpen(peer);
    };
    connection.callback.onClose = (peer) => {
      if (this.callback.onClose) this.callback.onClose(peer);
    };
    connection.callback.onConnect = (peer) => {
      if (this.callback.onConnect) this.callback.onConnect(peer);
    };
    connection.callback.onDisconnect = (peer) => {
      if (this.callback.onDisconnect) this.callback.onDisconnect(peer);
    };
    connection.callback.onReconnect = (peer, state) => {
      if (this.callback.onReconnect) this.callback.onReconnect(peer, state);
    };
    connection.callback.refuses = (peerId) => this.refusesPeer(peerId);
    connection.callback.onRefused = (peer) => this.callback.onRefused?.(peer);
    connection.callback.onData = (peer, data) => {
      if (this.callback.onData) this.callback.onData(peer, data);
    };
    connection.callback.onError = (peer, errorType, errorMessage, errorObject) => {
      if (this.callback.onError) this.callback.onError(peer, errorType, errorMessage, errorObject);
    };
    connection.callback.onRoleChange = (role) => this.callback.onRoleChange?.(role);
    connection.callback.onIdle = (state) => this.callback.onIdle?.(state);
    connection.callback.onLobbyAdrift = () => this.callback.onLobbyAdrift?.();
    connection.callback.onTranscription = (news) => this.callback.onTranscription?.(news);
    connection.callback.onVoiceChange = (withdrawn) => this.callback.onVoiceChange?.(withdrawn);

    if (this.queue.size > 0 && this.sendInterval === null) this.sendInterval = setZeroTimeout(this.sendCallback);

    return connection;
  }

  /** The connection code for the transport the config names, loaded on first use: SkyWay unless it says server. */
  private async dynamicImport(): Promise<ConnectionClass> {
    if (transportOf(this.config) === 'server') {
      return (await import('@axe/core/network/server/server-connection')).ServerConnection;
    }
    return (await import('@axe/core/network/skyway/skyway-connection')).SkyWayConnection;
  }
}
