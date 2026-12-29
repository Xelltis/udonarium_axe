import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { HandoutService } from '@axe/application/handout/handout.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import {
  callHandheldAnswer,
  callHandoutSent,
  handheldHello$,
  type HandheldHelloEvent,
} from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { generateUuid } from '@axe/core/util/uuid';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  CODE_LASTS_MS,
  type HandheldRecord,
  judgeHandheld,
  readRecords,
  recordsStanding,
} from '@axe/domain/handheld/handheld-desk';
import { buildHandheldLink } from '@axe/domain/handheld/handheld-link';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** A seat dealt out to somebody with a phone alone, and whether they are here. */
export interface DealtSeat {
  readonly code: string;
  readonly name: string;
  readonly pieces: readonly string[];
  /** Whether a phone has read the code. */
  readonly isTaken: boolean;
  readonly isHere: boolean;
}

/**
 * Hands out the codes that phones are let in by, and minds the phones that came by them: the second screen of whoever
 * sits here, or a seat of its own for somebody at a table that has one large screen between them.
 *
 * What a phone is let in to is what the user it stands for may see anyway. A code lets in one phone, once.
 */
@Injectable({ providedIn: 'root' })
export class HandheldDeskService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly handouts = inject(HandoutService);

  private readonly records = signal<readonly HandheldRecord[]>(readKept());
  /** The phones here now, by the peer each is, with the code it came by. */
  private readonly here = signal<ReadonlyMap<string, string>>(new Map());
  private readonly isShownHere = signal(false);

  private readonly screens = computed(() => this.phonesOf('screen'));
  /** Whether the reader holds a phone beside this screen. */
  readonly isInHand = computed(() => this.screens().length > 0);
  /** The seats dealt out from here, in the order they were. */
  readonly dealt = computed<readonly DealtSeat[]>(() => {
    const here = new Set(this.here().values());
    return this.records()
      .filter(({ way }) => way === 'seat')
      .map(({ code, name, pieces, pass }) => ({ code, name, pieces, isTaken: pass !== '', isHere: here.has(code) }));
  });
  /**
   * Whether this screen keeps to itself what is somebody's alone, as the cards in a hand and the back of a handout: while
   * the reader holds a phone, or somebody dealt a seat does, others are likely looking at this screen with them.
   */
  readonly keepsQuiet = computed(() => this.isOnPhones() && !this.isShownHere());
  /** Whether it is shown here after all, as the reader chose, though somebody reads it on a phone. */
  readonly isShownDespite = computed(() => this.isOnPhones() && this.isShownHere());
  private readonly isOnPhones = computed(() => this.isInHand() || this.dealt().some(({ isHere }) => isHere));

  constructor() {
    const destroyRef = inject(DestroyRef);
    handheldHello$.subscribe((hello) => this.receive(hello), destroyRef);
    this.objectChange.peerDisconnect$.subscribe(({ peerId }) => this.leave(peerId), destroyRef);
    effect(() => {
      const phones = this.screens().join(',');
      this.objectChange.trackMyCursor();
      const cursor = PeerCursor.myCursor;
      if (cursor && cursor.handheld !== phones) untracked(() => (cursor.handheld = phones));
    });
    effect(() => {
      const phones = this.screens();
      if (phones.length < 1) return;
      const kept = this.handouts.mine().flatMap((role) => {
        const held = this.handouts.keptOf(role);
        return held ? [{ role: role.identifier, kept: { back: held.back, image: held.image } }] : [];
      });
      untracked(() => {
        for (const phone of phones) for (const back of kept) callHandoutSent(back, false, phone);
      });
    });
  }

  /** The link a phone becomes the reader's second screen by, each time another. */
  linkForScreen(): string {
    return this.link({ way: 'screen', name: '', pieces: [] });
  }

  /** The link somebody comes in by with a phone alone, under a name and with the pieces that are to be theirs. */
  linkForSeat(name: string, pieces: readonly string[]): string {
    return this.link({ way: 'seat', name, pieces });
  }

  /** How long a code nobody has read lets somebody in, in minutes. */
  readonly codeMinutes = CODE_LASTS_MS / 60_000;

  /** Lets go of the reader's own phones: each is told, and its code is good no more. */
  putDown(): void {
    for (const phone of this.screens()) callHandheldAnswer({ isLetIn: false, reason: 'letGo' }, phone);
    for (const { code, way } of this.records()) if (way === 'screen') Network.askHandheld(code, way, false);
    this.keep(this.records().filter(({ way }) => way !== 'screen'));
    this.here.update(
      (here) => new Map([...here].filter(([, code]) => this.records().some((one) => one.code === code)))
    );
  }

  /** Shows on this screen what is somebody's alone after all, or keeps it off again. */
  showHere(isShown: boolean): void {
    this.isShownHere.set(isShown);
  }

  private link(seat: Pick<HandheldRecord, 'way' | 'name' | 'pieces'>): string {
    const room = Network.peerContext;
    if (!room?.isRoom) return '';
    const code = generateUuid().replaceAll('-', '').slice(0, 16);
    // A link for the same that nobody has read is of no more use, as its code is no longer on the screen.
    const others = this.records().filter((one) => one.pass || one.way !== seat.way || one.name !== seat.name);
    for (const one of this.records()) if (!others.includes(one)) Network.askHandheld(one.code, one.way, false);
    Network.askHandheld(code, seat.way, true);
    this.keep([...others, { ...seat, code, madeAt: Date.now(), pass: '', userId: '' }]);
    return buildHandheldLink(location.href, {
      roomId: room.roomId,
      roomName: room.roomName,
      roomKey: Network.roomKey ?? '',
      password: room.password,
      from: PeerCursor.myUserId,
      code,
      way: seat.way,
      name: seat.name,
    });
  }

  private receive({ code, pass, userId, from }: HandheldHelloEvent): void {
    const verdict = judgeHandheld(this.records(), { code, pass }, Date.now());
    if (!verdict.isLetIn) {
      callHandheldAnswer({ isLetIn: false, reason: verdict.reason }, from);
      return;
    }
    const { record } = verdict;
    if (record.way === 'seat' && userId) this.handOver(record, userId);
    this.keep(verdict.records.map((one) => (one.code === code ? { ...one, userId } : one)));
    this.here.update((here) => new Map(here).set(from, code));
    callHandheldAnswer({ isLetIn: true, reason: '' }, from);
  }

  /** Gives the pieces of a seat to whoever came in by it, and again where they come back under another user id. */
  private handOver({ pieces, userId: before }: HandheldRecord, userId: string): void {
    if (before === userId) return;
    for (const identifier of pieces) {
      const piece = this.objectStore.get(identifier);
      if (piece instanceof GameCharacter && (!before || piece.owner === before)) piece.owner = userId;
    }
  }

  private leave(peerId: string): void {
    if (!this.here().has(peerId)) return;
    this.here.update((here) => new Map([...here].filter(([one]) => one !== peerId)));
  }

  private phonesOf(way: HandheldRecord['way']): string[] {
    const codes = new Set(this.records().flatMap((record) => (record.way === way ? [record.code] : [])));
    return [...this.here()].flatMap(([peerId, code]) => (codes.has(code) ? [peerId] : []));
  }

  private keep(records: readonly HandheldRecord[]): void {
    this.records.set(recordsStanding(records, Date.now()));
    writeLocal(STORAGE_KEYS.handheldCodes, JSON.stringify(this.records()));
  }
}

function readKept(): HandheldRecord[] {
  try {
    return recordsStanding(readRecords(JSON.parse(readLocal(STORAGE_KEYS.handheldCodes) ?? '[]')), Date.now());
  } catch {
    return [];
  }
}
