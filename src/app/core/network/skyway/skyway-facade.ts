import { EventChannel } from '@axe/core/event/event-channel';
import { Logger as AppLogger } from '@axe/core/logging/logger';
import { IPeerContext, PeerContext } from '@axe/core/network/peer-context';
import {
  PEER_RECONNECT_BACKOFF_MS,
  PEER_RECONNECT_STEADY_MS,
  PeerReconnectScheduler,
} from '@axe/core/network/peer-reconnect-scheduler';
import { RoomRejoinGaveUpError } from '@axe/core/network/skyway/room-rejoin';
import {
  joinUnderOwnName,
  MEMBER_KEEPALIVE,
  SAME_NAME_MEMBER_WAIT_MS,
  SameNameWaitCancelledError,
} from '@axe/core/network/skyway/same-name-member';
import { SkyWayBackend } from '@axe/core/network/skyway/skyway-backend';
import { sha256Base64Url } from '@axe/core/util/crypto-util';
import {
  Channel,
  LocalDataStream,
  LocalPerson,
  Logger,
  Publication,
  SkyWayChannel,
  SkyWayContext,
  SkyWayError,
  SkyWayStreamFactory,
  Subscription,
} from '@skyway-sdk/core';

/** The two channels a seat in a room is a member of: its room, and the lobby that lists the room. */
type Membership = 'room' | 'lobby';

/** What a log line calls each membership. */
const MEMBERSHIP_LABELS: Readonly<Record<Membership, string>> = { room: '部屋', lobby: 'ロビー' };

export class SkyWayFacade {
  url = '';
  context: SkyWayContext | null = null;
  private lobby: Channel | null = null;
  private lobbyPerson: LocalPerson | null = null;
  room: Channel | null = null;
  roomPerson: LocalPerson | null = null;

  publication: Publication<LocalDataStream> | null = null;

  peer: PeerContext = PeerContext.parse('???');
  /** Whether open has finished and the session has not been closed since. */
  get isOpen(): boolean {
    return this.peer.isOpen;
  }
  private isDestroyed = false;
  /** Calls off the waits of the open under way, when it is closed or another open begins. */
  private openAbort: AbortController | null = null;
  /** When joining stops waiting for a member left under this peer's name, for the room and lobby alike. */
  private joinDeadline = 0;
  /** The unsubscribes under way, by subscription, so each is asked of SkyWay once and can be waited on. */
  private readonly releasing = new Map<string, Promise<void>>();
  /**
   * The waits between tries at joining again a membership lost without this seat leaving it: the
   * backoff of a dropped link to a peer, then its steady delay, which only the lobby goes on to.
   */
  private readonly rejoins = new PeerReconnectScheduler(PEER_RECONNECT_BACKOFF_MS, PEER_RECONNECT_STEADY_MS);
  /** The memberships lost without this seat leaving them that are being joined again. */
  private readonly rejoining = new Set<Membership>();

  /**
   * Whether this seat's membership of the room was lost without its leaving it and is being joined
   * again. Nobody can be dialled meanwhile; onRoomRestore says when they can be again.
   */
  get isRejoiningRoom(): boolean {
    return this.rejoining.has('room');
  }

  onOpen: ((peer: IPeerContext) => void) | null = null;
  onClose: ((peer: IPeerContext) => void) | null = null;
  onFatalError: ((peer: IPeerContext, errorType: string, errorMessage: string, errorObject: unknown) => void) | null =
    null;
  onSubscribed: ((peer: IPeerContext, subscription: Subscription) => void) | null = null;
  onRoomRestore: ((peer: IPeerContext) => void) | null = null;
  /**
   * Said each time this seat is in its room under a new membership with its data stream published:
   * on opening, and again after the membership was lost and joined again. What the seat published
   * or subscribed to under the old membership went with it.
   */
  readonly roomJoined = new EventChannel<void>();
  /**
   * The lobby, lost without this seat leaving it, could not be joined again through the backoff,
   * and goes on being tried at the steady delay: said once each time it is lost so, while the seat
   * still plays in its room but its room may be missing from the list others see.
   */
  onLobbyAdrift: ((peer: IPeerContext) => void) | null = null;

  /**
   * Creates a SkyWay context with a backend token, then joins the room and a lobby as the peer.
   *
   * An open session is closed first, and an open still under way is called off. Failures are
   * reported through onFatalError, not thrown, and onOpen fires at the end. An open that got no
   * token from the backend does not open, which leaves trying again to whoever hears the error. An
   * open called off, as closing calls it off, reports neither and lets go of a context it made
   * meanwhile, whose token running out later would otherwise be reported. A peer that is not in a
   * room gets a context but joins no channel.
   *
   * A member left in a channel under this peer's name, as a reload leaves one, is waited out
   * before joining, for as long as the SDK can take to drop it.
   */
  async open(peer: IPeerContext) {
    if (this.isOpen) await this.close();
    this.openAbort?.abort();
    this.callOffRejoins();
    const abort = new AbortController();
    this.openAbort = abort;
    this.joinDeadline = Date.now() + SAME_NAME_MEMBER_WAIT_MS;
    try {
      this.peer = PeerContext.parse(peer.peerId);
      this.peer.userId = peer.userId;
      this.peer.roomName = peer.roomName;
      this.peer.password = peer.password;
      this.isDestroyed = false;

      if (!(await this.createContext(abort.signal))) return;
      await this.joinRoom();
      await this.joinLobby();
      if (abort.signal.aborted) return;

      this.peer.isOpen = true;

      this.onOpen?.(this.peer);
    } catch (err) {
      if (abort.signal.aborted || err instanceof SameNameWaitCancelledError) return;
      AppLogger.error('[SkyWay] open失敗', err);
      this.onFatalError?.(this.peer, (err as Error).name, (err as Error).message, err as Error);
    }
  }

  /** Leaves the lobby and room and disposes the context; errors are logged, not thrown. */
  async close() {
    try {
      this.openAbort?.abort();
      this.openAbort = null;
      this.callOffRejoins();
      this.peer = PeerContext.parse('???');
      this.isDestroyed = true;

      await this.leaveLobby();
      await this.leaveRoom();
      await this.disposeContext();
    } catch (err) {
      AppLogger.error('[SkyWay] close失敗', err);
    }
  }

  /**
   * Starts leaving the room and lobby without waiting, for a page that is unloading; never throws.
   * The seat leaves of its own accord, so neither is joined again for having gone.
   */
  leaveImmediately() {
    try {
      this.callOffRejoins();
      if (this.roomPerson && this.roomPerson.state !== 'left') {
        this.letGoOf(this.roomPerson);
        this.roomPerson.leave().catch((reason) => AppLogger.debug('[SkyWay] 部屋を抜けられませんでした', reason));
      }
      if (this.lobbyPerson && this.lobbyPerson.state !== 'left') {
        this.letGoOf(this.lobbyPerson);
        this.lobbyPerson.leave().catch((reason) => AppLogger.debug('[SkyWay] ロビーを抜けられませんでした', reason));
      }
    } catch {
      /* unload-time errors swallowed */
    }
  }

  /**
   * Joins the room and lobby again as the same peer after leaveImmediately, with a new data stream.
   *
   * For when the page did not unload after all. Does nothing once closed or with the context disposed.
   */
  async rejoinAfterLeave() {
    if (this.isDestroyed || !this.context || this.context.disposed) return;
    try {
      if (this.roomPerson?.state === 'left') this.roomPerson = null;
      if (this.lobbyPerson?.state === 'left') this.lobbyPerson = null;
      this.joinDeadline = Date.now() + SAME_NAME_MEMBER_WAIT_MS;
      await this.joinRoomPerson();
      await this.createRoomDataStream();
      await this.joinLobbyPerson();
      AppLogger.info('[SkyWay] beforeunloadキャンセル後の再参加完了');
    } catch (err) {
      AppLogger.error('[SkyWay] 再参加失敗', err);
    }
  }

  /**
   * Lets go of a subscription this seat holds in the room, and resolves once SkyWay has dropped it,
   * or could not, which is logged. SkyWay keeps a subscription whose connection has died, so a
   * stream that is done with one says so here.
   */
  releaseSubscription(subscriptionId: string): Promise<void> {
    const pending = this.releasing.get(subscriptionId);
    if (pending) return pending;
    const person = this.roomPerson;
    if (!person || person.state !== 'joined') return Promise.resolve();
    if (!person.subscriptions.some((held) => held.id === subscriptionId)) return Promise.resolve();

    const release = person
      .unsubscribe(subscriptionId)
      .catch((error) => AppLogger.warn('[SkyWay] サブスクリプション解除失敗', error))
      .finally(() => this.releasing.delete(subscriptionId));
    this.releasing.set(subscriptionId, release);
    return release;
  }

  /**
   * Lets go of whatever subscription this seat still holds to a publication, and resolves once it
   * is gone. SkyWay refuses a second subscription to a publication, so one left over from a stream
   * that died has to go before the publication is subscribed to again.
   */
  async releaseSubscriptionsTo(publicationId: string): Promise<void> {
    const held = this.roomPerson?.subscriptions.filter((subscription) => subscription.publication.id === publicationId);
    await Promise.all((held ?? []).map((subscription) => this.releaseSubscription(subscription.id)));
  }

  /**
   * Makes the SkyWay context with a token from the backend, and says whether it did. The token is
   * renewed when the context asks, unless the connection has let go of the context meanwhile. Every
   * member joined through the context keeps itself alive as {@link MEMBER_KEEPALIVE} says.
   */
  private async createContext(signal: AbortSignal): Promise<boolean> {
    await this.disposeContext();
    if (this.isDestroyed) return false;

    const backend = new SkyWayBackend(this.url);
    const channelName = this.peer.isRoom
      ? await sha256Base64Url(`${this.peer.roomId}${this.peer.roomName}${this.peer.password}`)
      : this.peer.peerId;

    const authToken = await backend.createSkyWayAuthToken(channelName, this.peer.peerId);
    if (signal.aborted) return false;
    if (authToken.length < 1) {
      const message = `APIバックエンド< ${backend.url} >にアクセスできませんでした。SkyWayの認証トークンを発行するサーバが必要です。`;
      this.onFatalError?.(this.peer, 'server-error', message, new Error(message));
      return false;
    }

    const context = await SkyWayContext.Create(authToken, { member: { ...MEMBER_KEEPALIVE } });
    if (signal.aborted) {
      context.dispose();
      return false;
    }
    context.onTokenUpdateReminder.add(async () => {
      AppLogger.debug('[SkyWay] トークン更新リマインダー');
      const authToken = await backend.createSkyWayAuthToken(channelName, this.peer.peerId);
      if (context.disposed || this.context !== context) return;
      if (authToken.length < 1) {
        const message = `APIバックエンド< ${backend.url} >にアクセスできませんでした。`;
        this.onFatalError?.(this.peer, 'server-error', message, new Error(message));
        return;
      }
      context.updateAuthToken(authToken);
    });

    context.onTokenExpired.add(() => {
      AppLogger.error('[SkyWay] トークン有効期限切れ');
      if (this.isOpen) {
        this.close();
        this.onClose?.(this.peer);
      }
      const message = 'SkyWayの認証トークンの有効期限が切れました。';
      this.onFatalError?.(this.peer, 'token-expired', message, new Error(message));
    });

    context.onFatalError.add((err) => this.failSession('[SkyWay] 致命的エラー', err));

    this.context = context;
    return true;
  }

  /** Ends the session over an error it cannot go on after: closes it, then says it closed and why. */
  private failSession(label: string, err: Error) {
    AppLogger.error(label, err);
    if (this.isOpen) {
      this.close();
      this.onClose?.(this.peer);
    }
    this.onFatalError?.(this.peer, err.name, err.message, err);
  }

  /**
   * Joins again, under the same name, a membership this seat lost without leaving it: SkyWay dropped
   * the member, the SDK gave up keeping the lobby's alive, or the channel closed. What is left of the
   * old member is let go of first, and a member still under the name is waited out as on opening.
   * The room, joined again, publishes its data stream afresh, and onRoomRestore then redials the
   * peers. Asked again while it is under way, it does nothing more; closing calls it off, and so
   * does opening another session.
   *
   * A try that fails is made again after the backoff of a dropped link to a peer. Past it the lobby
   * goes on at the steady delay for as long as the session lasts, as the seat still plays in its room
   * meanwhile, and says so once through onLobbyAdrift; the room, without which the seat reaches
   * nobody, ends the session with a RoomRejoinGaveUpError, whose cause is the last error.
   */
  private rejoin(membership: Membership) {
    if (this.isDestroyed || this.rejoining.has(membership)) return;
    this.rejoining.add(membership);
    AppLogger.warn(`[SkyWay] ${MEMBERSHIP_LABELS[membership]}から外れたため入り直します`);
    void this.tryRejoining(membership, this.openAbort?.signal);
  }

  private async tryRejoining(membership: Membership, session: AbortSignal | undefined) {
    const calledOff = () => this.isDestroyed || !!session?.aborted;
    try {
      this.joinDeadline = Date.now() + SAME_NAME_MEMBER_WAIT_MS;
      if (membership === 'room') {
        await this.joinRoom();
      } else {
        await this.leaveLobbyPerson();
        await this.joinLobby();
      }
    } catch (err) {
      if (!calledOff()) this.rejoinLater(membership, session, err as Error);
      return;
    }
    if (calledOff()) return;
    this.rejoining.delete(membership);
    this.rejoins.reset(membership);
    AppLogger.info(`[SkyWay] ${MEMBERSHIP_LABELS[membership]}に入り直しました`);
    if (membership === 'room') this.onRoomRestore?.(this.peer);
  }

  private rejoinLater(membership: Membership, session: AbortSignal | undefined, err: Error) {
    if (membership === 'room' && this.rejoins.attemptOf(membership) >= this.rejoins.backoffSteps) {
      this.rejoining.delete(membership);
      this.rejoins.reset(membership);
      this.failSession('[SkyWay] 部屋に入り直せませんでした', new RoomRejoinGaveUpError(err));
      return;
    }
    if (membership === 'lobby' && this.rejoins.attemptOf(membership) === this.rejoins.backoffSteps) {
      this.onLobbyAdrift?.(this.peer);
    }
    const delayMs = this.rejoins.schedule(membership, () => void this.tryRejoining(membership, session));
    AppLogger.warn(`[SkyWay] ${delayMs}ms後に${MEMBERSHIP_LABELS[membership]}へ入り直します`, err);
  }

  /** Calls off every membership being joined again, as the seat leaves or opens another session. */
  private callOffRejoins() {
    this.rejoins.cancelAll();
    this.rejoining.clear();
  }

  /** Stops hearing of a member's end, as this seat is about to end it itself. */
  private letGoOf(person: LocalPerson) {
    person.onLeft.removeAllListeners();
    person.onFatalError.removeAllListeners();
  }

  private async joinLobby() {
    await this.joinLobbyChannel();
    await this.joinLobbyPerson();
  }

  private async joinLobbyChannel() {
    await this.leaveLobbyChannel();
    if (this.isDestroyed || !this.peer.isRoom || !this.context || this.context?.disposed) return;

    const lobbys: Channel[] = [];
    for (const lobbyName of this.getLobbyNames()) {
      const lobby = await SkyWayChannel.FindOrCreate(this.context, {
        name: lobbyName,
      });
      lobbys.push(lobby);
      if (lobby.members.length < 300) break;
    }

    const joinLobby = lobbys.reduce<Channel | null>(
      (best, lobby) => (best === null || lobby.members.length < best.members.length ? lobby : best),
      null
    );

    lobbys.forEach((lobby) => {
      if (lobby !== joinLobby) lobby.dispose();
    });

    if (!joinLobby) return;
    joinLobby.onClosed.add(() => {
      AppLogger.warn('[SkyWay] ロビーチャンネルが閉じられました');
      if (this.lobby === joinLobby) this.rejoin('lobby');
    });

    this.lobby = joinLobby;
  }

  private async joinLobbyPerson() {
    await this.leaveLobbyPerson();
    if (this.isDestroyed || !this.peer.isRoom || !this.context || this.context?.disposed || this.lobby == null) return;

    const lobby = this.lobby;
    const name = this.peer.peerId;
    const lobbyPerson = await joinUnderOwnName(
      lobby,
      name,
      () =>
        lobby.join({
          name,
          metadata: JSON.stringify({ roomName: this.peer.roomName }),
          preventAutoLeaveOnBeforeUnload: true,
        }),
      this.joinDeadline,
      this.openAbort?.signal
    );

    lobbyPerson.onLeft.add(() => {
      if (this.lobbyPerson === lobbyPerson) this.rejoin('lobby');
    });
    lobbyPerson.onFatalError.add((err) => {
      AppLogger.error('[SkyWay] ロビー致命的エラー', err);
      if (this.lobbyPerson === lobbyPerson) this.rejoin('lobby');
    });

    this.lobbyPerson = lobbyPerson;
  }

  private async joinRoom() {
    await this.joinRoomChannel();
    await this.joinRoomPerson();
    await this.createRoomDataStream();
  }

  private async joinRoomChannel() {
    await this.leaveRoomChannel();
    if (this.isDestroyed || !this.peer.isRoom || !this.context || this.context?.disposed) return;

    const roomName = await sha256Base64Url(`${this.peer.roomId}${this.peer.roomName}${this.peer.password}`);

    const room = await SkyWayChannel.FindOrCreate(this.context, {
      name: roomName,
    });

    room.onClosed.add(() => {
      AppLogger.warn('[SkyWay] ルームチャンネルが閉じられました');
      if (this.room === room) this.rejoin('room');
    });

    this.room = room;
  }

  private async joinRoomPerson() {
    await this.leaveRoomPerson();
    if (this.isDestroyed || !this.peer.isRoom || !this.context || this.context?.disposed || this.room == null) return;

    const room = this.room;
    const name = this.peer.peerId;
    const roomPerson = await joinUnderOwnName(
      room,
      name,
      () =>
        room.join({
          name,
          metadata: JSON.stringify({ roomName: this.peer.roomName }),
          preventAutoLeaveOnBeforeUnload: true,
        }),
      this.joinDeadline,
      this.openAbort?.signal
    );

    roomPerson.onLeft.add(() => {
      if (this.roomPerson === roomPerson) this.rejoin('room');
    });
    roomPerson.onFatalError.add((err) => this.failSession('[SkyWay] ルーム致命的エラー', err));

    this.roomPerson = roomPerson;
  }

  /** Publishes this seat's data stream in the room, in place of any it published before. */
  private async createRoomDataStream() {
    this.publication?.onSubscribed.removeAllListeners();
    this.publication = null;
    if (this.isDestroyed || !this.peer.isRoom || !this.context || this.context?.disposed || this.roomPerson == null)
      return;
    const dataStream = await SkyWayStreamFactory.createDataStream();
    const publication = await this.roomPerson.publish(dataStream, {
      metadata: 'udonarium-data-stream',
    });

    publication.onSubscribed.add((event) => {
      const peerId = event.subscription.subscriber.name;
      if (peerId === null || peerId === undefined) {
        this.roomPerson?.unsubscribe(event.subscription).catch((error) => {
          AppLogger.warn('[SkyWay] サブスクリプション解除失敗', error);
        });
        return;
      }

      const peer = PeerContext.parse(peerId);
      this.onSubscribed?.(peer, event.subscription);
    });

    this.publication = publication;
    this.roomJoined.emit();
  }

  private async disposeContext() {
    const context = this.context;
    this.context = null;
    if (!context) return;
    context.dispose();
  }

  private async leaveLobby() {
    await this.leaveLobbyPerson();
    await this.leaveLobbyChannel();
  }

  private async leaveLobbyChannel() {
    const lobby = this.lobby;
    this.lobby = null;

    if (!lobby) return;
    lobby.onClosed.removeAllListeners();
    lobby.dispose();
  }

  private async leaveLobbyPerson() {
    const lobbyPerson = this.lobbyPerson;
    this.lobbyPerson = null;

    if (!lobbyPerson || lobbyPerson.state === 'left') return;
    this.letGoOf(lobbyPerson);
    await lobbyPerson.leave();
  }

  private async leaveRoom() {
    await this.closeRoomDataStream();
    await this.leaveRoomPerson();
    await this.leaveRoomChannel();
  }

  private async leaveRoomChannel() {
    const room = this.room;
    this.room = null;

    if (!room) return;
    room.onMemberJoined.removeAllListeners();
    room.onMemberLeft.removeAllListeners();
    room.onMemberListChanged.removeAllListeners();
    room.onStreamPublished.removeAllListeners();
    room.onClosed.removeAllListeners();
    room.dispose();
  }

  private async leaveRoomPerson() {
    const roomPerson = this.roomPerson;
    this.roomPerson = null;

    if (!roomPerson || roomPerson.state === 'left') return;
    this.letGoOf(roomPerson);
    await roomPerson.leave();
  }

  /** Takes back this seat's data stream, which a member SkyWay already dropped has lost with it. */
  private async closeRoomDataStream() {
    const publication = this.publication;
    this.publication = null;

    if (!publication) return;
    publication.onSubscribed.removeAllListeners();
    if (this.roomPerson?.state === 'joined') await this.roomPerson.unpublish(publication);
  }

  /** Peer ids of every member of the lobbies the token covers; empty while the session is closed. */
  async listAllPeers(): Promise<string[]> {
    if (this.isDestroyed || !this.isOpen) return [];

    if (!this.context) return [];
    const context = this.context;
    const lobbys: Channel[] = [];
    for (const lobbyName of this.getLobbyNames()) {
      const level = Logger.level;
      Logger.level = 'disable';
      try {
        const lobby =
          this.lobby?.name === lobbyName ? this.lobby : await SkyWayChannel.Find(context, { name: lobbyName });
        lobbys.push(lobby);
      } catch (error) {
        if (error instanceof SkyWayError) {
          if (error.name !== 'channelNotFound') AppLogger.error('[SkyWay] ピア一覧取得エラー', error);
        } else {
          AppLogger.error('[SkyWay] ピア一覧取得エラー', error);
        }
      }
      Logger.level = level;
    }

    const allPeerIds = lobbys.flatMap((lobby) => lobby.members.map((member) => member.name ?? '???'));

    lobbys.forEach((lobby) => {
      if (lobby.name !== this.lobby?.name) lobby.dispose();
    });
    return allPeerIds;
  }

  /**
   * Every lobby member with the room name from its metadata, for the room list; empty while closed.
   *
   * A member whose metadata does not parse is listed with an empty room name.
   */
  async listAllLobbyMembers(): Promise<{ peerId: string; roomName: string }[]> {
    if (this.isDestroyed || !this.isOpen) return [];
    if (!this.context) return [];

    const context = this.context;
    const lobbys: Channel[] = [];
    for (const lobbyName of this.getLobbyNames()) {
      const level = Logger.level;
      Logger.level = 'disable';
      try {
        const lobby =
          this.lobby?.name === lobbyName ? this.lobby : await SkyWayChannel.Find(context, { name: lobbyName });
        lobbys.push(lobby);
      } catch (error) {
        if (error instanceof SkyWayError) {
          if (error.name !== 'channelNotFound') AppLogger.error('[SkyWay] ロビーメンバー取得エラー', error);
        } else {
          AppLogger.error('[SkyWay] ロビーメンバー取得エラー', error);
        }
      }
      Logger.level = level;
    }

    const members = lobbys.flatMap((lobby) =>
      lobby.members
        .filter((member) => member.name != null)
        .map((member) => {
          const peerId = member.name ?? '';
          let roomName = '';
          try {
            const meta = member.metadata ? (JSON.parse(member.metadata) as { roomName?: string }) : null;
            if (meta?.roomName) roomName = meta.roomName;
          } catch {
            /* malformed metadata ignored */
          }
          return { peerId, roomName };
        })
    );

    lobbys.forEach((lobby) => {
      if (lobby.name !== this.lobby?.name) lobby.dispose();
    });
    return members;
  }

  private getLobbyNames(): string[] {
    const names: Set<string> = new Set();
    const wildcards: Set<string> = new Set();
    let maxLobbySize = 0;

    for (const channel of ((
      this.context?.authToken as unknown as { scope?: { app?: { channels?: { name?: string }[] } } }
    )?.scope?.app?.channels ?? []) as { name?: string }[]) {
      const name = channel.name ?? '';
      if (name.startsWith('udonarium-lobby-')) {
        if (name.includes('*')) {
          wildcards.add(name);
        } else {
          names.add(name);
        }
        try {
          const regArray = /-(\d+)$/.exec(name);
          let lobbySize = regArray && 1 < regArray.length ? Number(regArray[1]) : 0;
          if (isNaN(lobbySize)) lobbySize = 0;
          if (maxLobbySize < lobbySize) maxLobbySize = lobbySize;
        } catch (e) {
          AppLogger.warn('[SkyWay] ロビー名パースエラー', e);
        }
      }
    }

    for (const wildcard of wildcards) {
      for (let i = 1; i <= maxLobbySize; i++) {
        names.add(wildcard.replace('*', `${i}`));
      }
    }

    const sorted = Array.from(names)
      .map((n) => [n, n.replace(/\d+/g, (m) => m.padStart(10, '0'))] as const)
      .sort(([, a], [, b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([n]) => n);

    return sorted;
  }
}
