import { roadMarkingsOf, type TownStreets } from '@axe/domain/tabletop/field/town-roads';
import { GridType } from '@axe/domain/tabletop/grid-type';
import type { MapRect } from '@axe/domain/tabletop/map-blocks';

const SIZE = { width: 20, height: 16 };
const CROSSROADS: TownStreets = { down: [{ start: 8, size: 2 }], across: [{ start: 6, size: 3 }] };

function marks(streets: TownStreets, gridType = GridType.SQUARE): MapRect[] {
  return roadMarkingsOf(streets, SIZE, gridType) as MapRect[];
}

/** The bars of the crossings, which are longer the way people walk along the street than they are across it. */
const barsOf = (all: MapRect[]) => all.filter(({ w, h }) => Math.abs(Math.max(w, h) - 0.72) < 0.001);

describe('roadMarkingsOf()', () => {
  it('keeps every mark on its street, and off where two of them cross', () => {
    for (const { x, y, w, h } of marks(CROSSROADS)) {
      const isDown = x >= 8 && x + w <= 10;
      const isAcross = y >= 6 && y + h <= 9;
      expect(isDown !== isAcross).toBe(true);
      expect(w > 0 && h > 0).toBe(true);
    }
  });

  it('lays a crossing on each of the four ways into a crossroads', () => {
    const middles = barsOf(marks(CROSSROADS)).map(({ x, y, w, h }) => ({ x: x + w / 2, y: y + h / 2 }));

    expect(middles.filter(({ y }) => y > 5 && y < 6).length).toBeGreaterThan(3);
    expect(middles.filter(({ y }) => y > 9 && y < 10).length).toBeGreaterThan(3);
    expect(middles.filter(({ x }) => x > 7 && x < 8).length).toBeGreaterThan(5);
    expect(middles.filter(({ x }) => x > 10 && x < 11).length).toBeGreaterThan(5);
  });

  it('stops those who drive on the left behind each crossing', () => {
    const stops = marks(CROSSROADS).filter(({ w, h }) => Math.abs(Math.min(w, h) - 0.11) < 0.001);
    const at = (test: (mark: MapRect) => boolean) => stops.filter(test);

    expect(stops).toHaveLength(4);
    // Heading south to the crossroads the left is the east; heading north, the west.
    expect(at(({ y, w, h }) => w > h && y < 6)[0].x).toBeCloseTo(9);
    expect(at(({ y, w, h }) => w > h && y > 9)[0].x).toBeCloseTo(8.1);
    // Heading east to it the left is the north; heading west, the south.
    expect(at(({ x, w, h }) => h > w && x < 8)[0].y).toBeCloseTo(6.1);
    expect(at(({ x, w, h }) => h > w && x > 10)[0].y).toBeCloseTo(7.5);
  });

  it('lays no crossing on a stretch too short for one, nor at the edge of the board', () => {
    const lone = marks({ down: [{ start: 8, size: 2 }], across: [] });
    const near = marks({ down: [{ start: 8, size: 2 }], across: [{ start: 2, size: 2 }] });

    expect(barsOf(lone)).toEqual([]);
    expect(lone.length).toBeGreaterThan(10);
    expect(barsOf(near).some(({ y }) => y < 2)).toBe(false);
  });

  it('follows the cells of a board of hexes, which lie closer one way than they are wide', () => {
    const flat = marks(CROSSROADS, GridType.HEX_VERTICAL);
    const pointy = marks(CROSSROADS, GridType.HEX_HORIZONTAL);
    const right = (all: MapRect[]) => Math.max(...all.map(({ x, w }) => x + w));
    const foot = (all: MapRect[]) => Math.max(...all.map(({ y, h }) => y + h));

    expect(flat).toHaveLength(marks(CROSSROADS).length);
    expect(right(flat)).toBeLessThan(right(marks(CROSSROADS)) * 0.92);
    expect(foot(pointy)).toBeLessThan(foot(marks(CROSSROADS)) * 0.92);
  });
});
