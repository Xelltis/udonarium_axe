import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import {
  type FacadePart,
  facadePartOf,
  facadePlacementsOf,
  type KitLook,
  type KitRole,
} from '@axe/infrastructure/table-3d/facade-placement';
import { Matrix4, Object3D, Vector3 } from 'three/webgpu';

const CELL = 50;

/** A building so many cells wide, deep and tall, its foot so many cells up. */
function building(wide: number, deep: number, tall: number, foot = 0, owner = 'building'): TableWorldModel {
  return {
    owner,
    heightPx: tall * CELL,
    altitudePx: foot * CELL,
    boxPx: { widthPx: wide * CELL, depthPx: deep * CELL, cellPx: CELL },
  } as TableWorldModel;
}

function part(role: KitRole, look: Partial<KitLook> = {}): FacadePart {
  return { within: new Matrix4(), role, look: { face: 0, odds: 1, isDoor: false, runsUp: false, ...look } };
}

/** Where each copy of a part stands, in cells, rounded to a tenth of one. */
function placed(model: TableWorldModel, parts: readonly FacadePart[], round?: number): number[][][] {
  return facadePlacementsOf(model, { parts, round }, new Matrix4()).map((copies) =>
    copies.map((at) => {
      const { x, y, z } = new Vector3().setFromMatrixPosition(at);
      return [x, y, z].map((value) => Math.round((value / CELL) * 10) / 10 + 0);
    })
  );
}

describe('facadePartOf()', () => {
  it('reads the part, the look and how it is dealt out from the nearest node that names one', () => {
    const node = new Object3D();
    node.userData = { part: 'base', look: 2, odds: 0.5, door: true, runs: 'up' };
    const mesh = new Object3D();
    node.add(mesh);

    expect(facadePartOf(mesh)).toEqual({ role: 'base', look: { face: 2, odds: 0.5, isDoor: true, runsUp: true } });
  });

  it('takes a mesh that says nothing, or names no part of a kit, for the only look of the wall', () => {
    const mesh = new Object3D();
    mesh.userData = { part: 'chimney', look: 3 };

    expect(facadePartOf(mesh)).toEqual({ role: 'wall', look: { face: 0, odds: 1, isDoor: false, runsUp: false } });
  });
});

describe('facadePlacementsOf()', () => {
  it('has a street storey of its own where it stands on the ground, and a topmost of its own', () => {
    const kit = [part('wall'), part('base'), part('crown')];
    const heights = (copies: number[][]) => new Set(copies.map(([, y]) => y));
    const [walls, bases, crowns] = placed(building(2, 1, 4), kit);

    expect([walls.length, bases.length, crowns.length]).toEqual([12, 6, 6]);
    expect([...heights(bases), ...heights(crowns)]).toEqual([0, 3]);
    const [upper, none, top] = placed(building(2, 1, 4, 2), kit);
    expect([upper.length, none.length, top.length]).toEqual([18, 0, 6]);
  });

  it('keeps a building of one storey on the ground to its street storey, and goes without parts a kit has not', () => {
    const [, bases, crowns] = placed(building(2, 2, 1), [part('wall'), part('base'), part('crown')]);
    expect([bases.length, crowns.length]).toEqual([8, 0]);
    expect(placed(building(2, 2, 3), [part('wall')])[0].length).toBe(24);
  });

  it('stands a door in the middle of each side, and never anywhere else', () => {
    const [shops, doors] = placed(building(3, 5, 2), [
      part('base'),
      part('base', { face: 1, isDoor: true }),
      part('wall'),
    ]);

    expect(shops.length).toBe(12);
    expect(doors).toHaveLength(4);
    expect(new Set(doors.map(([x, , z]) => `${x},${z}`))).toEqual(new Set(['0,2.5', '0,-2.5', '1.5,0', '-1.5,0']));
  });

  it('deals the looks out by their odds, the same for one building every time and another way for the next', () => {
    const kit = [part('wall'), part('wall', { face: 1, odds: 3 }), part('wall', { face: 2, odds: 0 })];
    const counts = (owner: string) => placed(building(10, 10, 10, 0, owner), kit);
    const [rare, common, never] = counts('one');

    expect(rare.length + common.length).toBe(400);
    expect(common.length).toBeGreaterThan(rare.length * 2);
    expect(never.length).toBe(0);
    expect(counts('one')).toEqual(counts('one'));
    expect(counts('two')).not.toEqual(counts('one'));
  });

  it('hangs a look that runs up on every storey of the bays it is dealt to', () => {
    const kit = [
      part('wall', { odds: 2 }),
      part('wall', { face: 1, runsUp: true }),
      part('wall', { face: 2, runsUp: true }),
    ];
    const [, signs, others] = placed(building(8, 8, 5), kit);
    const bays = new Map<string, number>();
    for (const [x, , z] of [...signs, ...others]) bays.set(`${x},${z}`, (bays.get(`${x},${z}`) ?? 0) + 1);

    expect(bays.size).toBeGreaterThan(3);
    expect(new Set(bays.values())).toEqual(new Set([5]));
    expect(signs.length * others.length).toBeGreaterThan(0);
  });

  it('stands a corner up each of the four, with its own at the foot and the top where the kit has them', () => {
    const [corners, feet, tops] = placed(building(2, 4, 5), [part('corner'), part('baseCorner'), part('crownCorner')]);

    expect([corners.length, feet.length, tops.length]).toEqual([12, 4, 4]);
    expect(new Set(feet.map(([x, , z]) => `${x},${z}`))).toEqual(new Set(['1,2', '1,-2', '-1,-2', '-1,2']));
  });

  it('turns a corner made for the south-east to face out of the one it stands at', () => {
    const [corners] = facadePlacementsOf(building(2, 2, 1), { parts: [part('corner')] }, new Matrix4());
    const inside = corners.map((at) => new Vector3(-0.5, 0, -0.5).applyMatrix4(at));

    expect(inside.every(({ x, z }) => Math.abs(x) < CELL && Math.abs(z) < CELL)).toBe(true);
  });

  it('keeps the walls, the roof and the parapet clear of round corners, which have parts of their own', () => {
    const kit = [part('wall'), part('corner'), part('roof'), part('roofCorner'), part('cap'), part('capCorner')];
    const [walls, corners, roofs, roofCorners, caps, capCorners] = placed(building(4, 3, 2), kit, 0.5);

    expect(walls.length).toBe((3 + 2) * 2 * 2);
    expect([corners.length, roofCorners.length, capCorners.length]).toEqual([8, 4, 4]);
    expect(caps.length).toBe(10);
    expect(roofs.length).toBe(4 * 2 + 3 * 2);
  });

  it('draws round corners smaller on a block too narrow for them, until they meet', () => {
    const [walls, corners] = facadePlacementsOf(
      building(0.6, 0.6, 1),
      { parts: [part('wall'), part('corner')], round: 0.5 },
      new Matrix4()
    );

    expect(walls).toEqual([]);
    expect(new Vector3().setFromMatrixScale(corners[0]).x).toBeCloseTo(0.6 * CELL);
  });

  it('lays one lid over the whole of it, turned one way or another by the building', () => {
    const lids = Array.from({ length: 24 }, (_unused, at) =>
      facadePlacementsOf(building(4, 2, 1, 0, `hut${at}`), { parts: [part('lid')] }, new Matrix4())
    );
    const spans = lids.map(([[at]]) => {
      const [one, other] = [new Vector3(-0.5, 0, -0.5), new Vector3(0.5, 0, 0.5)].map((point) =>
        point.applyMatrix4(at)
      );
      return [Math.abs(one.x - other.x), Math.abs(one.z - other.z)].map(Math.round);
    });

    expect(lids.every(([copies]) => copies.length === 1)).toBe(true);
    for (const span of spans) expect(span).toEqual([200, 100]);
    expect(new Set(lids.map(([[at]]) => at.elements.map(Math.round).join())).size).toBeGreaterThan(3);
  });

  it('stands two buildings of one height a hair apart, neither taller than its block', () => {
    const tops = ['one', 'two', 'three'].map(
      (owner) =>
        facadePlacementsOf(building(1, 1, 6, 0, owner), { parts: [part('roof')] }, new Matrix4())[0][0].elements[13]
    );

    expect(new Set(tops).size).toBe(3);
    for (const top of tops) {
      expect(top).toBeLessThanOrEqual(300);
      expect(top).toBeGreaterThan(297);
    }
  });
});
