import { DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { type AgentChatLine, type AgentSquare, AgentViews } from '@axe/application/agent/agent-views.service';
import { type SeatLinkNews, SeatLinkWatch } from '@axe/application/agent/seat-link-watch';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import type { AgentSeatRole } from '@axe/core/agent/agent-protocol';
import { networkMessage$ } from '@axe/core/network/network-messaging';
import { PeerContext } from '@axe/core/network/peer-context';
import { getMyPeerId } from '@axe/core/network/peer-context-source';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';

/** Something that happened in the room, as the AI is told it. */
export type AgentEvent =
  | ({ readonly kind: 'chat' } & AgentChatLine)
  | {
      readonly kind: 'turn';
      readonly round: number;
      readonly phase: string;
      readonly current: { readonly id: string; readonly name: string } | null;
    }
  | { readonly kind: 'piece_added' | 'piece_removed'; readonly piece: { readonly id: string; readonly name: string } }
  | {
      readonly kind: 'piece_moved';
      readonly piece: { readonly id: string; readonly name: string };
      readonly square: AgentSquare | null;
      readonly altitude: number;
    }
  | { readonly kind: 'table_switched'; readonly table: { readonly id: string; readonly name: string } }
  | { readonly kind: 'seat_joined' | 'seat_left'; readonly seat: string }
  | SeatLinkNews
  | { readonly kind: 'seat_role_changed'; readonly role: AgentSeatRole; readonly was: AgentSeatRole };

/** What a wait returns: what happened, and the cursor to carry on from. */
export interface AgentEventBatch {
  readonly cursor: string;
  /** What happened, in order; each but a chat line with when it happened, a chat line with its own time. */
  readonly events: readonly (AgentEvent & { readonly at?: number })[];
}

/** How many events are kept to be read. */
const KEPT = 500;
/** How long a piece is left to settle after it last changed before its move is told. */
const SETTLE_MS = 600;

/** Where a piece stood when it was last told. */
interface Known {
  readonly name: string;
  readonly col: number | null;
  readonly row: number | null;
  readonly altitude: number;
}

/** A seat in the room as it was last heard: its name, and whether it watches the room. */
interface SeatHere {
  readonly name: string;
  readonly watching: boolean;
}

/**
 * What has happened in the room since an AI was linked, kept to be waited for and read in order:
 * chat lines this seat may read, turns and rounds moving on, pieces this seat sees coming, going and
 * moving (a move is told once the piece has settled, at the square it ended on), the table switching,
 * seats coming and going, the links of the seats that play dropping and coming back (see
 * {@link SeatLinkWatch}), and this seat's own role changing within a room. Nothing is kept before the
 * log is started, nor after it is stopped, and nothing is timed meanwhile.
 *
 * A seat is a person, told apart by the user it stands for: a seat is in the room while this tab holds
 * a cursor of that person's, as it does on a room server while the server lists them and among peers
 * while this tab reaches them, each for a while after (the cursor's own wait for a peer gone). Its
 * comings and goings and its link are heard from that one reading, the seat of this tab left out.
 */
@Injectable({ providedIn: 'root' })
export class AgentEventLog {
  private readonly views = inject(AgentViews);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly tabletop = inject(TabletopService);
  private readonly turns = inject(TurnOrderService);
  private readonly objectStore = inject(ObjectStore);
  private readonly permission = inject(RolePermissionService);

  private readonly events: (AgentEvent & { readonly seq: number; readonly at?: number })[] = [];
  private readonly running = signal(false);
  private readonly waiters = new Set<() => void>();
  private readonly settling = new Map<string, ReturnType<typeof setTimeout>>();
  private known = new Map<string, Known>();
  private seats = new Map<string, SeatHere>();
  private readonly links = new SeatLinkWatch((news) => this.push(news));
  /** The room the seats' links are watched in, empty outside any. */
  private linksRoom = '';
  /**
   * Whether this tab's own link is down, as it last heard: while it is, the others go out of its sight
   * whatever their links do, so no seat's going counts against the seat's own link.
   */
  private ownLinkDown = false;
  private stops: (() => void)[] = [];
  private seq = 0;
  /** What this run of the log is told apart by in its cursors, so that a cursor from before a restart is known. */
  private run = '';
  /** Where the turn and the table stood when last told, so that only a change is told. */
  private turnKey = '';
  private tableId = '';
  /** This seat's role when last heard, and the room it held it in, empty outside any. */
  private role: AgentSeatRole = 'pl';
  private roleRoom = '';

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
    effect(() => {
      if (!this.running()) return;
      const progress = this.turns.progress();
      untracked(() => {
        const key = `${progress.round}|${progress.phase}|${progress.currentIdentifier}`;
        if (key === this.turnKey) return;
        this.turnKey = key;
        const current = progress.currentIdentifier
          ? this.objectStore.get<GameCharacter>(progress.currentIdentifier)
          : null;
        this.push({
          kind: 'turn',
          round: progress.round,
          phase: progress.phase,
          current:
            current instanceof GameCharacter && this.views.sees(current)
              ? { id: current.identifier, name: this.views.nameOf(current) }
              : null,
        });
      });
    });
    effect(() => {
      if (!this.running()) return;
      const table = this.tabletop.currentTableFields();
      untracked(() => {
        if (table.identifier === this.tableId) return;
        this.tableId = table.identifier;
        this.push({ kind: 'table_switched', table: { id: table.identifier, name: table.name } });
      });
    });
    effect(() => {
      if (!this.running()) return;
      const role = this.permission.role();
      untracked(() => this.heardRole(role));
    });
  }

  /** Starts keeping what happens, from now. */
  start(): void {
    if (this.running()) return;
    this.run = Date.now().toString(36);
    this.known = new Map(this.views.visiblePieces().map((piece) => [piece.identifier, this.knownOf(piece)]));
    this.seats = this.seatsHere();
    this.linksRoom = roomOfMySeat();
    this.ownLinkDown = typeof navigator !== 'undefined' && navigator.onLine === false;
    this.watchLinksAfresh();
    const progress = this.turns.progress();
    this.turnKey = `${progress.round}|${progress.phase}|${progress.currentIdentifier}`;
    this.tableId = this.tabletop.currentTable.identifier;
    this.role = this.permission.role();
    this.roleRoom = roomOfMySeat();
    this.stops = [
      this.objectChange.messageAdded$.subscribe(({ messageIdentifier }) => this.heardLine(messageIdentifier)),
      this.objectChange.onObjectChangedForAlias([GameCharacter.aliasName], ({ identifier }) => this.settle(identifier)),
      this.objectChange.objectRemoved$.subscribe(({ identifier, aliasName }) =>
        aliasName === PeerCursor.aliasName ? this.heardSeats() : this.settle(identifier)
      ),
      this.objectChange.onObjectChangedForAlias([PeerCursor.aliasName], () => this.heardSeats()),
      networkMessage$.subscribe(({ eventName, data }) => {
        const down = ownLinkDownBy(eventName, data);
        if (down !== null) this.heardOwnLink(down);
      }),
      ...(['offline', 'online'] as const).map((name) => {
        const heard = () => this.heardOwnLink(name === 'offline');
        window.addEventListener(name, heard);
        return () => window.removeEventListener(name, heard);
      }),
    ];
    this.running.set(true);
  }

  /** Stops keeping what happens, and lets go of what was kept. */
  stop(): void {
    for (const stop of this.stops) stop();
    this.stops = [];
    for (const timer of this.settling.values()) clearTimeout(timer);
    this.settling.clear();
    this.links.forget();
    this.events.length = 0;
    this.running.set(false);
    for (const wake of this.waiters) wake();
  }

  /** The cursor that stands for now: a wait given it returns what happens from here on. */
  cursorNow(): string {
    return `${this.run}.${this.seq}`;
  }

  /**
   * What happened after a cursor, of what `tells` lets through, waiting up to a time for something it
   * lets through to happen where nothing has yet; without a cursor, from now. Gives up early once the
   * signal says the AI did. The cursor returned is past everything that happened, what was not told
   * among it.
   */
  async waitFor(
    after: string | undefined,
    timeoutMs: number,
    signal?: AbortSignal,
    tells: (event: AgentEvent) => boolean = () => true
  ): Promise<AgentEventBatch> {
    const from = this.startOf(after);
    const told = () => this.events.filter((event) => event.seq > from && tells(event));
    if (told().length === 0 && this.running()) {
      await new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          this.waiters.delete(heard);
          signal?.removeEventListener('abort', done);
          resolve();
        };
        const heard = () => {
          if (!this.running() || told().length > 0) done();
        };
        const timer = setTimeout(done, timeoutMs);
        this.waiters.add(heard);
        signal?.addEventListener('abort', done);
      });
    }
    const events = told().map(({ seq: _seq, ...event }) => event);
    return { cursor: `${this.run}.${Math.max(from, this.seq)}`, events };
  }

  /**
   * Where a wait starts: after the event a cursor of this run names; from the start of this run for a
   * cursor of another, as one kept across the page being opened afresh is; from now for none.
   */
  private startOf(after: string | undefined): number {
    if (after === undefined) return this.seq;
    const [run, seq] = after.split('.');
    const at = Number(seq);
    if (run !== this.run || !Number.isInteger(at) || at < 0 || at > this.seq) return 0;
    return at;
  }

  private push(event: AgentEvent): void {
    this.seq++;
    this.events.push({ ...event, seq: this.seq, ...(event.kind === 'chat' ? {} : { at: Date.now() }) });
    if (this.events.length > KEPT) this.events.splice(0, this.events.length - KEPT);
    for (const wake of [...this.waiters]) wake();
  }

  private heardLine(identifier: string): void {
    const message = this.objectStore.get<ChatMessage>(identifier);
    if (!(message instanceof ChatMessage)) return;
    const line = this.views.lineRead(message);
    if (line) this.push({ kind: 'chat', ...line });
  }

  /** Tells a piece's coming, going or move once it has stopped changing for a moment. */
  private settle(identifier: string): void {
    if (!this.known.has(identifier) && !(this.objectStore.get(identifier) instanceof GameCharacter)) return;
    const pending = this.settling.get(identifier);
    if (pending) clearTimeout(pending);
    this.settling.set(
      identifier,
      setTimeout(() => {
        this.settling.delete(identifier);
        this.tellPiece(identifier);
      }, SETTLE_MS)
    );
  }

  private tellPiece(identifier: string): void {
    const piece = this.objectStore.get<GameCharacter>(identifier);
    const was = this.known.get(identifier);
    const seen = piece instanceof GameCharacter && piece.location.name === 'table' && this.views.sees(piece);
    if (!seen) {
      if (!was) return;
      this.known.delete(identifier);
      this.push({ kind: 'piece_removed', piece: { id: identifier, name: was.name } });
      return;
    }
    const now = this.knownOf(piece);
    this.known.set(identifier, now);
    if (!was) {
      this.push({ kind: 'piece_added', piece: { id: identifier, name: now.name } });
      return;
    }
    if (was.col === now.col && was.row === now.row && was.altitude === now.altitude) return;
    this.push({
      kind: 'piece_moved',
      piece: { id: identifier, name: now.name },
      square: now.col === null || now.row === null ? null : { col: now.col, row: now.row },
      altitude: now.altitude,
    });
  }

  private knownOf(piece: GameCharacter): Known {
    const square = this.views.squareOf(piece);
    return {
      name: this.views.nameOf(piece),
      col: square?.col ?? null,
      row: square?.row ?? null,
      altitude: piece.altitude,
    };
  }

  /**
   * Tells the seats that came into the room and went out of it since last heard, and hands the same to
   * the watch on their links, within the room this seat is in: in another room, or outside any, the
   * seats of the room before are watched no more.
   */
  /**
   * Takes in this tab's own link going down or coming back. Going down, it lets go of every seat's
   * watch, as the others will be out of its sight; back, it watches the seats in its sight afresh, the
   * ones still to come back watched from when they do, as none of their goings counted.
   */
  private heardOwnLink(down: boolean): void {
    if (down === this.ownLinkDown) return;
    this.ownLinkDown = down;
    this.watchLinksAfresh();
  }

  /** Watches the links of the seats in sight from now, none while this tab's own link is down or outside a room. */
  private watchLinksAfresh(): void {
    this.links.forget();
    if (this.linksRoom === '' || this.ownLinkDown) return;
    for (const [key, seat] of this.seats) this.links.cameIn(key, seat.name);
  }

  private heardSeats(): void {
    const now = this.seatsHere();
    const room = roomOfMySeat();
    if (room !== this.linksRoom) {
      this.links.forget();
      this.linksRoom = room;
    }
    const watched = room !== '' && !this.ownLinkDown;
    for (const [key, seat] of now) {
      if (this.seats.has(key)) continue;
      this.push({ kind: 'seat_joined', seat: seat.name });
      if (watched) this.links.cameIn(key, seat.name);
    }
    for (const [key, seat] of this.seats) {
      if (now.has(key)) continue;
      this.push({ kind: 'seat_left', seat: seat.name });
      if (watched) this.links.wentOut(key, seat.name, seat.watching);
    }
    this.seats = now;
  }

  /**
   * Tells this seat's role changing within the room it is in. The role a seat holds as it comes into a
   * room is where it starts there rather than a change, and outside a room nobody hands out roles, so
   * neither is told.
   */
  private heardRole(role: AgentSeatRole): void {
    const room = roomOfMySeat();
    const was = this.role;
    const changed = room !== '' && room === this.roleRoom && role !== was;
    this.role = role;
    this.roleRoom = room;
    if (changed) this.push({ kind: 'seat_role_changed', role, was });
  }

  /**
   * The seats in the room now, as this tab holds their cursors: one for each person, by the user it
   * stands for (by the cursor, for one that stands for none), the latest cursor's name and role for a
   * person whose cursor from before the page was opened again is still held. This seat is left out,
   * by its cursor and by its user.
   */
  private seatsHere(): Map<string, SeatHere> {
    const mine = PeerCursor.myCursor;
    const seats = new Map<string, SeatHere>();
    for (const cursor of this.objectStore.getObjects<PeerCursor>(PeerCursor)) {
      if (cursor.identifier === mine?.identifier) continue;
      if (cursor.userId !== '' && cursor.userId === mine?.userId) continue;
      seats.set(cursor.userId || cursor.identifier, {
        name: cursor.name,
        watching: cursor.role === PeerRole.Guest,
      });
    }
    return seats;
  }
}

/** The room this seat's own cursor stands in, by the room its peer id names; empty outside any. */
/**
 * Whether an event of this device's network says its own link went down (true) or came back (false),
 * or null for an event that says neither: the session closing or opening, and the room server's link
 * retrying or giving up, and coming back, as this device's own peer is told of them.
 */
function ownLinkDownBy(eventName: string, data: unknown): boolean | null {
  const { peerId, state } = (data ?? {}) as { peerId?: string; state?: string };
  if (peerId !== getMyPeerId()) return null;
  switch (eventName) {
    case 'CLOSE_NETWORK':
      return true;
    case 'OPEN_NETWORK':
      return false;
    case 'PEER_RECONNECT':
      return state === 'retrying' || state === 'failed'
        ? true
        : state === 'recovered' || state === 'resumed'
          ? false
          : null;
    default:
      return null;
  }
}

function roomOfMySeat(): string {
  return PeerContext.parse(PeerCursor.myCursor?.peerId ?? '').roomId;
}
