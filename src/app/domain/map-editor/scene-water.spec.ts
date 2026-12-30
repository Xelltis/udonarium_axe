import { mapWaterOf, paintedWaterOf } from '@axe/domain/map-editor/scene-water';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { type AmbienceBlock, DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { GridType } from '@axe/domain/tabletop/game-table';
import { FLAT_GROUND, type GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';

function pond(col: number, row: number, width: number, height: number, surfaceHeight = 0.5): AmbienceBlock {
  return { col, row, width, height, spec: { ...DEFAULT_FUNCTION_SPEC.ambience, surfaceHeight } };
}

describe('mapWaterOf()', () => {
  const grid = cellGridOf(10, 8, 50, GridType.SQUARE);
  const cellsIn = (blocks: AmbienceBlock[], ground: GroundSurface = FLAT_GROUND) =>
    mapWaterOf(
      blocks.map((block) => paintedWaterOf(block, grid)),
      grid,
      ground,
      false
    );

  it('is no water for a map with none', () => {
    expect(cellsIn([]).surface.points.length).toBe(0);
  });

  it('is one body of water however many blocks it is painted in, as high as it is asked to stand', () => {
    const whole = cellsIn([pond(2, 2, 4, 2)]);
    const parts = cellsIn([pond(2, 2, 2, 2), pond(4, 2, 2, 2)]);
    expect(whole.surface.points.length).toBeGreaterThan(0);
    expect([...parts.surface.points].sort()).toEqual([...whole.surface.points].sort());
    expect(Math.max(...Array.from(whole.surface.points).filter((_, i) => i % 3 === 2))).toBeCloseTo(25, 0);
  });

  it('leaves dry the ground that is raised over it', () => {
    const hill: GroundSurface = { ...FLAT_GROUND, isFlat: false, heightAt: (x) => (x > 4 ? 2 : 0) };
    const across = (points: ArrayLike<number>) => Math.max(...Array.from(points).filter((_, i) => i % 3 === 0));
    expect(across(cellsIn([pond(2, 2, 4, 2)]).surface.points)).toBeGreaterThan(250);
    expect(across(cellsIn([pond(2, 2, 4, 2)], hill).surface.points)).toBeLessThan(
      across(cellsIn([pond(2, 2, 4, 2)]).surface.points)
    );
  });
});
