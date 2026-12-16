import { PIECE_MODEL_AS_MADE } from '@axe/domain/tabletop/piece-model';
import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import type { WallArm } from '@axe/domain/tabletop/world/wall-joins';
import {
  isWallKit,
  joinedPlacementsOf,
  type KitPart,
  kitPartOf,
  type WallKit,
  wallStandsOf,
} from '@axe/infrastructure/table-3d/wall-placement';
import { Group, Matrix4, Mesh, Vector3 } from 'three/webgpu';

describe('a joined wall drawn out of a kit of many parts', () => {
  /** A kit of these parts, told by their order. */
  const kitOf = (...parts: (KitPart & { swing?: { hinge: Vector3; deg: number } })[]): WallKit => ({
    bays: 4,
    parts: parts.map(({ swing, ...kit }) => ({ within: new Matrix4(), kit, ...(swing ? { swing } : {}) })),
  });
  const block = (fields: Partial<TableWorldModel>): TableWorldModel => ({
    owner: 'wall',
    kind: 'terrain',
    url: 'blob:wall',
    model: { identifier: 'wall', scale: 1, turnDeg: 0, idle: '', walk: '', ...PIECE_MODEL_AS_MADE },
    foot: { x: 125, y: 75, z: 0 },
    footprintPx: 50,
    heightPx: 100,
    boxPx: { widthPx: 50, depthPx: 50, cellPx: 50 },
    rotateDeg: 0,
    rollDeg: 0,
    pivotPx: 0,
    altitudePx: 0,
    walking: false,
    ...fields,
  });
  const cell = (x: number, y: number, ...arms: WallArm[]) => ({ x, y, arms });
  const arm = (deg: number, more: Partial<WallArm> = {}): WallArm => ({ deg, lengthPx: 25, ...more });
  const at = (matrix: Matrix4, x: number, y: number, z: number) => {
    const point = new Vector3(x, y, z).applyMatrix4(matrix);
    return [point.x, point.y, point.z].map((value) => Math.round(value * 1000) / 1000 + 0);
  };

  it('draws each stretch as the look it wears, and as the plain wall for a look the kit has no part for', () => {
    const kit = kitOf({ look: '' }, { look: 'grate' });
    const model = block({ joins: [cell(125, 75, arm(0, { look: 'grate' }), arm(180), arm(90, { look: 'ruin' }))] });

    const [plain, grate] = joinedPlacementsOf(model, kit);

    expect(plain.map((matrix) => at(matrix, 0.5, 0, 0))).toEqual([
      [100, 0, 75],
      [125, 0, 100],
    ]);
    expect(grate.map((matrix) => at(matrix, 0.5, 0, 0))).toEqual([[150, 0, 75]]);
  });

  it('deals the pictures of the plain wall out over the stretches, the two halves of one always alike', () => {
    const kit = kitOf({ look: '', of: [0, 1, 2] }, { look: '', of: [3] });
    const row = Array.from({ length: 41 }, (_, index) =>
      cell(25 + index * 50, 75, ...(index < 40 ? [arm(0)] : []), ...(index > 0 ? [arm(180)] : []))
    );

    const [arches, stones] = joinedPlacementsOf(block({ joins: row }), kit);
    const ends = stones.map((matrix) => at(matrix, 0.5, 0, 0)[0]);

    expect(arches.length + stones.length).toBe(80);
    expect(stones.length).toBeGreaterThan(4);
    expect(stones.length).toBeLessThan(40);
    for (const end of new Set(ends)) expect(ends.filter((other) => other === end)).toHaveLength(2);
  });

  it('reaches out to no door or arch where the kit draws them whole, and out to one where it has none', () => {
    const model = block({ joins: [cell(125, 75, arm(0, { gap: true }), arm(180))] });

    expect(joinedPlacementsOf(model, kitOf({ look: '' }, { look: 'door' }))[0]).toHaveLength(1);
    expect(joinedPlacementsOf(model, kitOf({ look: '' }))[0]).toHaveLength(2);
  });

  it('spans a gap with the arch made as wide as it, from the middle of one wall to the middle of the next', () => {
    const kit = kitOf({ look: '' }, { look: 'arch', cells: 1 }, { look: 'arch', cells: 3 });
    const model = block({ altitudePx: 55, heightPx: 45, gap: { look: 'arch', cells: 3, deg: 90 } });

    const [plain, narrow, wide] = joinedPlacementsOf(model, kit);

    expect([plain, narrow]).toEqual([[], []]);
    expect(at(wide[0], 2, 0, 0)).toEqual([125, 0, 175]);
    expect(at(wide[0], 0, 1, 0)).toEqual([125, 100, 75]);
  });

  it('leaves the wider arches of a kit out of a narrow gap', () => {
    const kit = kitOf({ look: 'arch', cells: 1 }, { look: 'arch', cells: 3 });

    const [narrow, wide] = joinedPlacementsOf(block({ gap: { look: 'arch', cells: 1, deg: 0 } }), kit);

    expect(at(narrow[0], 1, 0, 0)).toEqual([175, 0, 75]);
    expect(wide).toEqual([]);
  });

  it('stretches the widest arch it has over a gap wider than any', () => {
    const kit = kitOf({ look: 'arch', cells: 1 }, { look: 'arch', cells: 3 });

    const [narrow, wide] = joinedPlacementsOf(block({ gap: { look: 'arch', cells: 5, deg: 0 } }), kit);

    expect(narrow).toEqual([]);
    expect(at(wide[0], 2, 0, 0)).toEqual([275, 0, 75]);
  });

  it('swings the leaves of a door open about their hinges, its frame standing', () => {
    const kit = kitOf({ look: 'door' }, { look: 'door', swing: { hinge: new Vector3(-0.4, 0, 0), deg: 90 } });
    const open = { open: true, shiftX: 9, shiftY: 9, turnDeg: 80, liftPx: 0 };
    const model = block({ gap: { look: 'door', cells: 1, deg: 0 }, door: open });

    const [[frame], [leaf]] = joinedPlacementsOf(model, kit);

    expect(at(frame, 1, 0, 0)).toEqual([175, 0, 75]);
    expect(at(leaf, -0.4, 0, 0)).toEqual([105, 0, 75]);
    expect(at(leaf, 0, 0, 0)).toEqual([105, 0, 55]);
  });

  it('sinks a wall drawn low until only its top shows, a low one not at all', () => {
    const kit = kitOf({ hub: true }, { look: '' });
    const joins = [cell(125, 75, arm(0))];

    const [[hub], [run]] = wallStandsOf(block({ joins }), kit);

    expect(at(hub.low!, 0, 1, 0)).toEqual([125, 17, 75]);
    expect(at(run.low!, 0, 1, 0)).toEqual([125, 17, 75]);
    expect(hub.over).toEqual([{ x: 125, y: 75 }]);
    expect(run.over).toEqual([
      { x: 125, y: 75 },
      { x: 175, y: 75 },
    ]);
    expect(wallStandsOf(block({ joins, heightPx: 50 }), kit)[0][0].low).toBeNull();
  });

  it('sinks an arch and the frame of a door away whole, and shrinks the leaves where they hang', () => {
    const kit = kitOf({ look: 'door' }, { look: 'door', swing: { hinge: new Vector3(), deg: 90 } });

    const [[frame], [leaf]] = wallStandsOf(block({ gap: { look: 'door', cells: 1, deg: 0 } }), kit);

    expect(at(frame.low!, 0, 1, 0)[1]).toBeLessThan(0);
    expect(at(leaf.low!, 0, 0, 0)).toEqual([125, 0, 75]);
    expect(at(leaf.low!, 0, 1, 0)).toEqual([125, 17, 75]);
  });

  it('keeps the wall either side of a door under the floor until it is drawn low', () => {
    const kit = kitOf({ look: '' }, { look: 'door' });
    const model = block({ joins: [cell(125, 75, arm(0, { gap: true }))] });

    const [[beside]] = wallStandsOf(model, kit);

    expect(beside.onlyLow).toBe(true);
    expect(at(beside.tall, 0, 1, 0)[1]).toBeLessThan(0);
    expect(at(beside.low!, 0, 1, 0)[1]).toBe(17);
    expect(joinedPlacementsOf(model, kit)[0]).toEqual([]);
  });

  it('reads which part a mesh is from its node, or from the nearest one it hangs from that says', () => {
    const named = new Group();
    named.userData = { look: '', of: [0, 1], cells: 2 };
    const mesh = new Mesh();
    named.add(mesh);
    const hub = new Mesh();
    hub.userData = { part: 'hub' };

    expect(kitPartOf(mesh)).toEqual({ look: '', of: [0, 1], cells: 2 });
    expect(kitPartOf(hub)).toEqual({ hub: true });
    expect(kitPartOf(new Mesh())).toEqual({});
  });

  it('tells a kit of many parts by how many stretches it is dealt out over', () => {
    const scene = (userData: object) => Object.assign(new Group(), { userData });

    expect(isWallKit(scene({ fit: 'joined', bays: 4 }))).toBe(true);
    expect(isWallKit(scene({ fit: 'joined' }))).toBe(false);
    expect(isWallKit(scene({ fit: 'tile', bays: 4 }))).toBe(false);
  });
});
