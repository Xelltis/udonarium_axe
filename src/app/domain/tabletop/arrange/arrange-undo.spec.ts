import { PiecePlace, placeChanges, placesToPutBack } from '@axe/domain/tabletop/arrange/arrange-undo';

const at = (x: number, y: number, z = 0, surface?: string): PiecePlace => ({
  x,
  y,
  z,
  ...(surface ? { surface } : {}),
});

describe('putting lined up pieces back', () => {
  it('notes the pieces whose place changed, and only those', () => {
    const before = new Map([
      ['moved', at(0, 0, 30)],
      ['stayed', at(100, 100)],
    ]);
    const after = new Map([
      ['moved', at(50, 0)],
      ['stayed', at(100, 100)],
    ]);

    expect(placeChanges(before, after)).toEqual([{ identifier: 'moved', before: at(0, 0, 30), after: at(50, 0) }]);
  });

  it('counts a piece taken off a wall onto the floor as moved', () => {
    const changes = placeChanges(new Map([['hung', at(0, 0, 0, 'wall-n')]]), new Map([['hung', at(0, 0)]]));

    expect(changes).toHaveLength(1);
  });

  it('puts back each piece still where it was left, and leaves one somebody has moved since', () => {
    const changes = [
      { identifier: 'still', before: at(0, 0, 30), after: at(50, 0) },
      { identifier: 'moved since', before: at(0, 50), after: at(100, 0) },
      { identifier: 'gone', before: at(0, 100), after: at(150, 0) },
    ];
    const now = new Map([
      ['still', at(50, 0)],
      ['moved since', at(200, 200)],
    ]);

    expect(placesToPutBack(changes, (identifier) => now.get(identifier) ?? null)).toEqual([
      { identifier: 'still', place: at(0, 0, 30) },
    ]);
  });
});
