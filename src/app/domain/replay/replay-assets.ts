import { DataElementType } from '@axe/domain/data/data-element-type';
import { SYNC_ATTRIBUTES_KEY, syncValueOf } from '@axe/domain/replay/replay-diff';
import { type ReplayEvent, ReplayEventKind, type ReplayPatch } from '@axe/domain/replay/replay-event';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';

const IMAGE_KEY = /ImageIdentifier$|^imageIdentifier$/;
const AUDIO_KEY = /AudioIdentifier$|^audioIdentifier$/;
const VALUE_KEY = 'value';
/** Where a patch, which names an attribute by its path, holds the kind of value an element keeps. */
const PATCHED_TYPE_KEY = `${SYNC_ATTRIBUTES_KEY}.type`;

export interface ReplayAssetIds {
  readonly images: ReadonlySet<string>;
  readonly audios: ReadonlySet<string>;
}

/**
 * The pictures and sounds a recording refers to, so they can be packed alongside it.
 *
 * Any non-empty string under a key named `imageIdentifier` or `audioIdentifier`, or ending in
 * either, counts, wherever it sits in the snapshots or the events. So does the value of a sheet's
 * element that holds a picture (`DataElementType.IMAGE`), as a figure's portrait, a card's faces and a
 * picture laid on the floor are kept, whether it stood so on the board or was given one later. A sound
 * effect event adds the sound it played.
 */
export function collectReplayAssetIds(
  snapshots: readonly ReplayObjectSnapshot[],
  events: readonly ReplayEvent[]
): ReplayAssetIds {
  const images = new Set<string>();
  const audios = new Set<string>();
  const pictureElements = new Set<string>();

  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    if (value === null || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (typeof child === 'string') {
        if (child.length < 1) continue;
        if (IMAGE_KEY.test(key)) images.add(child);
        else if (AUDIO_KEY.test(key)) audios.add(child);
        continue;
      }
      walk(child);
    }
  };
  const addPicture = (value: unknown): void => {
    if (typeof value === 'string' && value.length > 0) images.add(value);
  };
  const readPatch = (patch: ReplayPatch): void => {
    walk(patch.after);
    if (patch.after[PATCHED_TYPE_KEY] === DataElementType.IMAGE) pictureElements.add(patch.identifier);
    if (pictureElements.has(patch.identifier)) addPicture(patch.after[VALUE_KEY]);
  };

  for (const snapshot of snapshots) {
    walk(snapshot.syncData);
    if (syncValueOf(snapshot.syncData, 'type') !== DataElementType.IMAGE) continue;
    pictureElements.add(snapshot.identifier);
    addPicture(snapshot.syncData[VALUE_KEY]);
  }
  for (const event of events) {
    walk(event.detail);
    if (event.patch) readPatch(event.patch);
    for (const part of event.parts ?? []) readPatch(part);
    if (event.signal) walk(event.signal.data);
    if (event.kind === ReplayEventKind.MediaSoundEffect) {
      const identifier = String(event.detail['identifier'] ?? '');
      if (identifier.length > 0) audios.add(identifier);
    }
    if (event.kind === ReplayEventKind.MediaBackgroundSound && event.targetId) audios.add(event.targetId);
  }

  return { images, audios };
}
