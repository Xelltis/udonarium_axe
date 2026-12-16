import { BoardSkirt } from '@axe/infrastructure/table-3d/board-skirt';

describe('BoardSkirt', () => {
  const box = { x: 0, y: 0, width: 200, height: 100 };
  /** The corners of the triangles laid, each as its x, its height and its y on the board. */
  const points = (skirt: BoardSkirt) => {
    const at = skirt.mesh.geometry.getAttribute('position');
    return Array.from({ length: at?.count ?? 0 }, (_, index) => [at.getX(index), at.getY(index), at.getZ(index)]);
  };

  it('lies unseen a little under the floor, round the board and nowhere over it', () => {
    const skirt = new BoardSkirt();
    skirt.lay(box, true);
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
    skirt.lay(box, true);
    const laid = points(skirt);
    for (let at = 0; at < laid.length; at += 3) {
      const [[ax, , az], [bx, , bz], [cx, , cz]] = laid.slice(at, at + 3);
      expect((bz - az) * (cx - ax) - (bx - ax) * (cz - az)).toBeGreaterThan(0);
    }
    skirt.dispose();
  });

  it('is taken away once nothing is sunk', () => {
    const skirt = new BoardSkirt();
    skirt.lay(box, true);
    skirt.lay(box, false);

    expect(skirt.mesh.visible).toBe(false);
    skirt.dispose();
  });
});
