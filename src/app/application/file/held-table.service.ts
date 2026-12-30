import { DestroyRef, inject, Injectable } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { roomReplaced$ } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { Playlist } from '@axe/domain/media/playlist';
import { thingsOfRoom } from '@axe/domain/peer/room';

/** Where a table held on this page came from: a room opened on it, from a save or this browser's own, or a room the seat was in. */
export type TableOrigin = 'file' | 'room';

/**
 * Knows whether the table on this page came from elsewhere, and what of it did: a room opened on it
 * outside any room, or one the seat was in before. Somebody else's room is not to have it: were it the
 * same table, as the one everybody played on last time is, each thing on it would stand there twice.
 *
 * What the seat makes of its own meanwhile, outside any room, is told from it, and is the seat's to
 * bring along.
 */
@Injectable({ providedIn: 'root' })
export class HeldTableService {
  private readonly objectStore = inject(ObjectStore);

  private fromFile = false;
  /** The room the table was last in, or empty where it has been in none since a room was opened on it. */
  private roomId = '';
  /** What came from elsewhere, by identifier, or null while the seat is still where it all came from. */
  private came: ReadonlySet<string> | null = null;
  /** What of the table the reader picked to go along, by identifier, and into which room. */
  private along: { readonly roomId: string; readonly identifiers: ReadonlySet<string> } | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    roomReplaced$.subscribe(() => this.noteOpened(), destroyRef);
    inject(ObjectChangeService).networkOpen$.subscribe(() => this.noteMoved(), destroyRef);
  }

  /** Where the table came from, as the seat goes into a room: nowhere for one of the page's own, nor for one of that very room. */
  originFor(roomId: string): TableOrigin | null {
    if (this.fromFile) return 'file';
    return this.roomId !== '' && this.roomId !== roomId ? 'room' : null;
  }

  /** Has what the reader picked of the table go along into a room, and into that one alone; none where nothing was picked. */
  takeAlong(roomId: string, identifiers: Iterable<string>): void {
    this.along = { roomId, identifiers: new Set(identifiers) };
  }

  /** The things that came from elsewhere and go along into a room, as the reader picked them. */
  alongInto(roomId: string): GameObject[] {
    const picked = this.along?.roomId === roomId ? this.along.identifiers : null;
    return picked ? this.things().filter(({ identifier }) => picked.has(identifier)) : [];
  }

  /** Counts the table as the page's own from now on, as one put away by other means. */
  takeAsOwn(): void {
    this.fromFile = false;
    this.roomId = '';
    this.came = null;
    this.along = null;
  }

  /** The things that came from elsewhere, each that stands on another of them left out, as it goes with that one. */
  things(): GameObject[] {
    const came = this.came;
    // The chat and the playlists of a save are read after its table, so with one opened they are its own whatever they are named.
    const readAfter = (thing: GameObject): boolean =>
      this.fromFile && (thing instanceof ChatTab || thing instanceof Playlist);
    const things = this.tableThings().filter(
      (thing) => came === null || came.has(thing.identifier) || readAfter(thing)
    );
    const all = new Set(things);
    return things.filter((thing) => {
      for (let under = parentOf(thing); under; under = parentOf(under)) if (all.has(under)) return false;
      return true;
    });
  }

  /** Whether an object is a thing of a table, or sits under one: not one of the page's fixtures, which every page has. */
  isOnTable(object: GameObject): boolean {
    const things = new Set(this.tableThings());
    for (let at: GameObject | null = object; at; at = parentOf(at)) if (things.has(at)) return true;
    return false;
  }

  /** All that makes up a table: the things of a room, its chat but for the tab of notices each page has, and its playlists. */
  private tableThings(): GameObject[] {
    return [
      ...thingsOfRoom(),
      ...this.objectStore.getObjects(ChatTab).filter((tab) => !tab.isSystemTab),
      ...this.objectStore.getObjects(Playlist).filter((playlist) => !playlist.isDefault),
    ];
  }

  /**
   * Hears that a room was opened over the table. In a room, it is the room's from then on. Outside any,
   * all there is once it is read in came with it.
   */
  private noteOpened(): void {
    if (isNetworkIsolated() || Network.peerContext?.isRoom) return;
    this.takeAsOwn();
    this.fromFile = true;
    queueMicrotask(() => {
      if (this.fromFile) this.came = this.held();
    });
  }

  /** Hears that the network opened: into a room, whose the table is from then on, or outside any, with what was in the room left on the page. */
  private noteMoved(): void {
    const self = Network.peerContext;
    if (self?.isRoom) {
      this.takeAsOwn();
      this.roomId = self.roomId;
    } else if (this.roomId !== '' && this.came === null) {
      this.came = this.held();
    }
  }

  private held(): ReadonlySet<string> {
    return new Set(this.objectStore.getObjects<GameObject>().map((object) => object.identifier));
  }
}

function parentOf(object: GameObject): GameObject | null {
  return object instanceof ObjectNode ? object.parent : null;
}
