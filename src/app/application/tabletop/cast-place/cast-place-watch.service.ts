import { DestroyRef, inject, Injectable } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { CastNoticeService } from '@axe/application/tabletop/cast-place/cast-notice.service';
import {
  CastPlaceKeeperService,
  type CastPlaceRecord,
} from '@axe/application/tabletop/cast-place/cast-place-keeper.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { TransientPlacementService } from '@axe/application/tabletop/transient-placement.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { canRoleEdit } from '@axe/domain/peer/peer-role';
import { castKeeperOf } from '@axe/domain/tabletop/cast-place/bench-standing';
import { castPlaceOf, isBench } from '@axe/domain/tabletop/cast-place/cast-place';
import { boardStandsOn, GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { benchIdOf } from '@axe/domain/tabletop/tabletop-object';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';

/** How long after a change of this seat's own a place is put in order, once nothing more is changed. */
const OWN_MS = 120;
/** How long after a change of another seat's the one seat that sees to them puts a place in order. */
const OTHERS_MS = 800;
/** How long the room has to have been still before what is said to wait on a bench and does not is let off it. */
const STRAYS_MS = 10_000;

/** What of a piece says which bench it waits on and how it stands there, and which bench that is. */
interface BenchMark {
  readonly bench: string;
  readonly mark: string;
}

/**
 * Watches the places for characters and those on them, and has them put in order
 * (`CastPlaceKeeperService`) as they change: a piece put away, taken out, copied, resized or mounted on a
 * bench, and a place moved, turned or sized.
 *
 * What this seat changed it sees to itself, at once. What another seat changed that seat sees to, and the
 * one seat `castKeeperOf` names looks it over once it is done, as the other may not be let move every
 * piece. A piece carried about a bench is left alone until it is put down, where it is settled
 * (`CastPlaceService.settle`).
 */
@Injectable({ providedIn: 'root' })
export class CastPlaceWatchService {
  private readonly objectStore = inject(ObjectStore);
  private readonly keeper = inject(CastPlaceKeeperService);
  private readonly transient = inject(TransientPlacementService);
  private readonly notice = inject(CastNoticeService);
  private readonly history = inject(TableHistoryService);

  private readonly records = new Map<string, CastPlaceRecord>();
  private readonly marks = new Map<string, BenchMark>();
  /** The places to put in order for what this seat changed, and for what others did. */
  private own = new Set<string>();
  private others = new Set<string>();

  private ownTimer: ReturnType<typeof setTimeout> | null = null;
  private othersTimer: ReturnType<typeof setTimeout> | null = null;
  private straysTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    const objectChange = inject(ObjectChangeService);
    const destroyRef = inject(DestroyRef);
    for (const piece of this.objectStore.getObjects<GameCharacter>(GameCharacter)) this.markOf(piece.identifier);
    this.lookOver();
    objectChange.objectChanged$.subscribe((event) => this.heard(event, event.isSendFromSelf), destroyRef);
    objectChange.objectRemoved$.subscribe((event) => this.heard(event, false), destroyRef);
    destroyRef.onDestroy(() => {
      for (const timer of [this.ownTimer, this.othersTimer, this.straysTimer]) if (timer !== null) clearTimeout(timer);
    });
    this.waitForOthers();
  }

  private heard(event: { identifier: string; aliasName: string }, own: boolean): void {
    switch (event.aliasName) {
      case GameCharacter.aliasName:
        this.pieceChanged(event.identifier, own);
        break;
      case WhiteBoard.aliasName:
        if (this.placeAt(event.identifier) || this.records.has(event.identifier)) this.disturb(event.identifier, own);
        break;
      case GameTable.aliasName:
      case TableSelecter.aliasName:
        this.waitForOthers();
        break;
    }
  }

  /**
   * A piece another seat has, seen for the first time, as the room is handed over to this seat, stands
   * where that seat left it.
   */
  private pieceChanged(identifier: string, own: boolean): void {
    const before = this.marks.get(identifier);
    const now = this.markOf(identifier);
    if (now.mark !== before?.mark && (before || own)) {
      for (const bench of new Set([before?.bench, now.bench])) if (bench) this.disturb(bench, own);
    }
    this.waitForOthers();
  }

  private markOf(identifier: string): BenchMark {
    const piece = this.objectStore.get(identifier);
    if (!(piece instanceof GameCharacter)) {
      this.marks.delete(identifier);
      return { bench: '', mark: '' };
    }
    const bench = piece.isSetOut ? benchIdOf(piece) : '';
    const mark = bench ? [bench, piece.location.name, piece.size, piece.ridingOn, piece.grabbedBy].join('|') : '';
    const now = { bench, mark };
    this.marks.set(identifier, now);
    return now;
  }

  private disturb(place: string, own: boolean): void {
    (own ? this.own : this.others).add(place);
    if (own) this.waitForOwn();
    this.waitForOthers();
  }

  private waitForOwn(): void {
    if (this.ownTimer !== null) clearTimeout(this.ownTimer);
    this.ownTimer = setTimeout(() => {
      this.ownTimer = null;
      this.putOwnInOrder();
    }, OWN_MS);
  }

  private waitForOthers(): void {
    if (this.othersTimer !== null) clearTimeout(this.othersTimer);
    if (this.straysTimer !== null) clearTimeout(this.straysTimer);
    this.othersTimer = setTimeout(() => {
      this.othersTimer = null;
      this.putOthersInOrder();
    }, OTHERS_MS);
    this.straysTimer = setTimeout(() => {
      this.straysTimer = null;
      if (this.seesToOthers()) this.inOrder(() => this.keeper.clearStrays());
    }, STRAYS_MS);
  }

  /** Puts in order what this seat changed; a place it still holds waits until it is let go of. */
  private putOwnInOrder(): void {
    const places = this.own;
    this.own = new Set();
    this.inOrder(() => {
      for (const identifier of places) {
        if (this.isHeld(identifier)) this.own.add(identifier);
        else this.tend(identifier);
      }
    });
    if (this.own.size > 0) this.waitForOwn();
  }

  private putOthersInOrder(): void {
    const places = this.others;
    this.others = new Set();
    if (this.seesToOthers()) {
      this.inOrder(() => {
        this.keeper.takeInFromOlder();
        for (const identifier of places) if (!this.isHeld(identifier)) this.tend(identifier);
      });
    }
    this.lookOver();
  }

  /** Runs work that puts places in order, saying nothing of who it moved, as part of what it comes of. */
  private inOrder(work: () => void): void {
    this.history.tidy(() => this.notice.quietly(work));
  }

  private tend(identifier: string): void {
    const place = this.placeAt(identifier);
    if (!place) {
      this.records.delete(identifier);
      return;
    }
    this.keeper.keep(place, this.records.get(identifier));
    this.records.set(identifier, this.keeper.record(place));
  }

  /** Takes down what every place and those on it are like now, but for one this seat is still to put in order. */
  private lookOver(): void {
    const places = this.places();
    const kept = new Set(places.map((place) => place.identifier));
    for (const identifier of this.records.keys()) if (!kept.has(identifier)) this.records.delete(identifier);
    for (const place of places) {
      if (this.own.has(place.identifier) || this.isHeld(place.identifier)) continue;
      this.records.set(place.identifier, this.keeper.record(place));
    }
  }

  /**
   * Every bench in the room, and the stages standing on the table in view (`boardStandsOn`), as the pieces
   * stand on that one alone.
   */
  private places(): WhiteBoard[] {
    const table = TableSelecter.instance.viewTable;
    return this.objectStore
      .getObjects<WhiteBoard>(WhiteBoard)
      .filter((board) => castPlaceOf(board) !== null && (isBench(board) || boardStandsOn(board, table)));
  }

  private placeAt(identifier: string): WhiteBoard | null {
    const board = this.objectStore.get(identifier);
    return board instanceof WhiteBoard && this.places().includes(board) ? board : null;
  }

  /** Whether this seat is carrying a place or a piece waiting on it, or still to write where it put it down. */
  private isHeld(place: string): boolean {
    for (const identifier of this.transient.placed().keys()) {
      if (identifier === place || this.marks.get(identifier)?.bench === place) return true;
    }
    return false;
  }

  /** Whether this is the seat that looks over what the others changed. */
  private seesToOthers(): boolean {
    const seats = PeerCursor.linkedCursors().map((cursor) => ({
      peerId: cursor.peerId,
      gameMaster: cursor.isGameMaster,
      edits: canRoleEdit(cursor.role),
    }));
    return PeerCursor.myCursor !== null && castKeeperOf(seats) === PeerCursor.myCursor?.peerId;
  }
}
