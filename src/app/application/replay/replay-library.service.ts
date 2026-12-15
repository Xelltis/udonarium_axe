import { inject, Injectable, signal } from '@angular/core';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { ReplayArchiveVoicesService } from '@axe/application/replay/replay-archive-voices';
import { readKeyframeBytes } from '@axe/application/replay/replay-keyframe-bytes';
import { Logger } from '@axe/core/logging/logger';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ReplayLogStore, type ReplayRecordingMeta } from '@axe/core/storage/replay-log-store';
import { downloadBlob } from '@axe/core/util/download-blob';
import { waitZeroTimeout } from '@axe/core/util/zero-timeout';
import {
  buildReplayArchiveFiles,
  parseReplayArchive,
  REPLAY_ARCHIVE_EXTENSION,
  type ReplayArchiveContent,
  replayArchiveName,
} from '@axe/domain/replay/replay-archive';
import { collectReplayAssetIds } from '@axe/domain/replay/replay-assets';
import {
  decodeReplayEvents,
  decodeReplayManifest,
  encodeReplayEvents,
  encodeReplayManifest,
} from '@axe/domain/replay/replay-codec';
import type { ReplayEvent, ReplayManifest } from '@axe/domain/replay/replay-event';
import { countToldReplayEvents } from '@axe/domain/replay/replay-event-category';
import {
  flagReplayParts,
  REPLAY_PARTS_FLAGGED_SINCE_FORMAT,
  REPLAY_PASSING_NAMES_SINCE_FORMAT,
  REPLAY_TAB_VIEWS_SINCE_FORMAT,
  replayPartJudge,
} from '@axe/domain/replay/replay-event-category';
import { decodeReplayKeyframe, type ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';
import { applyReplayEvents, indexOfSeq } from '@axe/domain/replay/replay-patch';
import { openOlderLinesNamingInPassing, ReplayReadBack } from '@axe/domain/replay/replay-read-back';
import { hiddenPiecesIn, inheritOwnerVisibility, keepOlderLinesAsSeen } from '@axe/domain/replay/replay-visibility';

export const REPLAY_IMPORT_CHUNK_SIZE = 500;

/**
 * The most events of a recording read back before the page is given back to draw and to take what the
 * user does, so that opening a long recording holds nothing up.
 */
export const REPLAY_READ_BACK_SLICE = 200;

/**
 * How long a stretch of reading back may run before the page is given back, in ms, however few events
 * it has read: on a dark or fogged table one event may take far longer than another.
 */
export const REPLAY_READ_BACK_BUDGET_MS = 25;

/** How a recording is to be loaded, besides which. */
export interface ReplayLoadOptions {
  /** Stops the reading where it has got to, which the load then fails with, as the signal's reason. */
  readonly signal?: AbortSignal;
  /** Told how far the reading has got, from 0 to 1, each time the page is given back. */
  readonly progress?: (fraction: number) => void;
}

@Injectable({ providedIn: 'root' })
export class ReplayLibraryService {
  private readonly store = inject(ReplayLogStore);
  private readonly saveDataService = inject(SaveDataService);
  private readonly fileArchiver = inject(FileArchiver);
  private readonly imageStorage = inject(ImageStorage);
  private readonly audioStorage = inject(AudioStorage);
  private readonly archiveVoices = inject(ReplayArchiveVoicesService);

  private readonly _isBusy = signal(false);
  readonly isBusy = this._isBusy.asReadonly();

  /**
   * Every event of a stored recording in order, with its manifest, or a null manifest where none was written.
   *
   * The events come back read the way the current recorder writes them. A change to part of a hidden
   * piece, such as its HP, is as hidden as its piece, and the parts arriving or leaving with a piece
   * are flagged so they are not told as events of their own. Older recordings did neither. Every
   * event about a thing is kept to those the board then showed the thing to, a piece in stealth, in the
   * dark or under the fog among them, and is told who may be told the names it holds and where a moved
   * thing came from (`ReplayReadBack`), worked out afresh each time. A line naming a piece in passing,
   * as whose turn it is, which recordings before format 5 kept whole to those who could see the piece,
   * is told to the room with the name in it kept to them (`openOlderLinesNamingInPassing`). A line is
   * kept to those who could read its tab, which recordings before format 4 did not do either; for them
   * the tabs are taken as they stood when recording began.
   *
   * The reading is done a stretch at a time, giving the page back between, each stretch ending after
   * {@link REPLAY_READ_BACK_SLICE} events or {@link REPLAY_READ_BACK_BUDGET_MS}, whichever comes first,
   * with how far it has got told to `progress`; once `signal` is aborted it goes no further, and the load
   * fails with the signal's reason.
   */
  async load(
    id: number,
    options: ReplayLoadOptions = {}
  ): Promise<{ manifest: ReplayManifest | null; events: ReplayEvent[] }> {
    const { signal, progress } = options;
    const chunks = await this.store.listChunks(id);
    const events = chunks.flatMap((chunk) => decodeReplayEvents(chunk.bytes)).sort((a, b) => a.seq - b.seq);
    const manifestBytes = await this.store.getManifest(id);
    const manifest = manifestBytes ? decodeReplayManifest(manifestBytes) : null;
    if (!manifest) return { manifest, events };
    const board = await this.boardAtStart(id, events);
    stopIfAborted(signal);
    const opened =
      manifest.formatVersion >= REPLAY_PASSING_NAMES_SINCE_FORMAT
        ? events
        : openOlderLinesNamingInPassing(events, manifest.targets);
    const reading = new ReplayReadBack(inheritOwnerVisibility(opened, manifest.targets, hiddenPiecesIn(board)), board);
    while (readStretch(reading)) {
      progress?.(reading.done / reading.total);
      await waitZeroTimeout();
      stopIfAborted(signal);
    }
    progress?.(1);
    const inherited = reading.result;
    const visible =
      manifest.formatVersion >= REPLAY_TAB_VIEWS_SINCE_FORMAT ? inherited : keepOlderLinesAsSeen(inherited, board);
    if (manifest.formatVersion >= REPLAY_PARTS_FLAGGED_SINCE_FORMAT) return { manifest, events: visible };
    return { manifest, events: flagReplayParts(visible, replayPartJudge(manifest.targets, board)) };
  }

  private async boardAtStart(id: number, events: readonly ReplayEvent[]): Promise<ReplayObjectSnapshot[]> {
    try {
      const keyframe = await this.keyframeBefore(id, events[0]?.seq ?? 0);
      return keyframe ? decodeReplayKeyframe(await readKeyframeBytes(keyframe.blob)) : [];
    } catch (reason) {
      Logger.warn('[ReplayLibrary] 最初の盤面を読めないため、記録のとおりに読みます', reason);
      return [];
    }
  }

  /**
   * The latest saved board at or before an event, or the earliest one when all come after it.
   *
   * Null when the recording has no saved boards at all.
   */
  async keyframeBefore(id: number, seq: number): Promise<{ seq: number; blob: Blob } | null> {
    const keyframes = await this.store.listKeyframes(id);
    let best: { seq: number; blob: Blob } | null = null;
    for (const keyframe of keyframes) {
      if (keyframe.seq > seq) break;
      best = { seq: keyframe.seq, blob: keyframe.blob };
    }
    if (best) return best;
    const first = keyframes[0];
    return first ? { seq: first.seq, blob: first.blob } : null;
  }

  /** The board as it stood just before an event, built from the nearest saved board and the events after it. */
  async boardBefore(id: number, seq: number, events: readonly ReplayEvent[]): Promise<ReplayObjectSnapshot[]> {
    const keyframe = await this.keyframeBefore(id, seq);
    const base = keyframe ? decodeReplayKeyframe(await readKeyframeBytes(keyframe.blob)) : [];
    const from = keyframe ? indexOfSeq(events, keyframe.seq) : -1;
    const upto = indexOfSeq(events, seq - 1);
    return applyReplayEvents(base, events.slice(from + 1, upto + 1));
  }

  /**
   * Packs a recording into an archive and hands it to the browser to download.
   *
   * With assets, the images and sounds it uses go in as well, and the voices of its call where the
   * call packs them and they are chosen to go in. Answers false when another export or import is
   * running, the recording has no manifest, or packing fails.
   */
  async export(meta: ReplayRecordingMeta, withAssets: boolean): Promise<boolean> {
    if (this._isBusy()) return false;
    this._isBusy.set(true);
    try {
      const chunks = await this.store.listChunks(meta.id);
      const keyframes = await this.store.listKeyframes(meta.id);
      const manifestBytes = await this.store.getManifest(meta.id);
      const manifest = manifestBytes ? decodeReplayManifest(manifestBytes) : null;
      if (!manifest) {
        Logger.warn('[ReplayLibrary] 目録が無いため書き出せません', meta.id);
        return false;
      }

      const chunked = chunks.map((chunk) => ({ index: chunk.index, events: decodeReplayEvents(chunk.bytes) }));
      const voices = this.archiveVoices.included() ? this.archiveVoices.voices() : null;
      const files = buildReplayArchiveFiles({
        manifest,
        chunks: chunked,
        keyframes: keyframes.map((keyframe) => ({ seq: keyframe.seq, blob: keyframe.blob })),
        assets: withAssets
          ? await this.assetFilesFor(
              keyframes,
              chunked.flatMap((chunk) => chunk.events)
            )
          : [],
        extras: voices ? await voices.filesFor(meta.id) : [],
      });

      const blob = await this.fileArchiver.createZipBlobAsync(files);
      downloadBlob(blob, `${replayArchiveName(manifest)}.${REPLAY_ARCHIVE_EXTENSION}`);
      return true;
    } catch (reason) {
      Logger.warn('[ReplayLibrary] 書き出しに失敗しました', reason);
      return false;
    } finally {
      this._isBusy.set(false);
    }
  }

  private async assetFilesFor(keyframes: readonly { blob: Blob }[], events: readonly ReplayEvent[]): Promise<File[]> {
    const snapshots: ReplayObjectSnapshot[] = [];
    for (const keyframe of keyframes) {
      try {
        snapshots.push(...decodeReplayKeyframe(await readKeyframeBytes(keyframe.blob)));
      } catch (reason) {
        Logger.warn('[ReplayLibrary] 読めない盤面は素材の数え上げから外します', reason);
      }
    }
    return this.saveDataService.buildAssetFiles(collectReplayAssetIds(snapshots, events));
  }

  /**
   * Reads a replay archive into this browser as a new recording, along with any images and sounds
   * packed in it, and the voices of its call where the call reads them.
   *
   * Answers the new recording's id, or null when another export or import is running or the file is
   * not a replay.
   */
  async import(file: File): Promise<number | null> {
    if (this._isBusy()) return null;
    this._isBusy.set(true);
    try {
      const entries = await this.fileArchiver.readZipEntriesAsync(file);
      const content = await parseReplayArchive(entries);
      if (!content) {
        Logger.warn('[ReplayLibrary] リプレイとして読めませんでした', file.name);
        return null;
      }
      return await this.saveImported(content);
    } catch (reason) {
      Logger.warn('[ReplayLibrary] 読み込みに失敗しました', reason);
      return null;
    } finally {
      this._isBusy.set(false);
    }
  }

  private async storeAsset(asset: File): Promise<void> {
    if (asset.type.startsWith('image/')) {
      await this.imageStorage.addAsync(asset);
      return;
    }
    if (asset.type.startsWith('audio/')) {
      await this.audioStorage.addAsync(asset);
      return;
    }
    Logger.warn('[ReplayLibrary] 画像でも音でもない添付は取り込みません', asset.name);
  }

  private async restoreVoices(id: number, others: ReplayArchiveContent['others']): Promise<void> {
    const voices = this.archiveVoices.voices();
    if (!voices || others.length < 1) return;
    try {
      await voices.restore(id, others);
    } catch (reason) {
      Logger.warn('[ReplayLibrary] 通話の声を取り込めませんでした', reason);
    }
  }

  private async saveImported(content: ReplayArchiveContent): Promise<number | null> {
    const id = await this.store.createRecording({
      roomName: content.manifest.roomName,
      startedAt: content.manifest.startedAt,
    });
    if (id == null) return null;

    let index = 0;
    for (let offset = 0; offset < content.events.length; offset += REPLAY_IMPORT_CHUNK_SIZE) {
      const events = content.events.slice(offset, offset + REPLAY_IMPORT_CHUNK_SIZE);
      const bytes = encodeReplayEvents(events);
      await this.store.appendChunk({
        recordingId: id,
        index: index++,
        seqStart: events[0].seq,
        seqEnd: events[events.length - 1].seq,
        eventCount: countToldReplayEvents(events),
        bytes,
      });
    }

    for (const keyframe of content.keyframes) {
      await this.store.putKeyframe({
        recordingId: id,
        seq: keyframe.seq,
        at: content.manifest.startedAt,
        blob: keyframe.blob,
      });
    }

    for (const asset of content.assets) await this.storeAsset(asset);
    await this.restoreVoices(id, content.others);

    await this.store.updateRecording(id, {
      endedAt: content.manifest.endedAt,
      manifest: encodeReplayManifest(content.manifest),
    });
    return id;
  }
}

/** Fails with the reason a signal was aborted for, once it has been. */
function stopIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw signal.reason ?? new DOMException('The reading was stopped.', 'AbortError');
}

/**
 * Reads a stretch of a recording back: up to {@link REPLAY_READ_BACK_SLICE} events, or fewer where they
 * take longer than {@link REPLAY_READ_BACK_BUDGET_MS} between them. Before each event it works out ahead
 * what the event may ask of the board (`ReplayReadBack.readAhead`), a piece at a time, so that it can
 * give the page back between those pieces too; it always works out at least one piece or reads one
 * event. Answers whether any events are left.
 */
function readStretch(reading: ReplayReadBack): boolean {
  const started = performance.now();
  const spent = () => performance.now() - started >= REPLAY_READ_BACK_BUDGET_MS;
  let more = true;
  for (let read = 0; more && read < REPLAY_READ_BACK_SLICE; read++) {
    while (reading.readAhead()) if (spent()) return true;
    more = reading.readOn(1);
    if (spent()) break;
  }
  return more;
}
