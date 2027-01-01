import { SHADOW_CASTERS_LAYER } from '@axe/infrastructure/table-3d/sprite-layer';
import { SunkWalls } from '@axe/infrastructure/table-3d/sunk-walls';
import type { WallStand } from '@axe/infrastructure/table-3d/wall-placement';
import { BoxGeometry, Group, InstancedMesh, Matrix4, MeshBasicNodeMaterial, Vector3 } from 'three/webgpu';

describe('SunkWalls', () => {
  function walls(throwsShadow = true) {
    const group = new Group();
    const part = new InstancedMesh(new BoxGeometry(), new MeshBasicNodeMaterial(), 4);
    part.castShadow = true;
    const sunk = new SunkWalls(group, [part], throwsShadow, { areDrawn: true });
    const drawn = () => group.children as InstancedMesh[];
    return { group, part, sunk, drawn };
  }
  const stand = (fields: Partial<WallStand> = {}): WallStand => ({
    tall: new Matrix4().makeTranslation(10, 0, 20),
    low: new Matrix4().makeTranslation(10, -80, 20),
    over: [{ x: 10, y: 20 }],
    ...fields,
  });
  const heightOf = (mesh: InstancedMesh, index: number) => {
    const at = new Matrix4();
    mesh.getMatrixAt(index, at);
    return new Vector3().setFromMatrixPosition(at).y;
  };

  it('makes nothing until a wall sinks or is to be ready to, and what it made ready is what draws it then', () => {
    const { sunk, drawn } = walls();
    sunk.begin();
    sunk.end();
    expect(drawn()).toEqual([]);

    sunk.begin();
    sunk.ready(0);
    sunk.end();
    const made = drawn().slice();
    expect(made.map((mesh) => mesh.count)).toEqual([0, 0]);

    sunk.begin();
    sunk.add(0, stand(), 1);
    sunk.end();
    expect(drawn()).toEqual(made);
    expect(made.map((mesh) => mesh.count)).toEqual([1, 1]);
  });

  it('shows a wall as far down as it has sunk, while a copy of it only the lamps see throws its whole shadow', () => {
    const { sunk, drawn } = walls();
    sunk.begin();
    sunk.add(0, stand(), 0.5);
    sunk.end();
    const [shown, thrown] = drawn();

    expect([shown.count, heightOf(shown, 0)]).toEqual([1, -40]);
    expect([shown.castShadow, shown.receiveShadow, shown.layers.isEnabled(0)]).toEqual([false, false, true]);
    expect([thrown.count, heightOf(thrown, 0)]).toEqual([1, 0]);
    expect([thrown.castShadow, thrown.layers.isEnabled(0)]).toEqual([true, false]);
    expect(thrown.layers.isEnabled(SHADOW_CASTERS_LAYER)).toBe(true);
  });

  it('draws only what is added each time over, and nothing once all have come up again', () => {
    const { sunk, drawn } = walls();
    sunk.begin();
    sunk.add(0, stand(), 1);
    sunk.add(0, stand(), 1);
    sunk.end();
    expect(drawn().map((mesh) => mesh.count)).toEqual([2, 2]);

    sunk.begin();
    sunk.end();
    expect(drawn().map((mesh) => mesh.count)).toEqual([0, 0]);
  });

  it('throws no shadow of a wall that only shows drawn low, nor any for walls that throw none', () => {
    const { sunk, drawn } = walls();
    sunk.begin();
    sunk.add(0, stand({ onlyLow: true }), 1);
    sunk.end();
    expect(drawn().map((mesh) => mesh.count)).toEqual([1, 0]);

    const shadowless = walls(false);
    shadowless.sunk.begin();
    shadowless.sunk.add(0, stand(), 1);
    expect(shadowless.drawn()).toHaveLength(1);
  });

  it('takes what it made out of the scene as it goes', () => {
    const { sunk, drawn } = walls();
    sunk.add(0, stand(), 1);
    sunk.dispose();

    expect(drawn()).toEqual([]);
  });
});
