import type { SceneVisionSource, VisionScene } from '@axe/domain/tabletop/vision-scene/scene-model';
import { withStrayEyes } from '@axe/domain/tabletop/vision-scene/stray-eyes';
import { DOME_LOBES } from '@axe/domain/tabletop/vision-shape';
import { VisionType } from '@axe/domain/tabletop/vision-types';

const OWN: SceneVisionSource = {
  x: 25,
  y: 25,
  z: 25,
  type: VisionType.NORMAL,
  rangePx: 3000,
  owner: 'player',
  partyId: 'party',
  sourceId: 'piece',
  direction: 90,
  lobes: [{ direction: 0, angle: 90, rangeScale: 1 }],
};
const scene = { visionSources: [OWN] } as unknown as VisionScene;

describe('withStrayEyes', () => {
  it('sees all around an eye for those its piece sees for, and near by in the dark', () => {
    const { visionSources } = withStrayEyes(scene, [{ id: 'arcane-eye', of: 'piece', x: 525, y: 75, darkPx: 300 }]);
    const eye = { ...OWN, x: 525, y: 75, direction: 0, lobes: DOME_LOBES };
    expect(visionSources).toEqual([
      OWN,
      { ...eye, sourceId: 'piece/arcane-eye' },
      { ...eye, type: VisionType.DARKVISION, rangePx: 300, sourceId: 'piece/arcane-eye/dark' },
    ]);
  });

  it('leaves a scene as it is for the eyes of a piece that has none on it', () => {
    expect(withStrayEyes(scene, [{ id: 'arcane-eye', of: 'other', x: 0, y: 0, darkPx: 0 }])).toBe(scene);
  });
});
