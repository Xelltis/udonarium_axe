import { DestroyRef, inject, Injectable } from '@angular/core';
import { RoomSnapshotService } from '@axe/application/file/room-snapshot.service';
import { HandheldSeatService } from '@axe/application/handheld/handheld-seat.service';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { ObjectStore } from '@axe/core/sync/object-store';
import { SNAPSHOT_BUSY_RETRY_MS, snapshotDelays } from '@axe/features/room-archive/room-snapshot-schedule';

const IDLE_CALLBACK_TIMEOUT_MS = 10_000;

@Injectable({ providedIn: 'root' })
export class RoomArchiveEventHandlerService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly roomSnapshot = inject(RoomSnapshotService);
  private readonly pointerDevice = inject(PointerDeviceService);
  private readonly objectStore = inject(ObjectStore);

  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private maxTimer: ReturnType<typeof setTimeout> | null = null;
  private isDirty = false;
  /**
   * The save waiting for the room to go quiet: when it is due, the wait after the last change, and
   * when its timer fires, which may be before it is due, to wait on for what is left.
   */
  private quiet: { dueAt: number; firesAt: number } | null = null;

  /**
   * Watches the room for changes. A change to something not in the room, as what a save is written
   * with, is none: counted, each snapshot would ask for the next. Any kind of object in the room counts,
   * so every change is heard and asked whether its object is in the room.
   *
   * A phone in hand watches nothing: the large screen beside it keeps the copies, and a phone has little room for them.
   */
  constructor() {
    if (inject(HandheldSeatService).isActive()) return;
    this.objectChange.objectChanged$.subscribe((event) => {
      if (this.objectStore.get(event.identifier)) this.markDirty();
    }, this.destroyRef);
    this.objectChange.objectAdded$.subscribe(() => this.markDirty(), this.destroyRef);
    this.objectChange.objectRemoved$.subscribe(() => this.markDirty(), this.destroyRef);
    this.destroyRef.onDestroy(() => this.clearTimers());
  }

  /**
   * Takes a snapshot of the room in this browser, when anything has changed since the last one.
   *
   * Nothing is taken while keeping is turned off or for a role that may not edit the table. While a
   * restore is under way or a piece is being dragged it tries again a few seconds later; otherwise
   * it waits for the browser to have a quiet moment first. A snapshot already being taken, however it
   * was asked for, is waited for before and after that moment, so that one asked for before the page
   * reloads is whole; what it took leaves nothing more to take. Nothing is taken while a replay's
   * board is on the table, cut off from the room: what changes on it is not the table, and a save
   * still due is taken once the table is back.
   */
  async flush(): Promise<void> {
    this.clearTimers();
    if (isNetworkIsolated()) {
      if (this.isDirty) this.retryLater();
      return;
    }
    await this.roomSnapshot.whenCaptured();
    if (!this.isDirty) return;
    if (!this.roomSnapshot.isKeeping()) return;
    if (!this.rolePermission.canEditTabletop()) return;
    if (this.roomSnapshot.isRestoring() || this.isBusy()) {
      this.retryLater();
      return;
    }
    await this.whenIdle();
    await this.roomSnapshot.whenCaptured();
    if (!this.isDirty) return;
    if (this.roomSnapshot.isRestoring() || this.isBusy()) {
      this.retryLater();
      return;
    }
    this.isDirty = false;
    await this.roomSnapshot.capture({ background: true });
  }

  private isBusy(): boolean {
    return this.pointerDevice.isDragging;
  }

  private whenIdle(): Promise<void> {
    const idleCallback = globalThis.requestIdleCallback;
    if (typeof idleCallback !== 'function') return Promise.resolve();
    return new Promise<void>((resolve) => idleCallback(() => resolve(), { timeout: IDLE_CALLBACK_TIMEOUT_MS }));
  }

  private retryLater(): void {
    this.isDirty = true;
    this.clearTimers();
    this.idleTimer = setTimeout(() => void this.flush(), SNAPSHOT_BUSY_RETRY_MS);
  }

  /**
   * Has the room saved once it has gone unchanged for a while from now, and at the latest a longer
   * while after the first change it was not saved for. A run of changes, as a room loaded makes, moves
   * when the save is due without setting its timer again for each.
   */
  private markDirty(): void {
    if (!this.roomSnapshot.isKeeping() || isNetworkIsolated()) return;
    const { idle, max } = snapshotDelays(this.roomSnapshot.lastCaptureMs());
    const dueAt = Date.now() + idle;
    if (this.quiet) {
      this.quiet.dueAt = dueAt;
      if (dueAt < this.quiet.firesAt) this.flushOnceQuietAt(dueAt);
      return;
    }
    if (!this.roomSnapshot.isSupported) return;
    this.isDirty = true;
    this.quiet = { dueAt, firesAt: dueAt };
    this.flushOnceQuietAt(dueAt);
    if (this.maxTimer === null) this.maxTimer = setTimeout(() => void this.flush(), max);
  }

  /** Sets the timer of the save waiting for quiet to fire at a time, to save then if it is due, or to wait on. */
  private flushOnceQuietAt(at: number): void {
    if (this.idleTimer !== null) clearTimeout(this.idleTimer);
    this.quiet!.firesAt = at;
    this.idleTimer = setTimeout(() => {
      const dueAt = this.quiet?.dueAt ?? 0;
      if (dueAt > Date.now()) this.flushOnceQuietAt(dueAt);
      else void this.flush();
    }, at - Date.now());
  }

  private clearTimers(): void {
    if (this.idleTimer !== null) clearTimeout(this.idleTimer);
    if (this.maxTimer !== null) clearTimeout(this.maxTimer);
    this.idleTimer = null;
    this.maxTimer = null;
    this.quiet = null;
  }
}
