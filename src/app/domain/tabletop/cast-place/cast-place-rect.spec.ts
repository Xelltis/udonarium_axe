import { benchRect, CastFloor, stageRect, WIDEST_BENCH } from '@axe/domain/tabletop/cast-place/cast-place-rect';

const floor: CastFloor = { minX: 0, minY: 0, maxX: 1000, maxY: 750, cellPx: 50 };

describe('benchRect()', () => {
  it('lies a cell clear of the south edge, as wide as the table and one cell deep', () => {
    expect(benchRect(floor, [])).toEqual({ x: 0, y: 800, width: 20, height: 1 });
  });

  it('goes farther out past whatever lies there, a cell clear of it', () => {
    const first = { x: 0, y: 800, width: 1000, height: 50 };
    const second = { x: 0, y: 900, width: 1000, height: 100 };

    expect(benchRect(floor, [first]).y).toBe(900);
    expect(benchRect(floor, [second, first]).y).toBe(1050);
  });

  it('keeps no distance from what lies on the map, beside its way or far beyond it', () => {
    const onMap = { x: 0, y: 0, width: 1000, height: 750 };
    const beside = { x: 1000, y: 800, width: 100, height: 100 };
    const beyond = { x: 0, y: 2000, width: 1000, height: 50 };

    expect(benchRect(floor, [onMap, beside, beyond]).y).toBe(800);
  });

  it('lies in the middle of a table wider than a bench may be', () => {
    const wide = { ...floor, maxX: 5000 };

    expect(benchRect(wide, [])).toMatchObject({ width: WIDEST_BENCH, x: 1500 });
  });
});

describe('stageRect()', () => {
  it('starts from the cell of the point', () => {
    expect(stageRect(floor, { x: 130, y: 160 })).toEqual({ x: 100, y: 150, width: 6, height: 3 });
  });

  it('is moved in where it would hang over the edge', () => {
    expect(stageRect(floor, { x: 990, y: 740 })).toEqual({ x: 700, y: 600, width: 6, height: 3 });
    expect(stageRect(floor, { x: -40, y: -10 })).toMatchObject({ x: 0, y: 0 });
  });

  it('is no larger than the table', () => {
    const small = { ...floor, maxX: 200, maxY: 100 };

    expect(stageRect(small, { x: 150, y: 60 })).toEqual({ x: 0, y: 0, width: 4, height: 2 });
  });
});
