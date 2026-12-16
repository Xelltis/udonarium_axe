import {
  hexCellCenter,
  hexCircumradius,
  hexSpacing,
  hexStartAngle,
  hexVertices,
} from '@axe/domain/tabletop/hex-geometry';
import { BoardSkirt } from '@axe/infrastructure/table-3d/board-skirt';

describe('BoardSkirt', () => {
  const board = { box: { x: 0, y: 0, width: 200, height: 100 }, hexes: null };
  /** The corners of the triangles laid, each as its x, its height and its y on the board. */
  const points = (skirt: BoardSkirt) => {
    const at = skirt.mesh.geometry.getAttribute('position');
    return Array.from({ length: at?.count ?? 0 }, (_, index) => [at.getX(index), at.getY(index), at.getZ(index)]);
  };

  it('lies unseen a little under the floor, round the board and nowhere over it', () => {
    const skirt = new BoardSkirt();
    skirt.lay(board, true);
    const laid = points(skirt);

    expect(skirt.mesh.visible).toBe(true);
    expect((skirt.mesh.material as { colorWrite: boolean }).colorWrite).toBe(false);
    expect(laid.every(([, height]) => height < 0 && height > -10)).toBe(true);
    expect(laid.some(([x, , y]) => x > 0 && x < 200 && y > 0 && y < 100)).toBe(false);
    for (const corner of [
      [0, 0],
      [200, 0],
      [0, 100],
      [200, 100],
    ])
      expect(laid.some(([x, , y]) => x === corner[0] && y === corner[1])).toBe(true);
    skirt.dispose();
  });

  it('faces up, so that it hides what is under it from an eye looking down', () => {
    const skirt = new BoardSkirt();
    skirt.lay(board, true);
    const laid = points(skirt);
    for (let at = 0; at < laid.length; at += 3) {
      const [[ax, , az], [bx, , bz], [cx, , cz]] = laid.slice(at, at + 3);
      expect((bz - az) * (cx - ax) - (bx - ax) * (cz - az)).toBeGreaterThan(0);
    }
    skirt.dispose();
  });

  it('is taken away once nothing is sunk', () => {
    const skirt = new BoardSkirt();
    skirt.lay(board, true);
    skirt.lay(board, false);

    expect(skirt.mesh.visible).toBe(false);
    skirt.dispose();
  });

  it.each([true, false])(
    'fills the notches along the edge of a board of hexes, and covers none of them (flat-topped %s)',
    (flat) => {
      const size = 50;
      const s = hexCircumradius(size);
      const { colSpacing, rowSpacing } = hexSpacing(size, flat);
      const cells = Array.from({ length: 12 }, (_, at) => [at % 4, Math.floor(at / 4)]);
      const middles = cells.map(([col, row]) => hexCellCenter(col, row, colSpacing, rowSpacing, flat));
      const hexes = middles.map(({ x, y }) => hexVertices(x, y, s, hexStartAngle(flat)));
      const all = hexes.flat();
      const [left, top] = [Math.min(...all.map(({ x }) => x)), Math.min(...all.map(({ y }) => y))];
      const [right, foot] = [Math.max(...all.map(({ x }) => x)), Math.max(...all.map(({ y }) => y))];
      const skirt = new BoardSkirt();
      skirt.lay({ box: { x: left, y: top, width: right - left, height: foot - top }, hexes }, true);
      const laid = points(skirt);
      const onSheet = (x: number, y: number) => {
        for (let at = 0; at < laid.length; at += 3) {
          const [a, b, c] = laid.slice(at, at + 3);
          const turn = ([x1, , y1]: number[], [x2, , y2]: number[]) => (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1);
          const turns = [turn(a, b), turn(b, c), turn(c, a)];
          expect((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])).toBeGreaterThan(0);
          if (turns.every((one) => one <= 0)) return true;
        }
        return false;
      };
      const onBoard = (x: number, y: number, reach: number) =>
        middles.some((middle) => Math.hypot(middle.x - x, middle.y - y) < reach);

      let [notches, floor] = [0, 0];
      for (let x = left + 1; x < right; x += 7) {
        for (let y = top + 1; y < foot; y += 7) {
          if (onBoard(x, y, size / 2 - 1)) {
            floor++;
            expect(onSheet(x, y), `${x},${y}`).toBe(false);
          } else if (!onBoard(x, y, s + 1)) {
            notches++;
            expect(onSheet(x, y), `${x},${y}`).toBe(true);
          }
        }
      }
      expect(Math.min(notches, floor)).toBeGreaterThan(5);
      skirt.dispose();
    }
  );
});
