import { computed, DestroyRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { StartRoomService } from '@axe/application/file/start-room.service';
import { HandheldSeatService } from '@axe/application/handheld/handheld-seat.service';
import { PersonalVolumeService } from '@axe/application/media/personal-volume.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { callHandheldHello, handheldAnswer$ } from '@axe/core/event/domain-events';
import { Logger } from '@axe/core/logging/logger';
import { Network } from '@axe/core/network/network';
import type { HandheldLink } from '@axe/domain/handheld/handheld-link';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { HeldChangesService } from '@axe/features/handheld/held-changes.service';
import { RoomJoinService } from '@axe/features/lobby/room-join.service';

/**
 * Where the phone stands: on its way into the room, asking the seat whose code it read, in, or turned away: its code was
 * read by another (`used`), is good no more (`unknown`), was taken back (`letGo`), or there is no such room (`noRoom`).
 */
export type HandheldState =
  { readonly at: 'joining' | 'asking' | 'in' } | { readonly at: 'away'; readonly why: HandheldAway };
export const HANDHELD_AWAY = ['used', 'unknown', 'letGo', 'noRoom', 'unreadable'] as const;
export type HandheldAway = (typeof HANDHELD_AWAY)[number];

/** What a room server says of a code it lets nobody in by, in the words there are for it here. */
const TURNED_AWAY_BY_SERVER: Readonly<Record<string, HandheldAway | undefined>> = {
  'handheld-used': 'used',
  'handheld-unknown': 'unknown',
  'handheld-gone': 'letGo',
};

/** How often the seat is asked until it answers, as it may have been away itself. */
const ASK_MS = 2500;
/** How long the numbers of the table are given to come in again before what waited is added to them. */
const SETTLE_MS = 2000;
/** How long the lines cut while the phone slept are given to mend themselves before it comes into the room anew. */
const MEND_MS = 1000;
/** How long between one try to come back into the room and the next, each longer than the one before. */
const RETRY_MS = [1500, 4000, 8000, 15_000];

/**
 * Takes a phone into the room and keeps it there: finds the room, comes in, says by which code, and comes back by itself
 * once the screen is lit again or the line is there again.
 */
@Injectable({ providedIn: 'root' })
export class HandheldJoinService {
  private readonly window = inject(DOCUMENT).defaultView!;
  private readonly seat = inject(HandheldSeatService);
  private readonly rooms = inject(RoomJoinService);
  private readonly startRoom = inject(StartRoomService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly changes = inject(HeldChangesService);

  private readonly moved = signal<HandheldState>(
    this.seat.link ? { at: 'joining' } : { at: 'away', why: 'unreadable' }
  );
  readonly state = this.moved.asReadonly();
  private readonly touching = signal(false);
  /** Whether what is pressed here reaches the table now. */
  readonly isInTouch = this.touching.asReadonly();
  /** Whether the phone has been let in, whether or not it is in touch now. */
  readonly isIn = computed(() => this.state().at === 'in');

  /** Whether the phone itself says it has no line at all, which is known long before the peers are found to be gone. */
  private isCut = false;
  private isJoining = false;
  private tries = 0;
  private retrying: ReturnType<typeof setTimeout> | null = null;
  private settling: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    const { link } = this.seat;
    if (!link) return;
    const destroyRef = inject(DestroyRef);
    // The large screen sounds for the whole table, and a phone beside it would only sound the same again.
    inject(PersonalVolumeService).hush(true);
    if (link.roomKey) Network.setHandheld({ code: link.code, pass: this.seat.pass }, this.seat.actsFor);
    PeerCursor.myCursor.name = link.name || PeerCursor.myCursor.name;
    const asking = setInterval(() => this.ask(link), ASK_MS);
    const lit = () => this.window.document.visibilityState === 'visible' && this.comeBack(true);
    const cut = () => {
      this.isCut = true;
      this.touching.set(false);
    };
    const mended = () => {
      this.isCut = false;
      this.comeBack(true);
    };
    this.window.document.addEventListener('visibilitychange', lit);
    this.window.addEventListener('offline', cut);
    this.window.addEventListener('online', mended);
    destroyRef.onDestroy(() => {
      clearInterval(asking);
      this.callOff();
      this.window.document.removeEventListener('visibilitychange', lit);
      this.window.removeEventListener('offline', cut);
      this.window.removeEventListener('online', mended);
    });
    this.objectChange.networkOpen$.subscribe(() => this.opened(link), destroyRef);
    this.objectChange.peerConnect$.subscribe(() => this.ask(link), destroyRef);
    this.objectChange.peerDisconnect$.subscribe(() => this.checkTouch(link), destroyRef);
    this.objectChange.onObjectChangedForSingleAlias(PeerCursor.aliasName, () => this.follow(link), destroyRef);
    this.objectChange.networkError$.subscribe(({ errorType }) => {
      const why = TURNED_AWAY_BY_SERVER[errorType];
      if (why) this.moved.set({ at: 'away', why });
    }, destroyRef);
    handheldAnswer$.subscribe(({ isLetIn, reason, from }) => this.hear(link, isLetIn, reason, from), destroyRef);
    if (Network.isOpen) this.opened(link);
  }

  /** The cursor of the seat whose code this phone read, or null while it is not here. */
  private host({ from }: HandheldLink): PeerCursor | null {
    const cursor = PeerCursor.findByUserId(from);
    return cursor && Network.instance.peerIds.includes(cursor.peerId) ? cursor : null;
  }

  private opened(link: HandheldLink): void {
    this.touching.set(false);
    if (this.isInRoom(link)) {
      this.tries = 0;
      if (link.way === 'seat') this.seat.rememberUser(Network.peerContext.userId);
      this.ask(link);
    } else void this.join(link);
  }

  private isInRoom({ roomId }: HandheldLink): boolean {
    const { peerContext } = Network;
    return peerContext?.isRoom === true && peerContext.roomId === roomId && Network.isOpen;
  }

  private async join(link: HandheldLink): Promise<void> {
    if (this.isJoining || this.state().at === 'away' || Network.requestedRoomId === link.roomId) return;
    this.isJoining = true;
    try {
      if (link.roomKey) return await this.joinServer(link);
      const room = await this.rooms.findRoom(link.roomId);
      const peers = (room?.peers ?? []).filter((peer) => peer.roomId === link.roomId);
      if (peers.length < 1) {
        if (!this.isIn() && this.tries >= 1) this.moved.set({ at: 'away', why: 'noRoom' });
        else this.comeBack(false);
        return;
      }
      PeerCursor.myCursor.reConnectPass = link.password;
      if (!(await this.rooms.join(peers, link.password))) this.comeBack(false);
    } catch (reason) {
      Logger.warn('[Handheld] could not come into the room', reason);
      this.comeBack(false);
    } finally {
      this.isJoining = false;
      this.startRoom.inviteEnded();
    }
  }

  /** Comes into a room of a room server, which lets the phone in by its code or says why it does not. */
  private async joinServer(link: HandheldLink): Promise<void> {
    const room = await this.rooms.findServerRoom(link.roomKey, link.roomId, link.roomName);
    if (!room) return this.moved.set({ at: 'away', why: 'noRoom' });
    if (!(await this.rooms.joinServerRoom(room, link.password))) this.comeBack(false);
  }

  /** Tries the room again after a while, or at once where the phone was just taken up again. */
  private comeBack(isAtOnce: boolean): void {
    const { link } = this.seat;
    if (!link || this.isCut || this.state().at === 'away') return;
    this.callOff();
    if (this.isInRoom(link)) return this.mend(link);
    const wait = isAtOnce ? 0 : RETRY_MS[Math.min(this.tries, RETRY_MS.length - 1)];
    this.retrying = setTimeout(() => {
      this.retrying = null;
      this.tries++;
      if (!Network.isOpen) this.beginAnew();
      else void this.join(link);
    }, wait);
  }

  /**
   * Asks the seat again, and comes into the room anew where nobody of it is reached by then: the lines of a phone that
   * slept are all gone, and each is only tried again after a longer and longer while.
   */
  private mend(link: HandheldLink): void {
    this.ask(link);
    if (this.isInTouch()) return;
    this.retrying = setTimeout(() => {
      this.retrying = null;
      const isAlone = Network.instance.peerIds.length < 1;
      if (isAlone && !this.isCut && !this.isInTouch() && this.isInRoom(link)) this.beginAnew();
    }, MEND_MS);
  }

  /** Leaves whatever is left of the last connection, and goes by a new one from where it opens. */
  private beginAnew(): void {
    Network.openStandby(Network.peerContext?.userId);
  }

  private callOff(): void {
    if (this.retrying !== null) clearTimeout(this.retrying);
    this.retrying = null;
  }

  private ask(link: HandheldLink): void {
    if (this.isCut || this.isInTouch() || this.state().at === 'away') return;
    const host = this.isInRoom(link) ? this.host(link) : null;
    if (!host) return;
    if (this.state().at === 'joining') this.moved.set({ at: 'asking' });
    callHandheldHello({ code: link.code, pass: this.seat.pass, userId: PeerCursor.myUserId }, host.peerId);
  }

  private hear(link: HandheldLink, isLetIn: boolean, reason: string, from: string): void {
    if (this.isCut || from !== this.host(link)?.peerId) return;
    if (!isLetIn) {
      this.touching.set(false);
      this.moved.set({ at: 'away', why: HANDHELD_AWAY.find((why) => why === reason) ?? 'unknown' });
      this.beginAnew();
      return;
    }
    this.moved.set({ at: 'in' });
    this.touching.set(true);
    this.follow(link);
    if (this.settling !== null) clearTimeout(this.settling);
    this.settling = setTimeout(() => {
      this.settling = null;
      if (this.isInTouch()) this.changes.settle();
    }, SETTLE_MS);
  }

  private checkTouch(link: HandheldLink): void {
    if (this.host(link)) return;
    this.touching.set(false);
    this.comeBack(false);
  }

  /** Goes by the seat this is a second screen of: under its name, in its role. */
  private follow(link: HandheldLink): void {
    if (link.way !== 'screen') return;
    const host = this.host(link);
    const mine = PeerCursor.myCursor;
    if (!host || host === mine) return;
    const role = host.role ?? PeerRole.Player;
    if (mine.role === role && mine.name === host.name && mine.imageIdentifier === host.imageIdentifier) return;
    Object.assign(mine, { role, name: host.name, imageIdentifier: host.imageIdentifier });
    this.objectChange.notifyChanged(mine.identifier);
  }
}
