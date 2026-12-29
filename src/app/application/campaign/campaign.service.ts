import { computed, inject, Injectable, signal } from '@angular/core';
import { type CampaignRoom, packCampaign, readCampaign } from '@axe/application/campaign/campaign-archive';
import { ActiveChatTabService } from '@axe/application/chat/active-chat-tab.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { RoomSnapshotService } from '@axe/application/file/room-snapshot.service';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ReplayLibraryService } from '@axe/application/replay/replay-library.service';
import { ReplayRecorderService } from '@axe/application/replay/replay-recorder.service';
import { Logger } from '@axe/core/logging/logger';
import { Network } from '@axe/core/network/network';
import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { CAMPAIGN_DATABASE, CAMPAIGN_ROOM_DATABASE } from '@axe/core/storage/app-database-names';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { KeptDocuments } from '@axe/core/storage/kept-documents';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { keepStoragePersistent, storageRoom } from '@axe/core/storage/persistent-storage';
import { ShelfStore } from '@axe/core/storage/shelf-store';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';
import { ObjectStore } from '@axe/core/sync/object-store';
import { downloadBlob } from '@axe/core/util/download-blob';
import { generateUuid } from '@axe/core/util/uuid';
import {
  type CampaignBook,
  type CampaignDraft,
  type CampaignNote,
  type CampaignSession,
  campaignToHandRound,
  lastSessionOf,
  newCampaignBook,
  withNote,
  withoutNote,
  withoutSession,
  withSessionChanged,
  withSessionClosed,
} from '@axe/domain/campaign/campaign-book';
import { draftRecap, type RecapDraft } from '@axe/domain/campaign/recap-draft';
import { type PieceSheet, sheetOf } from '@axe/domain/campaign/sheet-growth';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';

/** How long ago a recording may have begun and still be the one of the session being closed. */
const SAME_SESSION_MS = 18 * 60 * 60 * 1000;
/** The room left alone in the browser beside what a session takes, for the room's own saves to go on. */
const SPARE_BYTES = 30 * 1024 * 1024;

/** What is known of the session as it is about to be closed. */
export interface SessionAtHand {
  readonly playedAt: number;
  readonly members: readonly string[];
  /** What its recording says; null where nothing was recorded. */
  readonly recap: RecapDraft | null;
}

/** Why a session was not closed: the browser has no room for it, or keeps nothing, or a replay stands on the table. */
export type CloseProblem = 'noSpace' | 'unusable' | 'replay';

/**
 * The books this browser keeps of campaigns, each the record of one: its sessions with the room each was closed on, and
 * who and what was met. A book is its keeper's alone. None of it is the room's, and nothing of it is told to anybody
 * until a recap is said aloud or a book is written out to be handed round.
 */
@Injectable({ providedIn: 'root' })
export class CampaignService {
  private readonly store = new KeptDocuments<CampaignBook>(CAMPAIGN_DATABASE, 'Campaign');
  private readonly rooms = new ShelfStore(CAMPAIGN_ROOM_DATABASE, 'Campaign room');
  private readonly saves = inject(SaveDataService);
  private readonly snapshots = inject(RoomSnapshotService);
  private readonly archiver = inject(FileArchiver);
  private readonly recorder = inject(ReplayRecorderService);
  private readonly recordings = inject(ReplayLibraryService);
  private readonly permission = inject(RolePermissionService);
  private readonly chat = inject(ChatMessageService);
  private readonly activeTab = inject(ActiveChatTabService);
  private readonly objectStore = inject(ObjectStore);

  private readonly kept = signal<readonly CampaignBook[]>([]);
  private readonly opened = signal(readLocal(STORAGE_KEYS.campaignOpen) ?? '');

  /** Whether the browser lets anything be kept; null until the books were first read. */
  readonly isUsable = signal<boolean | null>(null);
  /** The books, the one last opened first. */
  readonly books = computed(() => [...this.kept()].sort((a, b) => b.openedAt - a.openedAt));
  /** The book standing open, or null where none is. */
  readonly book = computed(() => this.kept().find(({ id }) => id === this.opened()) ?? null);

  /** Reads the books afresh, as another page may have written in them. */
  async load(): Promise<void> {
    const listed = await this.store.list();
    this.isUsable.set(listed !== null);
    if (listed) this.kept.set(listed);
  }

  async create(name: string): Promise<boolean> {
    const book = newCampaignBook(generateUuid(), name.trim(), Date.now());
    if (!book.name || !(await this.store.put(book))) return false;
    void keepStoragePersistent();
    await this.load();
    this.turnTo(book.id);
    return true;
  }

  async open(book: CampaignBook): Promise<void> {
    this.turnTo(book.id);
    await this.change(book.id, (kept) => ({ ...kept, openedAt: Date.now() }));
  }

  /** Puts the open book away, back among the others. */
  close(): void {
    this.turnTo('');
  }

  rename(book: CampaignBook, name: string): Promise<boolean> {
    const told = name.trim();
    return told ? this.change(book.id, (kept) => ({ ...kept, name: told })) : Promise.resolve(false);
  }

  /** Throws a book away for good, with every room it keeps. */
  async remove(book: CampaignBook): Promise<void> {
    if (!(await this.store.remove(book.id))) return;
    await this.letGoOf(book.sessions);
    if (this.opened() === book.id) this.turnTo('');
    await this.load();
  }

  /** Writes what is said of the session being played, before it is closed. */
  jot(book: CampaignBook, to: Partial<CampaignDraft>): Promise<boolean> {
    return this.change(book.id, (kept) => ({ ...kept, now: { ...kept.now, ...to } }));
  }

  /** What the room and its recording say of the session at hand, for the reader to go on from as they close it. */
  async atHand(book: CampaignBook, now = Date.now()): Promise<SessionAtHand> {
    const playing = PeerCursor.linkedCursors().filter(({ role, name }) => role !== PeerRole.Guest && name);
    const members = [...new Set(playing.map(({ name }) => name))];
    const recording = await this.recordingOf(book, now);
    if (!recording) return { playedAt: now, members, recap: null };
    const { manifest, events } = await this.recordings.load(recording.id);
    return {
      playedAt: recording.startedAt,
      members,
      recap: manifest ? draftRecap(events, { ...manifest, endedAt: recording.endedAt ?? now }) : null,
    };
  }

  /**
   * Closes the session into the book, with the room as it stands where that is asked for. Answers why where it was not,
   * and then nothing of it is written.
   */
  async closeSession(
    book: CampaignBook,
    told: Pick<CampaignSession, 'title' | 'playedAt' | 'members' | 'recap' | 'memo'>,
    withRoom: boolean
  ): Promise<CloseProblem | null> {
    if (isNetworkIsolated()) return 'replay';
    const id = generateUuid();
    const sheets = this.sheetsNow();
    let room: string | null = null;
    if (withRoom) {
      const files = await this.saves.roomFilesAsync();
      const space = await storageRoom();
      const taken = files.reduce((bytes, { size }) => bytes + size, 0);
      if (space && space.quotaBytes - space.usedBytes < taken + SPARE_BYTES) return 'noSpace';
      const entry = { id, kind: 'room' as const, name: told.title, folder: book.id, tag: 'room', savedAt: Date.now() };
      if (!(await this.rooms.put([{ entry, files }]))) return this.isUsable() === false ? 'unusable' : 'noSpace';
      room = id;
    }
    const closed = await this.change(book.id, (kept) => withSessionClosed(kept, { ...told, id, sheets, room }));
    if (closed) return null;
    if (room) await this.dropRooms([room]);
    return 'unusable';
  }

  changeSession(
    book: CampaignBook,
    session: CampaignSession,
    to: Partial<Pick<CampaignSession, 'title' | 'playedAt' | 'members' | 'recap' | 'memo'>>
  ): Promise<boolean> {
    return this.change(book.id, (kept) => withSessionChanged(kept, session.id, to));
  }

  async removeSession(book: CampaignBook, session: CampaignSession): Promise<void> {
    if (await this.change(book.id, (kept) => withoutSession(kept, session.id))) await this.letGoOf([session]);
  }

  /** Lets go of the room a session was closed on, for the space it takes, and keeps what is written of it. */
  async letGoOfRoom(book: CampaignBook, session: CampaignSession): Promise<void> {
    if (await this.change(book.id, (kept) => withSessionChanged(kept, session.id, { room: null }))) {
      await this.letGoOf([session]);
    }
  }

  /** Whether this seat may lay a room out in the place of the one in play. */
  mayGoOn(): boolean {
    return this.permission.canBringInRoom();
  }

  /** Whether the reader is in a room, where the loading of another asks before it takes its place. */
  isInRoom(): boolean {
    return Network.peer.isRoom;
  }

  /** Lays out the room a session was closed on, in the place of the one in play. Answers whether it was. */
  async goOnFrom(session: CampaignSession): Promise<boolean> {
    const { room } = session;
    if (!room || !this.mayGoOn()) return false;
    return this.snapshots.openArchive(async () => {
      const files = await this.rooms.filesOf(room);
      return files ? this.archiver.createZipBlobAsync(files) : null;
    });
  }

  /** Says a recap in the tab being read, under a name given for it. Answers whether it was said. */
  tellRecap(session: CampaignSession, as: string): boolean {
    const reading = this.activeTab.current() ?? this.chat.chatTabs[0];
    const tab = reading?.isSystemTab ? this.chat.chatTabs.find((one) => !one.isSystemTab) : reading;
    if (!tab || !session.recap.trim()) return false;
    return this.chat.sendVerbatim(tab, session.recap.trim(), { kind: 'named', name: as }) !== null;
  }

  putNote(book: CampaignBook, note: CampaignNote): Promise<boolean> {
    return this.change(book.id, (kept) => withNote(kept, note));
  }

  takeNoteOut(book: CampaignBook, note: CampaignNote): Promise<boolean> {
    return this.change(book.id, (kept) => withoutNote(kept, note.id));
  }

  /** Writes a piece into the book standing open as somebody met. Answers the book's name, or null where it was not. */
  async notePiece(piece: GameCharacter): Promise<string | null> {
    if (this.isUsable() === null) await this.load();
    const book = this.book();
    const name = piece.name.trim();
    if (!book || !name) return null;
    if (book.notes.some((note) => note.kind === 'person' && note.name === name)) return book.name;
    const note: CampaignNote = { id: generateUuid(), kind: 'person', name, word: '', state: 'open', secret: false };
    return (await this.putNote(book, note)) ? book.name : null;
  }

  /** Downloads a book as one zip: whole, or only what may be handed to the others who play. */
  async writeOut(book: CampaignBook, isForOthers: boolean): Promise<void> {
    const written = isForOthers ? campaignToHandRound(book) : book;
    const listed = (await this.rooms.list()) ?? [];
    const rooms: CampaignRoom[] = [];
    for (const { room } of written.sessions) {
      const entry = listed.find(({ id }) => id === room);
      const files = entry && (await this.rooms.filesOf(entry.id));
      if (entry && files) rooms.push({ entry, files });
    }
    const zip = await this.archiver.createZipBlobAsync(await packCampaign(written, rooms));
    downloadBlob(zip, `${book.name}.zip`);
  }

  /**
   * Puts the book a zip holds among these, as a book of its own beside the one it was written out of, and turns to it.
   * Answers its name, or null for a zip of anything else and where it could not be kept.
   */
  async readIn(entries: readonly ZipEntry[]): Promise<string | null> {
    const read = await readCampaign(entries);
    if (!read) return null;
    const renamed = new Map(read.rooms.map(({ entry }) => [entry.id, generateUuid()]));
    const id = generateUuid();
    const rooms = read.rooms.map(({ entry, files }) => ({
      entry: { ...entry, id: renamed.get(entry.id)!, folder: id },
      files,
    }));
    if (rooms.length > 0 && !(await this.rooms.put(rooms))) return null;
    const sessions = read.book.sessions.map((one) => ({ ...one, room: (one.room && renamed.get(one.room)) || null }));
    if (!(await this.store.put({ ...read.book, id, openedAt: Date.now(), sessions }))) {
      await this.dropRooms([...renamed.values()]);
      return null;
    }
    void keepStoragePersistent();
    await this.load();
    this.turnTo(id);
    return read.book.name;
  }

  /** The recording of the session at hand: the one running, else the newest begun lately and since the last session. */
  private async recordingOf(book: CampaignBook, now: number) {
    try {
      await this.recorder.keepSoFar();
      const since = Math.max(now - SAME_SESSION_MS, lastSessionOf(book)?.playedAt ?? 0);
      return (await this.recorder.refresh()).find(({ startedAt }) => startedAt > since) ?? null;
    } catch (reason) {
      Logger.warn('[Campaign] the recording of the session could not be read', reason);
      return null;
    }
  }

  private sheetsNow(): PieceSheet[] {
    return this.objectStore
      .getObjects(GameCharacter)
      .filter((piece) => !piece.isNpc && piece.name.trim() && this.permission.canHandle(piece))
      .map(sheetOf)
      .filter(({ numbers }) => Object.keys(numbers).length > 0);
  }

  private async change(id: string, to: (kept: CampaignBook) => CampaignBook): Promise<boolean> {
    const changed = await this.store.change(id, to);
    if (changed) this.kept.update((books) => books.map((one) => (one.id === id ? changed : one)));
    else await this.load();
    return changed !== null;
  }

  private letGoOf(sessions: readonly CampaignSession[]): Promise<void> {
    return this.dropRooms(sessions.flatMap(({ room }) => room ?? []));
  }

  /** Drops rooms for good, and the pictures none of those left was closed with. */
  private async dropRooms(ids: readonly string[]): Promise<void> {
    if (ids.length < 1) return;
    await this.rooms.put([], ids);
    await this.rooms.sweep(0);
  }

  private turnTo(id: string): void {
    this.opened.set(id);
    writeLocal(STORAGE_KEYS.campaignOpen, id);
  }
}
