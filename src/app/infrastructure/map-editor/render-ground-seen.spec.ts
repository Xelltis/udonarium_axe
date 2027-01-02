import { seenOver } from '@axe/domain/map-editor/flat-map';
import { createScene } from '@axe/domain/map-editor/scene';
import { sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import { GridType } from '@axe/domain/tabletop/game-table';
import { GROUND_PAINT_PICTURES } from '@axe/domain/tabletop/ground/ground-face-pictures';
import { groundRasterOver, paintedRaster } from '@axe/domain/tabletop/ground/ground-raster';
import { groundSeenUrls, litAt } from '@axe/infrastructure/map-editor/render-ground-seen';

describe('the ground of a map as it is seen from straight above', () => {
  const raster = groundRasterOver({ width: 12, height: 10 }, GridType.SQUARE, (x) => (x < 4 ? x : Math.max(0, 8 - x)));
  const water = { surface: 1, color: '', turbidity: 0, dirt: 0, leaves: 0, ice: 0 };
  const pool = { rect: { x: 1, y: 1, w: 2, h: 2 }, kind: 'water', density: 1, name: '', water };

  it('is drawn with the pictures of what it is painted with and of its water, and with none for a map of neither', () => {
    const scene = createScene(12, 10, 50);
    expect(groundSeenUrls(scene)).toEqual([]);
    const painted = paintedRaster(raster, () => [255, 0, 0, 0]);
    expect(groundSeenUrls({ ...scene, layers: seenOver(raster, []) })).toEqual([]);
    expect(groundSeenUrls({ ...scene, layers: seenOver(painted, []) })).toEqual(GROUND_PAINT_PICTURES);
    expect(groundSeenUrls({ ...scene, layers: seenOver(null, [pool]) })).toHaveLength(1);
  });

  it('is lit where it rises away from the upper left, shaded where it falls that way, and neither where it is level', () => {
    const ground = sceneGroundOf({ ...createScene(12, 10, 50), layers: seenOver(raster, []) });
    expect(litAt(ground, 2, 5)).toBeGreaterThan(0.1);
    expect(litAt(ground, 6, 5)).toBeLessThan(-0.1);
    expect(litAt(ground, 10.5, 5)).toBeCloseTo(0);
  });
});
