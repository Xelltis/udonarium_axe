import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { type MapLook, renderLooks } from '@axe/infrastructure/map-editor/render-looks';

describe('renderLooks()', () => {
  it('fills what each look covers, and shows its picture in the middle of it once it has come', () => {
    const drawn: number[][] = [];
    let fills = 0;
    const kept: Record<string, unknown> = {};
    const acts: Record<string, (...args: never[]) => void> = {
      fill: () => fills++,
      drawImage: (_: unknown, ...at: number[]) => drawn.push(at),
    };
    const ctx = new Proxy(kept, { get: (_, name: string) => kept[name] ?? acts[name] ?? (() => {}) }) as never;
    const look = (kind: MapLook['kind'], col: number, width: number): MapLook => ({
      ...{ kind, color: '', cells: new Set([col, col + 1]) },
      box: { col, row: 1, width, height: 2 },
    });
    const picture = { width: 160, height: 120 } as HTMLImageElement;

    renderLooks(ctx, [look('circle', 0, 2), look('fog', 5, 1)], cellGridOf(10, 8, 50, GridType.SQUARE), ({ kind }) =>
      kind === 'circle' ? picture : null
    );

    expect(fills).toBe(2);
    expect(drawn).toHaveLength(1);
    const [x, y, width, height] = drawn[0];
    expect([x + width / 2, y + height / 2]).toEqual([50, 100]);
    expect(width / height).toBeCloseTo(4 / 3, 6);
  });
});
