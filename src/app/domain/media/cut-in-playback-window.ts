import type { CutIn } from '@axe/domain/media/cut-in';
import type { CutInScene } from '@axe/domain/media/cut-in-scene';
import { sceneDurationOf } from '@axe/domain/media/cut-in-scene-timeline';

/**
 * How long a cut-in stays up, in ms, where zero means it stays until something else
 * takes it away.
 *
 * A play time set by hand always wins. Without one, a cut-in built out of layers knows
 * its own length and closes when the scene has run, unless it was told to run again.
 */
export function cutInPlaybackMs(cutIn: CutIn, scene: CutInScene | null | undefined): number {
  return playbackMsOf({
    outTime: cutIn.outTime,
    isLoop: cutIn.isLoop,
    scene: scene
      ? { layered: scene.layers.length > 0, loops: scene.sceneLoop, durationMs: () => sceneDurationOf(scene) }
      : null,
  });
}

/** What how long a cut-in stays up turns on, read off a cut-in in the room or one in a recording. */
export interface CutInPlayback {
  /** The play time set by hand, in seconds, as the cut-in keeps it. */
  readonly outTime: unknown;
  /** Whether the cut-in is told to run again. */
  readonly isLoop: boolean;
  /** The scene it is built of, or null for none: whether it has layers, runs again, and how long it runs. */
  readonly scene: { readonly layered: boolean; readonly loops: boolean; readonly durationMs: () => number } | null;
}

/** How long a cut-in stays up, in ms, zero for until something takes it away, as {@link cutInPlaybackMs} tells. */
export function playbackMsOf(playback: CutInPlayback): number {
  const outTime = Number(playback.outTime);
  if (Number.isFinite(outTime) && outTime > 0) return outTime * 1000;

  const scene = playback.scene;
  if (!scene || !scene.layered) return 0;
  if (scene.loops || playback.isLoop) return 0;

  return scene.durationMs();
}
