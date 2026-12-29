import { qrCodeOf } from '@axe/core/util/qr-code';

const drawn = (squares: boolean[][]) => squares.map((row) => row.map((isDark) => (isDark ? '#' : '.')).join(''));

describe('qrCodeOf', () => {
  // Read back with a reader of its own as it was written; the squares are kept here as they were then.
  it('writes the squares a reader read back', () => {
    expect(drawn(qrCodeOf('axe')!)).toEqual([
      '#######...#.#.#######',
      '#.....#..##.#.#.....#',
      '#.###.#.#.#...#.###.#',
      '#.###.#.##.##.#.###.#',
      '#.###.#.###.#.#.###.#',
      '#.....#.#..#..#.....#',
      '#######.#.#.#.#######',
      '........##...........',
      '#.#####..###..#####..',
      '##.##...#.#####....##',
      '.##.#.###...#.##..##.',
      '.#.###..##.####..###.',
      '.#....###...#..#.....',
      '........##..#..#.##.#',
      '#######..#.#.#..####.',
      '#.....#.###....##.###',
      '#.###.#.####.#..#.#..',
      '#.###.#.#.#####..#...',
      '#.###.#.###.#.##.....',
      '#.....#..#.####..#...',
      '#######.###.#..#..##.',
    ]);
  });

  it('is as large as the words need, up to the largest it writes', () => {
    const sizeOf = (length: number) => ((qrCodeOf('x'.repeat(length))?.length ?? 0) - 17) / 4;
    expect([14, 15, 106, 107, 666].map(sizeOf)).toEqual([1, 2, 6, 7, 20]);
    expect(qrCodeOf('x'.repeat(667))).toBeNull();
  });

  it('counts letters by the bytes they take', () => {
    expect(qrCodeOf('あ'.repeat(222))).not.toBeNull();
    expect(qrCodeOf('あ'.repeat(223))).toBeNull();
  });

  it('has the three corners a reader looks for', () => {
    const rows = drawn(qrCodeOf('https://axe.example/')!);
    const corner = ['#######', '#.....#', '#.###.#', '#.###.#', '#.###.#', '#.....#', '#######'];
    const at = (x: number, y: number) => corner.map((_, row) => rows[y + row].slice(x, x + 7));
    const far = rows.length - 7;
    for (const [x, y] of [
      [0, 0],
      [far, 0],
      [0, far],
    ]) {
      expect(at(x, y)).toEqual(corner);
    }
  });
});
