import { readPieceGaugeNames } from '@axe/domain/character/piece-gauge';
import { parseItemNames } from '@axe/domain/data/item-names';
import { parseMoveRangeElementNames } from '@axe/domain/tabletop/move/move-cells';

describe('parseItemNames()', () => {
  it('splits at commas, trims each name and drops the blank ones, keeping a name written twice', () => {
    expect(parseItemNames(' 移動 ,,Speed, ,移動')).toEqual(['移動', 'Speed', '移動']);
    expect(parseItemNames('')).toEqual([]);
  });

  it('is how every list of item names a room keeps is read', () => {
    const written = ' HP ,MP,, HP ,　SAN';

    expect(parseMoveRangeElementNames(written)).toEqual(parseItemNames(written));
    expect([...readPieceGaugeNames(written)]).toEqual([...new Set(parseItemNames(written))]);
  });
});
