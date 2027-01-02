import { cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { renderRoomMarks, type RoomMarks } from '@axe/infrastructure/map-editor/render-rooms';

const NONE: RoomMarks = { draft: null, picked: null, over: null };

/** Something to draw on that counts the lines of each stroke and writes down what is written on it. */
function drawnOn(): { ctx: CanvasRenderingContext2D; strokes: number[]; written: string[]; fills: number } {
  let lines = 0;
  const drawn = { ctx: null as unknown as CanvasRenderingContext2D, strokes: [] as number[], written: [] as string[] };
  const seen = { ...drawn, fills: 0 };
  const acts: Record<string, (...args: never[]) => void> = {
    beginPath: () => (lines = 0),
    lineTo: () => lines++,
    stroke: () => seen.strokes.push(lines),
    fill: () => seen.fills++,
    fillText: (text: string) => seen.written.push(text),
  };
  const kept: Record<string, unknown> = {};
  seen.ctx = new Proxy(kept, { get: (_, name: string) => kept[name] ?? acts[name] ?? (() => {}) }) as never;
  return seen;
}

describe('renderRoomMarks()', () => {
  it('draws nothing where nothing is begun, picked or pointed at', () => {
    const drawn = drawnOn();
    renderRoomMarks(drawn.ctx, NONE, cellGridOf(10, 8, 50, GridType.SQUARE));
    expect([drawn.fills, drawn.strokes, drawn.written]).toEqual([0, [], []]);
  });

  it.each([
    [GridType.SQUARE, 14],
    [GridType.HEX_VERTICAL, 26],
    [GridType.HEX_HORIZONTAL, 26],
  ])('draws one line round all of the cells of a room, and none between them, on a grid of kind %s', (type, sides) => {
    const grid = cellGridOf(10, 8, 50, type);
    const cells = [2, 3, 4].flatMap((row) => [2, 3, 4, 5].map((col) => cellIndexOf(grid, col, row)));
    const drawn = drawnOn();
    renderRoomMarks(drawn.ctx, { ...NONE, picked: new Set(cells) }, grid);
    expect(drawn.strokes).toEqual([sides]);
  });

  it('writes how large the room being drawn is over it', () => {
    const drawn = drawnOn();
    const draft = { edge: [0, 1, 2, 10, 12, 20, 21, 22], inside: [11], size: '3×3', isTooSmall: false };
    renderRoomMarks(drawn.ctx, { ...NONE, draft }, cellGridOf(10, 8, 50, GridType.SQUARE));
    expect(drawn.written).toEqual(['3×3']);
  });
});
