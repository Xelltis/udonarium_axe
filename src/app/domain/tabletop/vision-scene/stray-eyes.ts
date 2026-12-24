import type { SceneVisionSource, VisionScene } from '@axe/domain/tabletop/vision-scene/scene-model';
import { DOME_LOBES } from '@axe/domain/tabletop/vision-shape';
import { VisionType } from '@axe/domain/tabletop/vision-types';

/** An eye off by itself that whoever plays a piece sees by, wherever that piece stands. */
export interface StrayEye {
  readonly id: string;
  /** The identifier of the piece whose eye it is. */
  readonly of: string;
  /** Where on the table it is, in pixels. */
  readonly x: number;
  readonly y: number;
  /** How far out it sees in the dark, in pixels; not at all where that is nothing. */
  readonly darkPx: number;
}

/**
 * A scene with some eyes off by themselves in it: each sees all around it what is lit, as far as its piece does, and
 * the dark as near as it says, for those that piece sees for. One whose piece has no eyes on the table shows nothing.
 */
export function withStrayEyes(scene: VisionScene, eyes: readonly StrayEye[]): VisionScene {
  const more = eyes.flatMap(({ id, of, x, y, darkPx }): SceneVisionSource[] => {
    const own = scene.visionSources.find(({ sourceId }) => sourceId === of);
    if (!own) return [];
    const eye = { ...own, x, y, direction: 0, lobes: DOME_LOBES };
    return [
      { ...eye, type: VisionType.NORMAL, sourceId: `${of}/${id}` },
      ...(darkPx > 0 ? [{ ...eye, type: VisionType.DARKVISION, rangePx: darkPx, sourceId: `${of}/${id}/dark` }] : []),
    ];
  });
  return more.length > 0 ? { ...scene, visionSources: [...scene.visionSources, ...more] } : scene;
}
