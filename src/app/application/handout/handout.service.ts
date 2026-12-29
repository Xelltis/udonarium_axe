import { computed, DestroyRef, effect, inject, Injectable, untracked } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ProtocolMarksService } from '@axe/application/sync/protocol-marks.service';
import {
  callHandoutAsked,
  callHandoutChosen,
  callHandoutSent,
  handoutAsked$,
  handoutBack$,
  handoutChosen$,
  handoutKept$,
} from '@axe/core/event/domain-events';
import { HANDOUT_DATABASE } from '@axe/core/storage/app-database-names';
import { KeptDocuments } from '@axe/core/storage/kept-documents';
import { ObjectStore } from '@axe/core/sync/object-store';
import { shuffle } from '@axe/core/util/array-util';
import { Card } from '@axe/domain/card/card';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  type HandoutKept,
  type HandoutThing,
  hasBackIn,
  NOTHING_KEPT,
  readKept,
} from '@axe/domain/handout/handout-kept';
import { HandoutRole } from '@axe/domain/handout/handout-role';
import { mayBeOffered } from '@axe/domain/peer/chosen-seat';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** How long what is kept of a role stays in this browser after it was last written, in milliseconds. */
const KEPT_FOR_MS = 90 * 24 * 60 * 60 * 1000;

/** What this browser holds of a role, to have it still once the page was loaded again. */
interface HeldHere {
  readonly id: string;
  readonly at: number;
  readonly kept: HandoutKept;
  /** Whether it is all of it, as a game master holds it, or only the back, as its player does. */
  readonly isWhole: boolean;
}

/** A seat a role may be given to. */
export interface HandoutSeat {
  readonly userId: string;
  readonly name: string;
}

/**
 * The roles of a scenario and what is handed to whoever plays each. The game master writes them, gives each to a seat
 * and hands them over; its player reads the back of theirs, and nobody else ever holds it.
 *
 * A back is no part of what is synced. It goes from the game master's seat straight to its player's, is held in the
 * browser of both, and is asked for again where it was lost. What a sender claims is measured against the cursors: only
 * a game master hands anything out, and only a role's own player gives its back to a game master who has lost it.
 */
@Injectable({ providedIn: 'root' })
export class HandoutService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly protocolMarks = inject(ProtocolMarksService);
  private readonly store = new KeptDocuments<HeldHere>(HANDOUT_DATABASE, 'Handout');

  /** What is held in this browser, as it was read when the page opened and written since. */
  private readonly held = new Map<string, HeldHere>();
  /** Backs that came in before the word that their role is this seat's. */
  private readonly early = new Map<string, { readonly kept: HandoutKept; readonly from: string }>();
  /** Whom was asked already for what, so that a seat that has nothing to give is not asked over and over. */
  private readonly asked = new Set<string>();
  readonly whenRead: Promise<void>;
  private isRead = false;

  /** Every role, in the order of the list, each read again whenever it changes. */
  readonly roles = computed(
    () => {
      this.objectChange.collectionOf(HandoutRole.aliasName)();
      const roles = HandoutRole.all();
      for (const role of roles) this.objectChange.versionOf(role.identifier)();
      return roles;
    },
    { equal: () => false }
  );
  /** The roles handed to this reader. */
  readonly mine = computed(
    () => {
      this.objectChange.trackMyCursor();
      return this.roles().filter((role) => isMine(role));
    },
    { equal: () => false }
  );
  /** The seats a role may be given to: whoever plays, each once. */
  readonly seats = computed<readonly HandoutSeat[]>(() => {
    this.followSeats();
    const taken = this.roles().map(({ seat }) => seat);
    const seats = new Map<string, HandoutSeat>();
    for (const cursor of PeerCursor.linkedCursors()) {
      if (!cursor.userId || !cursor.isPlayer || !mayBeOffered(cursor, taken)) continue;
      seats.set(cursor.userId, { userId: cursor.userId, name: cursor.name || cursor.userId.slice(0, 6) });
    }
    return [...seats.values()];
  });
  /** The names of those who play on a version that has nowhere to show what it is handed. */
  readonly unawareSeats = computed(() =>
    this.protocolMarks
      .seatsWithout('handoutProtocol')
      .filter(({ isPlayer }) => isPlayer)
      .map(({ name, userId }) => name || userId.slice(0, 6))
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    handoutBack$.subscribe(({ role, kept, from }) => this.takeBack(role, readKept(kept), from), destroyRef);
    handoutKept$.subscribe(({ role, kept, from }) => this.takeWhole(role, readKept(kept), from), destroyRef);
    handoutAsked$.subscribe(({ from }) => this.answer(from), destroyRef);
    handoutChosen$.subscribe(({ role, from }) => this.giveChosen(role, from), destroyRef);
    this.whenRead = this.readHeld();
    effect(() => {
      this.followSeats();
      const roles = this.roles();
      untracked(() => this.catchUp(roles));
    });
  }

  /** Whether this seat writes the roles and hands them over. */
  isMaster(): boolean {
    this.objectChange.trackMyCursor();
    return this.permission.isGameMaster();
  }

  create(name: string): HandoutRole | null {
    if (!this.isMaster()) return null;
    const role = new HandoutRole();
    role.name = name;
    role.order = HandoutRole.nextOrder();
    role.kept = NOTHING_KEPT;
    role.initialize();
    return role;
  }

  remove(role: HandoutRole): void {
    if (!this.isMaster()) return;
    void this.store.remove(role.identifier);
    this.held.delete(role.identifier);
    role.destroy();
  }

  write(role: HandoutRole, to: Partial<Pick<HandoutRole, 'name' | 'front' | 'imageIdentifier'>>): void {
    if (this.isMaster()) Object.assign(role, to);
  }

  /** What is kept of a role, where this seat may know it. */
  keptOf(role: HandoutRole): HandoutKept | null {
    this.objectChange.versionOf(role.identifier)();
    return this.isMaster() || isMine(role) ? role.kept : null;
  }

  /** Writes what is kept of a role, and tells the seats that may know it. */
  keep(role: HandoutRole, to: Partial<HandoutKept>): void {
    if (!this.isMaster()) return;
    const kept = { ...(role.kept ?? NOTHING_KEPT), ...to };
    this.hold(role, kept, true);
    const hasBack = hasBackIn(kept);
    if (role.hasBack !== hasBack) role.hasBack = hasBack;
    for (const master of otherMasters()) callHandoutSent({ role: role.identifier, kept }, true, master.peerId);
    if (role.isDealt) this.sendBack(role);
  }

  /** Gives a role to a seat, or to nobody. One handed over already is taken back, to be handed over anew. */
  assign(role: HandoutRole, userId: string): void {
    if (!this.isMaster()) return;
    const seat = this.seats().find((one) => one.userId === userId);
    role.seat = seat?.userId ?? '';
    role.seatName = seat?.name ?? '';
    role.dealtAt = 0;
    role.isOpen = false;
  }

  /** Gives the roles nobody has to the seats that have none, by lot. Answers how many were given. */
  drawLots(): number {
    if (!this.isMaster()) return 0;
    const free = this.roles().filter(({ seat }) => !seat);
    const without = shuffle(this.seats().filter(({ userId }) => !this.roles().some(({ seat }) => seat === userId)));
    const given = Math.min(free.length, without.length);
    for (let at = 0; at < given; at++) this.assign(free[at], without[at].userId);
    return given;
  }

  /** Leaves the roles nobody has open for those who play to take, or closes them again. */
  leaveOpen(isOpen: boolean): void {
    if (!this.isMaster()) return;
    for (const role of this.roles()) if (role.isOpen !== (isOpen && !role.seat)) role.isOpen = isOpen && !role.seat;
  }

  /** Whether this reader may take a role: one left open, by somebody who plays and has none. */
  mayChoose(role: HandoutRole): boolean {
    this.objectChange.trackMyCursor();
    return role.isOpen && !role.seat && PeerCursor.myCursor?.isPlayer === true && !this.hasRole(PeerCursor.myUserId);
  }

  choose(role: HandoutRole): void {
    const [master] = otherMasters();
    if (master && this.mayChoose(role)) callHandoutChosen(role.identifier, master.peerId);
  }

  /** Whether a role may be handed over: given to a seat that is here. */
  mayDeal(role: HandoutRole): boolean {
    return this.isMaster() && this.seats().some(({ userId }) => userId === role.seat);
  }

  /** Hands a role over: its back to its player's seat, and the pieces and cards that go with it. */
  deal(role: HandoutRole): void {
    if (!this.mayDeal(role)) return;
    role.isOpen = false;
    role.dealtAt = Date.now();
    this.sendBack(role);
    for (const thing of role.kept?.things ?? []) this.giveThing(thing, role.seat);
  }

  dealAll(): void {
    for (const role of this.roles()) if (!role.isDealt) this.deal(role);
  }

  /** Tells the back of a role to everybody, or takes it back out of their sight. */
  tell(role: HandoutRole, isTold: boolean): void {
    if (!this.isMaster()) return;
    role.told = isTold ? (role.kept?.back ?? '') : '';
    role.toldImageIdentifier = isTold ? (role.kept?.image ?? '') : '';
    role.isTold = isTold;
  }

  private hasRole(userId: string): boolean {
    return this.roles().some(({ seat }) => seat === userId);
  }

  private giveChosen(identifier: string, from: string): void {
    const cursor = PeerCursor.findByPeerId(from);
    const role = this.objectStore.get(identifier);
    if (!this.isMaster() || !cursor?.isPlayer || !(role instanceof HandoutRole)) return;
    if (role.isOpen && !role.seat && !this.hasRole(cursor.userId)) this.assign(role, cursor.userId);
  }

  private giveThing({ identifier, name }: HandoutThing, userId: string): void {
    const kinds = () => [...this.objectStore.getObjects(GameCharacter), ...this.objectStore.getObjects(Card)];
    const thing = this.objectStore.get(identifier) ?? kinds().find((one) => one.name === name);
    if (thing instanceof GameCharacter) thing.owner = userId;
    else if (thing instanceof Card) thing.toHand(userId);
  }

  private sendBack(role: HandoutRole): void {
    const cursor = PeerCursor.findByUserId(role.seat);
    const { back, image } = role.kept ?? NOTHING_KEPT;
    if (cursor) callHandoutSent({ role: role.identifier, kept: { back, image } }, false, cursor.peerId);
  }

  /** Takes a back that came in: its player from a game master, or a game master who has lost it from its player. */
  private takeBack(identifier: string, kept: HandoutKept | null, from: string): void {
    const sender = PeerCursor.findByPeerId(from);
    if (!kept || !sender) return;
    const role = this.objectStore.get(identifier);
    if (mayHandBack(sender)) {
      if (role instanceof HandoutRole && isMine(role)) this.hold(role, kept, false);
      else this.early.set(identifier, { kept, from });
    } else if (role instanceof HandoutRole && this.isMaster() && !role.kept && role.seat === sender.userId) {
      this.hold(role, kept, true);
    }
  }

  private takeWhole(identifier: string, kept: HandoutKept | null, from: string): void {
    const role = this.objectStore.get(identifier);
    if (!kept || !(role instanceof HandoutRole) || !this.isMaster()) return;
    if (PeerCursor.findByPeerId(from)?.isGameMaster) this.hold(role, kept, true);
  }

  /** Hands a seat what it may know and asks for: all of it to a game master, and to anybody else their own backs. */
  private answer(from: string): void {
    const asker = PeerCursor.findByPeerId(from);
    if (!asker || asker === PeerCursor.myCursor) return;
    for (const role of HandoutRole.all()) {
      const { kept } = role;
      if (!kept) continue;
      if (asker.isGameMaster && this.isMaster()) callHandoutSent({ role: role.identifier, kept }, true, from);
      else if (
        (asker.isGameMaster && isMine(role)) ||
        (this.isMaster() && role.isDealt && role.seat === asker.userId)
      ) {
        callHandoutSent({ role: role.identifier, kept: { back: kept.back, image: kept.image } }, false, from);
      }
    }
  }

  /** Brings back what this seat may know of the roles and does not hold: from this browser, else from the others. */
  private catchUp(roles: readonly HandoutRole[]): void {
    const isMaster = this.permission.isGameMaster();
    let isMissing = false;
    for (const role of roles) {
      if (!isMaster && !isMine(role)) {
        role.kept = null;
        continue;
      }
      const early = this.early.get(role.identifier);
      if (early && !isMaster && mayHandBack(PeerCursor.findByPeerId(early.from))) {
        this.early.delete(role.identifier);
        this.hold(role, early.kept, false);
      }
      const held = this.held.get(role.identifier);
      if (role.kept) {
        if (isMaster && !held) this.hold(role, role.kept, true);
      } else if (held && (held.isWhole || !isMaster)) {
        this.hold(
          role,
          isMaster ? held.kept : { ...NOTHING_KEPT, back: held.kept.back, image: held.kept.image },
          held.isWhole
        );
      } else if (isMaster || role.hasBack) isMissing = true;
    }
    if (isMissing && this.isRead) this.askForMissing(isMaster);
  }

  private askForMissing(isMaster: boolean): void {
    const players = isMaster ? this.roles().flatMap(({ seat }) => PeerCursor.findByUserId(seat) ?? []) : [];
    for (const cursor of new Set([...otherMasters(), ...players])) {
      const once = `${cursor.peerId} ${isMaster}`;
      if (cursor === PeerCursor.myCursor || this.asked.has(once)) continue;
      this.asked.add(once);
      callHandoutAsked(cursor.peerId);
    }
  }

  private hold(role: HandoutRole, kept: HandoutKept, isWhole: boolean): void {
    role.kept = kept;
    const held = { id: role.identifier, at: Date.now(), kept, isWhole };
    this.held.set(held.id, held);
    void this.store.put(held);
    this.objectChange.notifyChanged(role.identifier);
  }

  private async readHeld(): Promise<void> {
    const listed = (await this.store.list()) ?? [];
    for (const one of listed) {
      if (Date.now() - one.at > KEPT_FOR_MS) void this.store.remove(one.id);
      else if (!this.held.has(one.id)) this.held.set(one.id, one);
    }
    this.isRead = true;
    this.catchUp(HandoutRole.all());
  }

  private followSeats(): void {
    this.objectChange.networkVersion();
    this.objectChange.trackMyCursor();
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    for (const cursor of PeerCursor.linkedCursors()) this.objectChange.versionOf(cursor.identifier)();
  }
}

function isMine(role: HandoutRole): boolean {
  return role.isDealt && role.seat === PeerCursor.myUserId;
}

/** Whether a back is taken from a seat: a game master's, or the reader's own other screen, which holds it already. */
function mayHandBack(sender: PeerCursor | null): boolean {
  return sender !== null && (sender.isGameMaster || sender.userId === PeerCursor.myUserId);
}

/** The game masters here but this seat. */
function otherMasters(): PeerCursor[] {
  return PeerCursor.linkedCursors().filter((cursor) => cursor.isGameMaster && cursor !== PeerCursor.myCursor);
}
