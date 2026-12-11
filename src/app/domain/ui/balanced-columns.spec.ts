import { balancedColumns } from '@axe/domain/ui/balanced-columns';

describe('balancedColumns', () => {
  const cell = 100;
  const gap = 2;

  it('stands every cell in one row where they fit', () => {
    expect(balancedColumns(9, 916, cell, gap)).toBe(9);
  });

  it('splits nine cells five and four rather than leaving one alone', () => {
    expect(balancedColumns(9, 915, cell, gap)).toBe(5);
    expect(balancedColumns(9, 508, cell, gap)).toBe(5);
  });

  it('stands nine cells three by three where five do not fit', () => {
    expect(balancedColumns(9, 507, cell, gap)).toBe(3);
    expect(balancedColumns(9, 304, cell, gap)).toBe(3);
  });

  it('falls to two columns where three do not fit', () => {
    expect(balancedColumns(9, 303, cell, gap)).toBe(2);
  });

  it('stands the cells one under another where not even two fit', () => {
    expect(balancedColumns(9, 201, cell, gap)).toBe(1);
    expect(balancedColumns(9, 50, cell, gap)).toBe(1);
  });

  it('never leaves a last row of one where more rows of the same count would be fuller', () => {
    for (let width = 100; width <= 1000; width++) {
      const columns = balancedColumns(9, width, cell, gap);
      const rows = Math.ceil(9 / columns);
      expect(Math.ceil(9 / rows)).toBe(columns);
    }
  });

  it('keeps a single cell, or none, in one column', () => {
    expect(balancedColumns(1, 500, cell, gap)).toBe(1);
    expect(balancedColumns(0, 500, cell, gap)).toBe(1);
  });
});
