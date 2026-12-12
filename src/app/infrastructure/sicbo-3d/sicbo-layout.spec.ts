import { SICBO_SPOTS } from '@axe/domain/sicbo/sicbo-rules';
import {
  BOARD,
  boxOnCloth,
  cellOf,
  LAYOUT_HEIGHT,
  LAYOUT_WIDTH,
  pointOnCloth,
  SICBO_CELLS,
  spotAt,
} from '@axe/infrastructure/sicbo-3d/sicbo-layout';

describe('the sic bo layout on the cloth', () => {
  it('draws each of the 52 spots once', () => {
    expect(SICBO_CELLS).toHaveLength(52);
    expect(new Set(SICBO_CELLS.map((cell) => cell.spot))).toEqual(new Set(SICBO_SPOTS));
  });

  it('keeps every box inside the picture, none overlapping another', () => {
    for (const cell of SICBO_CELLS) {
      expect(cell.x).toBeGreaterThanOrEqual(0);
      expect(cell.y).toBeGreaterThanOrEqual(0);
      expect(cell.x + cell.w).toBeLessThanOrEqual(LAYOUT_WIDTH + 1e-6);
      expect(cell.y + cell.h).toBeLessThanOrEqual(LAYOUT_HEIGHT + 1e-6);
    }
    for (const [i, a] of SICBO_CELLS.entries()) {
      for (const b of SICBO_CELLS.slice(i + 1)) {
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        expect(apart, `${a.spot} and ${b.spot}`).toBe(true);
      }
    }
  });

  it('lays small at the far left and big at the far right of the first row, the singles along the seats', () => {
    expect(cellOf('small').x).toBeLessThan(cellOf('odd').x);
    expect(cellOf('big').x).toBeGreaterThan(cellOf('even').x);
    expect(cellOf('single-1').y).toBeGreaterThan(cellOf('combo-12').y);
    expect(cellOf('combo-12').y).toBeGreaterThan(cellOf('total-4').y);
  });

  it('puts a spot’s middle on the cloth within the board', () => {
    for (const cell of SICBO_CELLS) {
      const { x, z } = pointOnCloth(cell.spot);
      expect(x).toBeGreaterThan(BOARD.x0);
      expect(x).toBeLessThan(BOARD.x1);
      expect(z).toBeGreaterThan(BOARD.z0);
      expect(z).toBeLessThan(BOARD.z1);
    }
    expect(pointOnCloth('small').x).toBeLessThan(0);
    expect(pointOnCloth('big').x).toBeGreaterThan(0);
  });

  it('finds the spot a point on the cloth falls in, at its middle and near its corners', () => {
    for (const cell of SICBO_CELLS) {
      const middle = pointOnCloth(cell.spot);
      expect(spotAt(middle.x, middle.z)).toBe(cell.spot);
      const corner = pointOnCloth(cell.spot, 0.05, 0.95);
      expect(spotAt(corner.x, corner.z)).toBe(cell.spot);
    }
  });

  it('finds one of two neighbouring spots in the gap between them, and none off the layout', () => {
    const left = boxOnCloth('total-4');
    const right = boxOnCloth('total-5');
    const between = spotAt((left.x1 + right.x0) / 2, (left.z0 + left.z1) / 2);
    expect(['total-4', 'total-5']).toContain(between);
    expect(spotAt(BOARD.x0 - 0.1, 0.5)).toBeNull();
    expect(spotAt(0, BOARD.z1 + 0.1)).toBeNull();
    expect(spotAt(0, -0.78)).toBeNull();
  });
});
