import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { readRunClaim, writeRunClaim } from '@axe/domain/adventure/run-records';
import { runSeatOf } from '@axe/domain/adventure/run-seat';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { canRoleEdit } from '@axe/domain/peer/peer-role';

/** How long a seat waits after saying it runs the adventure, for one that said so at the same moment to be heard. */
export const CLAIM_MS = 700;

/** What a seat goes by on an adventure it runs. */
export function seatIdOf(cursor: Pick<PeerCursor, 'peerId' | 'identifier'>): string {
  return cursor.peerId || cursor.identifier;
}

/** The seat anything of an adventure is asked of, or null where that is this one or nobody has said that they run it. */
export function seatToAsk(run: DungeonRun): string | null {
  const seat = readRunClaim(run.claim)?.seat;
  const mine = PeerCursor.myCursor && seatIdOf(PeerCursor.myCursor);
  return !seat || seat === mine ? null : seat;
}

/**
 * Which seat runs the adventure the room is on, so that everything in it that happens by itself happens
 * once. A seat says so on the adventure itself before it does anything, and waits a moment to see that
 * no other has; as the seat that runs it leaves, the next one takes it up.
 */
@Injectable({ providedIn: 'root' })
export class AdventureSeatService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly isSure = signal(false);
  private timer: ReturnType<typeof setTimeout> | null = null;

  /** Whether this seat runs the adventure now, and has been sure of it for long enough to act. */
  readonly runs = this.isSure.asReadonly();

  private readonly picked = computed(() => {
    this.objectChange.networkVersion();
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    this.objectChange.collectionOf(DungeonRun.aliasName)();
    const run = DungeonRun.current();
    if (!run) return null;
    this.objectChange.versionOf(run.identifier)();
    const seats = PeerCursor.linkedCursors().map((cursor) => {
      this.objectChange.versionOf(cursor.identifier)();
      return {
        id: seatIdOf(cursor),
        userId: cursor.userId,
        isGameMaster: cursor.isGameMaster,
        isAble: canRoleEdit(cursor.role) && cursor.adventureProtocol === '1',
      };
    });
    return {
      run: run.identifier,
      seat: runSeatOf(seats, { claim: readRunClaim(run.claim), startedBy: run.startedBy }),
    };
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopWaiting());
    effect(() => {
      this.picked();
      untracked(() => this.look());
    });
  }

  /** Has this seat run an adventure it has just begun, with nobody to wait for. */
  claim(run: DungeonRun): void {
    const mine = PeerCursor.myCursor;
    if (!mine) return;
    run.claim = writeRunClaim({ seat: seatIdOf(mine), count: (readRunClaim(run.claim)?.count ?? 0) + 1 });
  }

  private look(): void {
    const run = DungeonRun.current();
    const mine = PeerCursor.myCursor;
    if (!run || !mine || this.picked()?.seat !== seatIdOf(mine)) {
      this.stopWaiting();
      this.isSure.set(false);
      return;
    }
    if (this.isSure() || this.timer !== null) return;
    const isMine = readRunClaim(run.claim)?.seat === seatIdOf(mine);
    if (isMine) {
      this.isSure.set(true);
      return;
    }
    this.claim(run);
    this.timer = setTimeout(() => {
      this.timer = null;
      const now = DungeonRun.current();
      this.isSure.set(now !== null && readRunClaim(now.claim)?.seat === seatIdOf(mine));
      this.look();
    }, CLAIM_MS);
  }

  private stopWaiting(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
