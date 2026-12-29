import { inject, Injectable } from '@angular/core';
import type { ReplayVideoProduction } from '@axe/application/replay/replay-video-production';
import {
  ReplayVideoAudience,
  type ReplayVideoRecording,
  type ReplayVideoSettings,
  ReplayVideoStudioService,
} from '@axe/application/replay/replay-video-studio.service';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { downscaleImageBlob } from '@axe/core/storage/image-downscale';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { waitZeroTimeout } from '@axe/core/util/zero-timeout';
import type { ReplayBoardScene } from '@axe/domain/replay/replay-board-view';
import { buildReplaySoundtrack, collectSoundtrackAssetIds } from '@axe/domain/replay/replay-soundtrack';
import { type ReplayVideoSegment, ReplayVideoStyle } from '@axe/domain/replay/video/replay-video-timeline';
import { packBoards } from '@axe/domain/replay/watch/watch-boards';
import {
  namesTeller,
  WATCH_BOARDS_NAME,
  WATCH_FILE_KIND,
  WATCH_FILE_VERSION,
  WATCH_HEAD_NAME,
  WATCH_SIZES,
  WATCH_WAYS,
  type WatchHead,
  type WatchLook,
  type WatchLookEntry,
  type WatchRename,
  withNamesTold,
} from '@axe/domain/replay/watch/watch-file';
import { fetchBlob, pictureBlobOf } from '@axe/infrastructure/replay/video/replay-image-cache';

/** The longest side a picture goes in at, which is as large as a frame shows it. */
const LONGEST_SIDE = 1280;
const STYLES = [ReplayVideoStyle.Novel, ReplayVideoStyle.Tabletop] as const;

export interface WatchChoice {
  readonly settings: Pick<ReplayVideoSettings, 'lang' | 'pacing' | 'readingSpeed' | 'tabs' | 'withOpening'>;
  readonly withSound: boolean;
  readonly renames: readonly WatchRename[];
}

/**
 * Writes a replay out to be shown to anybody: what is drawn of it for somebody who was not at the table, when, and the
 * pictures and sounds that takes. Nothing of the recording itself goes in, so what the table kept from its guests is not
 * hidden in the file but absent from it.
 *
 * What comes first in the file is what a reader needs first, so that it can be shown while the rest is still coming.
 */
@Injectable({ providedIn: 'root' })
export class ReplayWatchWriterService {
  private readonly studio = inject(ReplayVideoStudioService);
  private readonly images = inject(ImageStorage);
  private readonly audios = inject(AudioStorage);
  private readonly archiver = inject(FileArchiver);

  /** The file, told how far it has got from 0 to 1 as it goes. */
  async write(
    recording: ReplayVideoRecording,
    { settings, withSound, renames }: WatchChoice,
    progress: (share: number) => void = () => undefined
  ): Promise<Blob> {
    const tell = namesTeller(renames);
    const looks: { entry: WatchLookEntry; look: WatchLook }[] = [];
    const scenes = new Map<number, ReplayBoardScene | null>();
    const pictures = new Set<string>();
    const sounds = new Set<string>();
    for (const style of STYLES) {
      for (const way of WATCH_WAYS) {
        const production = await this.studio.produce(recording, {
          ...settings,
          ...WATCH_SIZES[way],
          style,
          audience: ReplayVideoAudience.Public,
          heardMsOf: null,
          tell,
        });
        const { segments, totalMs, timeOfSeq } = production.timeline;
        const sound = buildReplaySoundtrack(
          recording.events,
          { timeOfSeq, totalMs },
          { withEffects: withSound, withMusic: withSound }
        );
        for (const identifier of collectSoundtrackAssetIds(sound)) sounds.add(identifier);
        await this.gather(production, segments, scenes, pictures);
        const entry = { style, way, entry: `look-${style}-${way}.json` };
        looks.push({ entry, look: { segments: segments.map((one) => settled(one, scenes)), totalMs, sound } });
        production.dispose();
        progress((looks.length / (STYLES.length * WATCH_WAYS.length)) * 0.5);
      }
    }
    const imageFiles = await this.imageFiles([...pictures], (share) => progress(0.5 + share * 0.45));
    const soundFiles = await this.soundFiles([...sounds]);
    const head: WatchHead = {
      kind: WATCH_FILE_KIND,
      version: WATCH_FILE_VERSION,
      title: recording.roomName,
      startedAt: recording.startedAt,
      lang: settings.lang,
      looks: looks.map(({ entry }) => entry),
      images: entriesOf(imageFiles),
      sounds: entriesOf(soundFiles),
    };
    const json = (name: string, value: unknown) =>
      new File([JSON.stringify(withNamesTold(value, tell))], name, { type: 'application/json' });
    const blob = await this.archiver.createZipBlobAsync([
      json(WATCH_HEAD_NAME, head),
      ...looks.map(({ entry, look }) => json(entry.entry, look)),
      json(WATCH_BOARDS_NAME, packBoards(scenes)),
      ...imageFiles.map(({ file }) => file),
      ...soundFiles.map(({ file }) => file),
    ]);
    progress(1);
    return blob;
  }

  /** Gathers the boards and the pictures a look draws, in the order it draws them, giving the page back now and then. */
  private async gather(
    production: ReplayVideoProduction,
    segments: readonly ReplayVideoSegment[],
    scenes: Map<number, ReplayBoardScene | null>,
    pictures: Set<string>
  ): Promise<void> {
    let since = performance.now();
    for (const [index, { boardFrom, boardTo }] of segments.entries()) {
      for (const applied of [boardFrom, boardTo]) {
        if (!scenes.has(applied)) scenes.set(applied, production.boardAfter(applied));
      }
      for (const identifier of production.picturesIn(index)) pictures.add(identifier);
      if (performance.now() - since < 30) continue;
      await waitZeroTimeout();
      since = performance.now();
    }
  }

  private async imageFiles(identifiers: readonly string[], progress: (share: number) => void): Promise<Packed[]> {
    const packed: Packed[] = [];
    for (const [at, identifier] of identifiers.entries()) {
      const blob = await pictureBlobOf(identifier, this.images.get(identifier));
      if (blob) {
        const small = (await downscaleImageBlob(blob, LONGEST_SIDE).catch(() => null)) ?? blob;
        packed.push(packedAs(identifier, small.size < blob.size ? small : blob, `images/${at}`));
      }
      progress((at + 1) / identifiers.length);
    }
    return packed;
  }

  private async soundFiles(identifiers: readonly string[]): Promise<Packed[]> {
    const packed: Packed[] = [];
    for (const [at, identifier] of identifiers.entries()) {
      const audio = this.audios.get(identifier);
      const blob = audio && (audio.blob ?? (audio.url ? await fetchBlob(audio.url) : null));
      if (blob) packed.push(packedAs(identifier, blob, `sounds/${at}`));
    }
    return packed;
  }
}

interface Packed {
  readonly identifier: string;
  readonly file: File;
}

function packedAs(identifier: string, blob: Blob, path: string): Packed {
  const ending = /^[\w-]+\/([\w-]+)/.exec(blob.type)?.[1] ?? 'bin';
  return { identifier, file: new File([blob], `${path}.${ending}`, { type: blob.type }) };
}

function entriesOf(packed: readonly Packed[]): Record<string, string> {
  return Object.fromEntries(packed.map(({ identifier, file }) => [identifier, file.name]));
}

/**
 * A moment with nothing in it that is still to be weighed as it is drawn: a notice says whose turn it is by name only
 * where the board of that moment may tell of them, and otherwise what it says without the name.
 */
function settled(
  segment: ReplayVideoSegment,
  scenes: ReadonlyMap<number, ReplayBoardScene | null>
): ReplayVideoSegment {
  if (segment.kind !== 'banner' || !segment.subject) return segment;
  const { subject, ...rest } = segment;
  const isNamed = scenes.get(segment.boardTo)?.named.has(subject.identifier) === true;
  return isNamed ? rest : { ...rest, text: subject.nameless };
}
