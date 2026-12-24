import type { HandTurn } from '@axe/application/adventure/hand-turn.service';
import type { WallDrawn, WallShove } from '@axe/domain/rules5e/wall-hand';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { wallLayersOf } from '@axe/features/dungeon-run/wall-chips/wall-marks';

const grid: CellGrid = { type: GridType.SQUARE, cols: 10, rows: 6, sizePx: 50 };
const turn = { battle: { fighters: [{ id: 'foe', at: 23, span: 1 }] }, board: { grid } } as unknown as HandTurn;
const shove: WallShove = { who: 'foe', offers: [13, 33], to: 13 };
const drawn = (more: Partial<WallDrawn> = {}): WallDrawn => ({
  laid: { points: [22, 24] },
  cells: [22, 23, 24],
  band: [],
  isOfPanels: false,
  isSpent: false,
  pushed: [],
  lifted: [],
  caught: [],
  isReady: true,
  ...more,
});
const layersOf = (now: WallDrawn | null, stage: 'draw' | 'push' = 'draw', pushing: WallShove | null = null) =>
  wallLayersOf(turn, { drawn: () => now, stage: () => stage, pushing: () => pushing } as never, () => 0);

describe('wallLayersOf', () => {
  it('lays nothing down before the wall is begun', () => {
    expect(layersOf(null)).toEqual([]);
  });

  it('lays down the cells of it and a mark at each point pressed, and the side of it that burns besides', () => {
    const plain = layersOf(drawn());
    const circles = plain.flatMap(({ marks }) => marks).filter(({ kind }) => kind === 'circle');
    expect(circles.map((one) => 'x' in one && [one.x, one.y])).toEqual([
      [125, 125],
      [225, 125],
    ]);
    expect(layersOf(drawn({ band: [12, 13, 14] })).length).toBeGreaterThan(plain.length);
  });

  it('points an arrow to each place the one to be pushed next may go, and to where one told of goes', () => {
    const heads = (now: ReturnType<typeof layersOf>) =>
      now.flatMap(({ marks }) => marks).filter((mark) => mark.kind === 'line' && mark.points.length === 3).length;
    const cut = drawn({ pushed: [shove] });
    expect(heads(layersOf(cut))).toBe(0);
    expect(heads(layersOf(cut, 'push', shove))).toBe(2);
    expect(heads(layersOf(cut, 'push', null))).toBe(1);
  });
});
