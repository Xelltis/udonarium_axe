import { flameOf, flamePlacedAt, flamePlacementOf, flameTurnTo } from '@axe/infrastructure/table-3d/flame-placement';
import { Euler, Matrix4, Object3D, Vector3 } from 'three/webgpu';

/** A camera turned round the table and tipped down to it, in degrees. */
function camera(yaw: number, down: number): Matrix4 {
  return new Matrix4().makeRotationFromEuler(new Euler((-down * Math.PI) / 180, (yaw * Math.PI) / 180, 0, 'YXZ'));
}

function facing(turn: Matrix4): number[] {
  return new Vector3(0, 0, 1)
    .transformDirection(turn)
    .toArray()
    .map((value) => Math.round(value * 100) / 100 + 0);
}

describe('flameOf', () => {
  it('reads the flame a mesh is drawn as from its node, or from one it hangs from', () => {
    const node = new Object3D();
    const mesh = new Object3D();
    node.add(mesh);
    node.userData = { flame: [0, 1, 0], sway: 1.5, near: 0.1 };

    expect(flameOf(mesh)).toEqual({ at: new Vector3(0, 1, 0), sway: 1.5, near: 0.1 });
    node.userData = { flame: [0, 1, 0] };
    expect(flameOf(mesh)).toEqual({ at: new Vector3(0, 1, 0), sway: 1, near: 0 });
  });

  it('finds none where none is named, nor where no point it burns from is', () => {
    const node = new Object3D();
    expect(flameOf(node)).toBeNull();
    node.userData = { flame: [0, 1] };
    expect(flameOf(node)).toBeNull();
    node.userData = { flame: true };
    expect(flameOf(node)).toBeNull();
  });
});

describe('flameTurnTo', () => {
  it('stands a flame upright facing an eye that looks level at it from any side', () => {
    expect(facing(flameTurnTo(camera(0, 0)))).toEqual([0, 0, 1]);
    expect(facing(flameTurnTo(camera(90, 10)))).toEqual([1, 0, 0]);
    expect(facing(flameTurnTo(null))).toEqual([0, 0, 1]);
  });

  it('leans it back to an eye that looks down on it, not all the way for one overhead', () => {
    const [, tipped] = facing(flameTurnTo(camera(0, 60)));
    const [, overhead, south] = facing(flameTurnTo(camera(0, 90)));

    expect(tipped).toBeGreaterThan(0.2);
    expect(overhead).toBeGreaterThan(tipped);
    expect(south).toBeGreaterThan(0.5);
  });
});

describe('flamePlacedAt', () => {
  const flame = flamePlacementOf(
    new Matrix4().makeTranslation(100, 0, 200).multiply(new Matrix4().makeScale(50, 50, 50)),
    new Matrix4(),
    { at: new Vector3(0, 1, 0), sway: 1, near: 0 },
    0
  );
  const drawn = (y: number, timeMs: number) =>
    new Vector3(0, y, 0).applyMatrix4(flamePlacedAt(flame, new Matrix4(), timeMs));

  it('keeps the foot of a flame where it burns and sways its top a little to either side of it', () => {
    const tops = Array.from({ length: 60 }, (_, index) => drawn(2, index * 100));

    for (let timeMs = 0; timeMs < 3000; timeMs += 250) expect(drawn(1, timeMs).toArray()).toEqual([100, 50, 200]);
    expect(Math.min(...tops.map((top) => top.x))).toBeLessThan(99);
    expect(Math.max(...tops.map((top) => top.x))).toBeGreaterThan(101);
    for (const top of tops) {
      expect(Math.abs(top.x - 100)).toBeLessThan(6);
      expect(Math.abs(top.y - 100)).toBeLessThan(7);
    }
  });

  it('is drawn the same whenever a moment is drawn', () => {
    expect(flamePlacedAt(flame, new Matrix4(), 1234)).toEqual(flamePlacedAt(flame, new Matrix4(), 1234));
  });
});
