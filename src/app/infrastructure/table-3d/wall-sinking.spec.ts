import { cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { WALL_SINK_MS, WallSinking } from '@axe/infrastructure/table-3d/wall-sinking';

describe('WallSinking', () => {
  const grid = cellGridOf(4, 4, 50, GridType.SQUARE);
  const low = (...cells: [number, number][]) => ({
    grid,
    cells: new Set(cells.map(([x, y]) => cellIndexOf(grid, x, y))),
  });
  const middle = (x: number, y: number) => ({ x: x * 50 + 25, y: y * 50 + 25 });

  it('sinks the walls told of a little at a time, and holds still once they are down', () => {
    const sinking = new WallSinking();
    sinking.set(low([1, 1]));

    expect(sinking.advance(1000, true)).toBe(true);
    expect(sinking.shareOver([middle(1, 1)])).toBe(0);
    sinking.advance(1000 + WALL_SINK_MS / 2, true);
    expect(sinking.shareOver([middle(1, 1)])).toBeCloseTo(0.5);
    sinking.advance(1000 + WALL_SINK_MS, true);
    expect(sinking.shareOver([middle(1, 1)])).toBe(1);
    expect(sinking.advance(1000 + WALL_SINK_MS * 2, true)).toBe(false);
    expect(sinking.shareOver([middle(2, 1)])).toBe(0);
  });

  it('raises them again from where they had got to, however long the table stood still meanwhile', () => {
    const sinking = new WallSinking();
    sinking.set(low([1, 1]));
    sinking.advance(0, true);
    sinking.advance(WALL_SINK_MS, true);
    sinking.advance(WALL_SINK_MS + 1, true);
    sinking.set(null);

    sinking.advance(90_000, true);
    expect(sinking.shareOver([middle(1, 1)])).toBe(1);
    sinking.advance(90_000 + WALL_SINK_MS / 2, true);
    expect(sinking.shareOver([middle(1, 1)])).toBeCloseTo(0.5);
    sinking.advance(90_000 + WALL_SINK_MS, true);
    expect(sinking.level).toBe(true);
    expect(sinking.advance(90_000 + WALL_SINK_MS * 2, true)).toBe(false);
  });

  it('goes at once to where they are to be where nothing is to move by itself', () => {
    const sinking = new WallSinking();
    sinking.set(low([1, 1]));
    sinking.advance(0, false);

    expect(sinking.shareOver([middle(1, 1)])).toBe(1);
    sinking.set(null);
    sinking.advance(0, false);
    expect(sinking.level).toBe(true);
  });

  it('sinks what stands over several cells as far as the lowest of them', () => {
    const sinking = new WallSinking();
    sinking.set(low([1, 1]));
    sinking.advance(0, false);

    expect(sinking.shareOver([middle(0, 1), middle(1, 1)])).toBe(1);
    expect(sinking.shareOver([middle(0, 1)])).toBe(0);
  });

  it('is at once as it is to be on a board of other cells', () => {
    const sinking = new WallSinking();
    sinking.set(low([1, 1]));
    sinking.advance(0, false);
    const wider = cellGridOf(9, 4, 50, GridType.SQUARE);
    sinking.set({ grid: wider, cells: new Set([cellIndexOf(wider, 8, 2)]) });

    expect(sinking.shareOver([middle(8, 2)])).toBe(1);
    expect(sinking.shareOver([middle(1, 1)])).toBe(0);
  });

  it('says once that they moved as they went at once to where they are to be, for them to be drawn there', () => {
    const sinking = new WallSinking();
    sinking.set(low([1, 1]));
    sinking.advance(0, false);
    expect(sinking.advance(10, true)).toBe(false);
    const wider = cellGridOf(9, 4, 50, GridType.SQUARE);
    sinking.set({ grid: wider, cells: new Set([cellIndexOf(wider, 8, 2)]) });

    expect(sinking.advance(20, true)).toBe(true);
    expect(sinking.advance(30, true)).toBe(false);
  });
});
