import { inject, Injectable } from '@angular/core';
import type { ReplayArchiveVoices } from '@axe/application/replay/replay-archive-voices';
import { REPLAY_VOICE_STORE } from '@axe/application/voice/replay-voice-devices';
import { Logger } from '@axe/core/logging/logger';
import type { ReplayArchiveEntry } from '@axe/domain/replay/replay-archive';
import {
  readReplayVoiceIndex,
  REPLAY_VOICE_ARCHIVE_DIR,
  REPLAY_VOICE_INDEX_NAME,
  replayVoiceFileName,
  type ReplayVoiceIndexEntry,
  writeReplayVoiceIndex,
} from '@axe/domain/voice/replay-voice-archive';

/**
 * The voices of a recording's call in its archive: each piece's file under `voices/`, and the list
 * of them in `voices.json` beside the manifest. An older Axe, which knows neither, reads the rest of
 * the archive as it always has. A piece whose file cannot be read is left out of the archive, and
 * one an archive lists without its file is left out of the recording made from it.
 */
@Injectable({ providedIn: 'root' })
export class ReplayVoiceArchiveService implements ReplayArchiveVoices {
  private readonly store = inject(REPLAY_VOICE_STORE);

  /** The files a recording's voices go into its archive as; none where it holds none. */
  async filesFor(recordingId: number): Promise<File[]> {
    const entries: ReplayVoiceIndexEntry[] = [];
    const files: File[] = [];
    for (const piece of await this.store.list(recordingId)) {
      const blob = await this.store.read(piece.id);
      if (!blob) continue;
      const file = replayVoiceFileName(entries.length, piece.type);
      files.push(new File([blob], `${REPLAY_VOICE_ARCHIVE_DIR}${file}`, { type: piece.type }));
      entries.push({
        file,
        userId: piece.userId,
        name: piece.name,
        startedAt: piece.startedAt,
        endedAt: piece.endedAt,
        space: piece.space,
        type: piece.type,
      });
    }
    if (entries.length < 1) return [];
    const index = new File([writeReplayVoiceIndex(entries)], REPLAY_VOICE_INDEX_NAME, { type: 'application/json' });
    return [index, ...files];
  }

  /** Takes the voices an archive holds back into this browser for the recording made from it, answering how many. */
  async restore(recordingId: number, entries: readonly ReplayArchiveEntry[]): Promise<number> {
    const index = entries.find((entry) => entry.name === REPLAY_VOICE_INDEX_NAME);
    if (!index) return 0;
    const files = new Map(
      entries
        .filter((entry) => entry.name.startsWith(REPLAY_VOICE_ARCHIVE_DIR))
        .map((entry) => [entry.name.slice(REPLAY_VOICE_ARCHIVE_DIR.length), entry.blob])
    );
    let restored = 0;
    for (const listed of readReplayVoiceIndex(await index.blob.text())) {
      const blob = files.get(listed.file);
      if (!blob) {
        Logger.warn('[ReplayVoice] 目録にある声の切れが入っていません', listed.file);
        continue;
      }
      const id = await this.store.add({
        recordingId,
        userId: listed.userId,
        name: listed.name,
        startedAt: listed.startedAt,
        endedAt: listed.endedAt,
        space: listed.space,
        blob: listed.type ? new Blob([blob], { type: listed.type }) : blob,
      });
      if (id !== null) restored++;
    }
    return restored;
  }
}
