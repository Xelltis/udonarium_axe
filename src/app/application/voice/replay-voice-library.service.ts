import { effect, inject, Injectable, untracked } from '@angular/core';
import type { ReplayEditedVoices } from '@axe/application/replay/replay-edited-voices';
import { ReplayRecorderService } from '@axe/application/replay/replay-recorder.service';
import { REPLAY_VOICE_STORE } from '@axe/application/voice/replay-voice-devices';
import type { ReplayRecordingMeta } from '@axe/core/storage/replay-log-store';
import type { ReplayVoicePiece } from '@axe/core/voice/replay-voice-store';
import { type ReplayVoiceRow, replayVoicesKept } from '@axe/domain/voice/replay-voice-edit';

/**
 * The voices kept with the recordings in this browser: read for a recording as it is played, made
 * into a video or packed, copied to one saved from its edits, and thrown away with it.
 *
 * As the list of recordings changes, the voices of one taken out of it go too, whether taken out by
 * hand or as more were kept than asked. Voices whose recording went while this build was not loaded,
 * as one without the call deletes it, go once a recording made after it is listed; a list that comes
 * back empty, as one that could not be read does, throws nothing away.
 */
@Injectable({ providedIn: 'root' })
export class ReplayVoiceLibraryService implements ReplayEditedVoices {
  private readonly store = inject(REPLAY_VOICE_STORE);
  private readonly recorder = inject(ReplayRecorderService);
  private listed: ReadonlySet<number> = new Set();
  private pruning: Promise<void> = Promise.resolve();

  constructor() {
    effect(() => {
      const recordings = this.recorder.recordings();
      untracked(() => {
        this.pruning = this.pruning.then(() => this.prune(recordings));
      });
    });
  }

  /** A recording's pieces of voice in the order they were heard, without their files. */
  pieces(recordingId: number): Promise<ReplayVoicePiece[]> {
    return this.store.list(recordingId);
  }

  /** The file of one piece, or null where it could not be read. */
  read(pieceId: number): Promise<Blob | null> {
    return this.store.read(pieceId);
  }

  /**
   * Copies to a recording saved from edits the voices of the one it was edited from that the rows
   * kept hold, as `replayVoicesKept` decides, each heard when it was and with the name and the space
   * it was taken down with; a piece whose file could not be read or written is left behind. Answers
   * how many pieces went along.
   */
  async carry(
    fromId: number,
    toId: number,
    rows: readonly ReplayVoiceRow[],
    kept: ReadonlySet<number>
  ): Promise<number> {
    if (!this.store.isAvailable()) return 0;
    let carried = 0;
    for (const piece of replayVoicesKept(await this.store.list(fromId), rows, kept)) {
      const blob = await this.store.read(piece.id);
      if (!blob) continue;
      const { userId, name, startedAt, endedAt, space } = piece;
      const added = await this.store.add({ recordingId: toId, userId, name, startedAt, endedAt, space, blob });
      if (added != null) carried++;
    }
    return carried;
  }

  /** Waits for the voices of recordings taken out so far to be thrown away. */
  settled(): Promise<void> {
    return this.pruning;
  }

  private async prune(recordings: readonly ReplayRecordingMeta[]): Promise<void> {
    if (recordings.length < 1 || !this.store.isAvailable()) return;
    const now = new Set(recordings.map((meta) => meta.id));
    const gone = [...this.listed].filter((id) => !now.has(id));
    this.listed = now;
    const newest = Math.max(...now);
    const left = (await this.store.recordingIds()).filter((id) => id < newest && !now.has(id));
    for (const id of new Set([...gone, ...left])) await this.store.removeRecording(id);
  }
}
