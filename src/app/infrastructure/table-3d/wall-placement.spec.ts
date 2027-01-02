import { PIECE_MODEL_AS_MADE } from '@axe/domain/tabletop/piece-model';
import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import type { WallArm } from '@axe/domain/tabletop/world/wall-joins';
import type { PartOpening } from '@axe/infrastructure/table-3d/door-opening';
import {
  isWallKit,
  joinedPlacementsOf,
  type KitPart,
  kitPartOf,
  postsOf,
  type WallKit,
  wallStandsOf,
} from '@axe/infrastructure/table-3d/wall-placement';
import { Group, Matrix4, Mesh, Vector3 } from 'three/webgpu';

/** What a leaf that swings about an upright hinge does as its door opens. */
const swingAbout = (at: Vector3, deg: number): PartOpening => [
  { at, axis: new Vector3(0, 1, 0), deg, shift: new Vector3(), from: 0, to: 1 },
];

describe('a joined wall drawn out of a kit of many parts', () => {
  /** A kit of these parts, told by their order. */
  const kitOf = (...parts: (KitPart & { opening?: PartOpening })[]): WallKit => ({
    bays: 4,
    parts: parts.map(({ opening, ...kit }) => ({ within: new Matrix4(), kit, ...(opening ? { opening } : {}) })),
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

  it('draws stone standing alone as its own part in place of the hub, and as the hub for a kit without one', () => {
    const alone = (look: 'pier' | 'stump') => block({ heightPx: 50, joins: [{ ...cell(125, 75), look }] });
    const [hub, stump] = joinedPlacementsOf(alone('stump'), kitOf({ hub: true }, { look: 'stump' }));

    expect(hub).toEqual([]);
    expect(stump.map((matrix) => at(matrix, 0, 1, 0))).toEqual([[125, 50, 75]]);

    for (const model of [alone('pier'), block({ joins: [cell(125, 75, arm(0))] })]) {
      const [standing, broken] = joinedPlacementsOf(model, kitOf({ hub: true }, { look: 'stump' }));
      expect([standing.length, broken.length]).toEqual([1, 0]);
    }
    expect(joinedPlacementsOf(alone('stump'), kitOf({ hub: true }, { look: 'grate' }))[0]).toHaveLength(1);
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
    for (const gap of ['door', 'arch'] as const) {
      const model = block({ joins: [cell(125, 75, arm(0, { gap }), arm(180))] });

      expect(joinedPlacementsOf(model, kitOf({ look: '' }, { look: gap }))[0]).toHaveLength(1);
      expect(joinedPlacementsOf(model, kitOf({ look: '' }))[0]).toHaveLength(2);
    }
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
    const kit = kitOf({ look: 'door' }, { look: 'door', opening: swingAbout(new Vector3(-0.4, 0, 0), 90) });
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

  it('sinks an arch away whole, and a door with its frame and its leaves as a wall sinks, only among the doors drawn low', () => {
    const [[arch]] = wallStandsOf(
      block({ altitudePx: 55, heightPx: 45, gap: { look: 'arch', cells: 1, deg: 0 } }),
      kitOf({ look: 'arch', cells: 1 })
    );
    expect(at(arch.low!, 0, 1, 0)[1]).toBeLessThan(0);
    expect(arch.door).toBeUndefined();

    const kit = kitOf({ look: 'door' }, { look: 'door', opening: swingAbout(new Vector3(), 90) });
    const door = (heightPx: number) => wallStandsOf(block({ heightPx, gap: { look: 'door', cells: 1, deg: 0 } }), kit);
    const [[frame], [leaf]] = door(100);
    expect([frame.door, leaf.door]).toEqual([true, true]);
    expect([frame, leaf].map((stand) => at(stand.low!, 0, 1, 0))).toEqual([
      [125, 17, 75],
      [125, 17, 75],
    ]);
    expect(frame.over).toEqual([{ x: 125, y: 75 }]);
    expect(door(50)[0][0].low).toBeNull();
  });

  it('sinks the piers a door hangs between only with the door, told by its cell, where the kit has the door', () => {
    const joins = [cell(125, 75, arm(0, { gap: 'door' }), arm(180)), cell(75, 75, arm(0))];
    const hubs = (kit: WallKit) => wallStandsOf(block({ joins }), kit)[0];

    const [pier, hub] = hubs(kitOf({ hub: true }, { look: 'door' }));
    expect([pier.door, hub.door]).toEqual([true, undefined]);
    expect([pier.over, hub.over]).toEqual([[{ x: 175, y: 75 }], [{ x: 75, y: 75 }]]);
    expect(at(pier.low!, 0, 1, 0)).toEqual([125, 17, 75]);
    expect(hubs(kitOf({ hub: true }, { look: '' })).map((stand) => stand.door ?? false)).toEqual([false, false]);
  });

  it('keeps the wall either side of an arch under the floor until it is drawn low, and leaves it out beside a door', () => {
    const kit = kitOf({ look: '' }, { look: 'arch', cells: 1 }, { look: 'door' });
    const beside = (gap: 'door' | 'arch') => wallStandsOf(block({ joins: [cell(125, 75, arm(0, { gap }))] }), kit)[0];

    const [stub] = beside('arch');
    expect(stub.onlyLow).toBe(true);
    expect(at(stub.tall, 0, 1, 0)[1]).toBeLessThan(0);
    expect(at(stub.low!, 0, 1, 0)[1]).toBe(17);
    expect(beside('door')).toEqual([]);
  });

  it('stretches a doorway, made over one cell, over a gap of more', () => {
    const model = block({ gap: { look: 'door', cells: 3, deg: 0 } });

    expect(at(joinedPlacementsOf(model, kitOf({ look: 'door' }))[0][0], 1, 0, 0)).toEqual([225, 0, 75]);
  });

  it('keeps what holds to the foot or the top of a wall as far from it as it was made, and stretches what lies between alone', () => {
    const kit = { ...kitOf({ holds: 'foot' }, { holds: 'top' }, { holds: [0.25, 0.5] }, {}), tall: 2 };
    const model = (heightPx: number) => block({ heightPx, joins: [cell(125, 75, arm(0))] });
    const heightsOf = (heightPx: number, ...shares: number[]) =>
      joinedPlacementsOf(model(heightPx), kit).map(([matrix]) => shares.map((share) => at(matrix, 0, share, 0)[1]));

    expect(heightsOf(100, 0.25, 0.5)).toEqual([
      [25, 50],
      [25, 50],
      [25, 50],
      [25, 50],
    ]);
    const [foot, top, between, plain] = heightsOf(150, 0.25, 0.5);
    expect(foot).toEqual([25, 50]);
    expect(top).toEqual([75, 100]);
    expect(between).toEqual([25, 100]);
    expect(plain).toEqual([37.5, 75]);
    // One far lower than it was made has nothing left between its foot and its top, and is all of it pressed down.
    expect(heightsOf(50, 0.25, 0.5)).toEqual(Array.from({ length: 4 }, () => [12.5, 25]));
  });

  it('stands an arm that hangs in the wall beside it on the foot of that one and as tall', () => {
    const model = block({
      heightPx: 125,
      joins: [cell(125, 75, arm(0, { stands: { basePx: 25, heightPx: 100 } }), arm(180))],
    });
    const [arms] = joinedPlacementsOf(model, kitOf({}));

    expect(arms.map((matrix) => [at(matrix, 0, 0, 0)[1], at(matrix, 0, 1, 0)[1]])).toEqual([
      [25, 125],
      [0, 125],
    ]);
  });

  it('leaves out the posts between those a run of a look slides past, and puts one up in every cell of any other', () => {
    const run = (look: 'panel' | 'window') =>
      block({
        joins: [1, 2, 3, 4].map((along) => ({
          ...cell(75 + along * 50, 75, arm(0, { look }), arm(180, { look })),
          along,
        })),
      });
    const kit = { ...kitOf({ hub: true }, { look: 'panel' }, { look: 'window' }), posts: { panel: 2 } };
    const postsIn = (model: TableWorldModel) =>
      joinedPlacementsOf(model, kit)[0].map((matrix) => at(matrix, 0, 0, 0)[0]);

    expect(postsIn(run('panel'))).toEqual([175, 275]);
    expect(postsIn(run('window'))).toEqual([125, 175, 225, 275]);
    expect(postsIn(block({ joins: [cell(125, 75, arm(0, { look: 'panel' }))] }))).toEqual([125]);
  });

  it('draws what is made for one side of a wall on that alone, out of doors on both where it stands by itself', () => {
    const kit = kitOf(
      { look: '', side: 'in', hand: 'l' },
      { look: '', side: 'in', hand: 'r' },
      { look: '', side: 'out', hand: 'l' },
      { look: '', side: 'out', hand: 'r' }
    );
    const drawnFor = (indoors?: readonly [boolean, boolean]) =>
      joinedPlacementsOf(block({ joins: [cell(125, 75, arm(0, indoors ? { indoors } : {}))] }), kit).map(
        ({ length }) => length
      );
    expect(drawnFor([false, true])).toEqual([0, 1, 1, 0]);
    expect(drawnFor([true, true])).toEqual([1, 1, 0, 0]);
    const inner = { ...kit, parts: [...kit.parts!, ...kitOf({ look: '', side: 'inner', hand: 'r' }).parts!] };
    const model = (indoors: readonly [boolean, boolean]) => block({ joins: [cell(125, 75, arm(0, { indoors }))] });
    const [both, one] = (
      [
        [true, true],
        [false, true],
      ] as const
    ).map((indoors) => joinedPlacementsOf(model(indoors), inner).map(({ length }) => length));
    expect([both, one]).toEqual([
      [0, 0, 0, 0, 1],
      [0, 1, 1, 0, 0],
    ]);
    expect(drawnFor()).toEqual([0, 0, 1, 1]);
  });

  it('draws the hub of a corner nowhere along a straight run, and what a cell keeps to itself in that alone', () => {
    const run = (['', 'window', ''] as const).map((wears, index) => ({
      ...cell(125 + index * 50, 75, arm(0), arm(180)),
      wears,
    }));
    // One another wall comes to from the side is run straight on through all the same.
    const met = { ...cell(275, 75, arm(0), arm(90), arm(180)), wears: '' } as const;
    const model = block({ joins: [{ ...cell(75, 75, arm(0)), wears: '' }, ...run, met] });
    const kit = kitOf({ hub: true, at: 'corner' }, { look: '' }, { look: 'window' }, {});
    const [corners, plain, windows, every] = joinedPlacementsOf(model, kit).map((stands) => [
      ...new Set(stands.map((matrix) => at(matrix, 0, 0, 0)[0])),
    ]);
    expect(corners).toEqual([75]);
    expect(plain).toEqual([75, 125, 225, 275]);
    expect(windows).toEqual([175]);
    expect(every).toEqual([75, 125, 175, 225, 275]);
  });

  it('draws what a cell wears that goes on over the next apart from where it ends, for either of the looks it is made for', () => {
    const run = (['stall', 'shut', 'window'] as const).map((wears, index) => ({
      ...cell(75 + index * 50, 75, { ...arm(0), isOn: index === 0 }, { ...arm(180), isOn: index === 1 }),
      wears,
    }));
    const kit = kitOf(
      { look: 'stall', also: 'shut', run: 'on' },
      { look: 'stall', also: 'shut', run: 'end' },
      { look: 'shut' },
      { look: '' },
      { look: 'window' }
    );
    const drawn = joinedPlacementsOf(block({ joins: run }), kit).map((stands) =>
      stands.map((matrix) => {
        const [x] = at(matrix, 0, 0, 0);
        return [x, Math.sign(at(matrix, 0.5, 0, 0)[0] - x)];
      })
    );
    expect(drawn).toEqual([
      [
        [75, 1],
        [125, -1],
      ],
      [
        [75, -1],
        [125, 1],
      ],
      [
        [125, 1],
        [125, -1],
      ],
      [],
      [
        [175, 1],
        [175, -1],
      ],
    ]);
  });

  it('lays what is to fill a taller wall under it as often as that is tall, and what is for one that reaches down there alone', () => {
    const kit = {
      ...kitOf({ look: '', holds: 'top' }, { look: '', holds: 'more', step: 0.5 }, { look: '', reaching: true }),
      tall: 2,
    };
    const spansOf = (heightPx: number) =>
      joinedPlacementsOf(block({ heightPx, joins: [cell(125, 75, arm(0))] }), kit).map((stands) =>
        // What is laid again was made half a cell tall, a quarter of the kit.
        stands.map((matrix) => [at(matrix, 0, 0, 0)[1], at(matrix, 0, 0.25, 0)[1]])
      );
    const [top, more, reaching] = spansOf(150);
    expect(top[0][0]).toBe(50);
    expect(more).toEqual([
      [0, 25],
      [25, 50],
    ]);
    expect(reaching).toHaveLength(1);
    expect(spansOf(100).slice(1)).toEqual([[], []]);
    expect(spansOf(105)[1]).toEqual([[0, 5]]);
    expect(spansOf(105)[2]).toEqual([]);
  });

  it('reads how far apart the posts of a kit stand, and nothing out of what tells none', () => {
    expect(postsOf({ panel: 2, window: 3, roof: 2, grate: 1.5 })).toEqual({ panel: 2, window: 3 });
    expect([postsOf(undefined), postsOf(2), postsOf({ panel: 1 })]).toEqual([undefined, undefined, undefined]);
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
    hub.userData = { look: '', holds: 'top' };
    expect(kitPartOf(hub)).toEqual({ look: '', holds: 'top' });
    hub.userData = { look: '', holds: [0.5, 0.25] };
    expect(kitPartOf(hub)).toEqual({ look: '' });
    hub.userData = { look: '', holds: 'more', step: 0.5, side: 'out', hand: 'l', at: 'corner', reaching: true };
    expect(kitPartOf(hub)).toEqual(hub.userData);
    hub.userData = { look: 'stall', also: 'shut', run: 'end' };
    expect(kitPartOf(hub)).toEqual(hub.userData);
    hub.userData = { look: 'stall', also: 'awning', run: 'up' };
    expect(kitPartOf(hub)).toEqual({ look: 'stall' });
    hub.userData = { part: 'arm', side: 'in' };
    expect(kitPartOf(hub)).toEqual({ side: 'in' });
    hub.userData = { look: '', step: 0, side: 'up', hand: 'both', at: 1, reaching: 'yes' };
    expect(kitPartOf(hub)).toEqual({ look: '' });
    hub.userData = { part: 'hub', holds: 'foot' };
    expect(kitPartOf(hub)).toEqual({ hub: true, holds: 'foot' });
  });

  it('tells a kit of many parts by how many stretches it is dealt out over', () => {
    const scene = (userData: object) => Object.assign(new Group(), { userData });

    expect(isWallKit(scene({ fit: 'joined', bays: 4 }))).toBe(true);
    expect(isWallKit(scene({ fit: 'joined' }))).toBe(false);
    expect(isWallKit(scene({ fit: 'tile', bays: 4 }))).toBe(false);
  });
});
