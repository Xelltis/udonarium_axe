import { doorInHand } from '@axe/domain/map-editor/doors';
import {
  cellsOfGarden,
  frontOf,
  GARDEN_KINDS,
  type GardenKind,
  gardenLaid,
  gardenMovedTo,
  gardenOf,
  type GardenPlan,
  isRoomForGarden,
  LEAST_GARDEN,
  THICKNESSES,
} from '@axe/domain/map-editor/garden-making';
import { roomBuilt } from '@axe/domain/map-editor/room-making';
import { roomStyleOf } from '@axe/domain/map-editor/room-styles';
import { aroundCell, builtKindOf, builtOn, roomAt } from '@axe/domain/map-editor/rooms';
import type { SoftStroke } from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf, isWallDoor } from '@axe/domain/map-editor/thing-catalogue';
import { type Side, SIDES } from '@axe/domain/tabletop/cell-steps';
import { cellCenterOf, cellColRow, cellIndexAt, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { roomBuilder } from '@axe/testing/room-builder';

const GRIDS = [GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL];

describe.each(GRIDS)('a garden laid out, on a grid of kind %s', (gridType) => {
  const builder = roomBuilder(gridType, 40, 40);
  const { grid, newId } = builder;
  const gardener = { grid, newId, nameOf: ({ id }: { id: string }) => id, gate: doorInHand('door_wicket', 'gate', '') };
  const EMPTY = builtOn([], grid);
  const lay = (plan: GardenPlan, built = EMPTY) => gardenLaid(plan, built, gardener);
  const boxFor = (kind: GardenKind, front: Side, more = 0) => {
    const { wide, deep } = LEAST_GARDEN[kind];
    const [across, down] = [wide + more, deep + more];
    const isAcross = front === 'n' || front === 's';
    return { col: 6, row: 6, width: isAcross ? across : down, height: isAcross ? down : across };
  };
  const plans = (kind: GardenKind) =>
    SIDES.flatMap((front) =>
      [0, 3, 8].flatMap((more) => [1, 2, 3].map((seed) => ({ kind, front, seed, box: boxFor(kind, front, more) })))
    );
  const named = (things: readonly SceneThing[], ...names: string[]) =>
    things.filter(({ look }) => names.some((name) => bundledNameOf(look.model).startsWith(name)));
  /** How far a thing is from another along the way seen from the front, positive further away. */
  const depthOf = ({ front }: GardenPlan, { x, y }: SceneThing) => ({ s: -y, n: y, e: -x, w: x })[front];
  const acrossOf = ({ front }: GardenPlan, { x, y }: SceneThing) => (front === 's' || front === 'n' ? x : y);

  it.each(GARDEN_KINDS)('is the very same from the same plan and another from another seed: %s', (kind) => {
    const plan = { kind, front: 's', seed: 5, box: boxFor(kind, 's', 6) } as const;
    const told = (seed: number) =>
      lay({ ...plan, seed }).things.map(({ x, y, turn, look }) => [look.model, x, y, turn].join());
    expect(told(5)).toEqual(told(5));
    expect(told(6)).not.toEqual(told(5));
  });

  it.each(GARDEN_KINDS)('lies within its ground, every cell of which is laid with something: %s', (kind) => {
    for (const plan of plans(kind)) {
      const { things, floors } = lay(plan);
      const cells = cellsOfGarden(plan, grid);
      expect([...floors.keys()].sort((a, b) => a - b)).toEqual([...cells].sort((a, b) => a - b));
      const middles = [...cells].map((cell) => cellCenterOf(grid, cell));
      const [xs, ys] = [middles.map(({ x }) => x / grid.sizePx), middles.map(({ y }) => y / grid.sizePx)];
      for (const { x, y } of things) {
        expect(x).toBeGreaterThan(Math.min(...xs) - 0.51);
        expect(x).toBeLessThan(Math.max(...xs) + 0.51);
        expect(y).toBeGreaterThan(Math.min(...ys) - 0.51);
        expect(y).toBeLessThan(Math.max(...ys) + 0.51);
      }
    }
  });

  it('has its stones in raked gravel apart, walled in but for the side it is looked at from, and none to walk or to light', () => {
    for (const plan of plans('raked')) {
      const { things } = lay(plan);
      const islands = named(things, 'prop_stones', 'prop_pineIsland');
      expect(islands.length).toBeGreaterThan(0);
      expect(named(things, 'prop_stoneLantern', 'prop_steppingStones', 'prop_tsukubai', 'prop_torii')).toEqual([]);
      islands.forEach((one, at) =>
        islands.slice(at + 1).forEach((other) => {
          const [a, b] = [(one.width + other.width) / 2, (one.depth + other.depth) / 2];
          const aside = plan.front === 'e' || plan.front === 'w';
          const [dx, dy] = [(one.x - other.x) / (aside ? b : a), (one.y - other.y) / (aside ? a : b)];
          expect(Math.hypot(dx, dy)).toBeGreaterThan(1);
        })
      );
      const walls = named(things, 'clay_fence');
      const across = walls.map((wall) => acrossOf(plan, wall));
      const middle = (Math.min(...across) + Math.max(...across)) / 2;
      const depths = walls.map((wall) => depthOf(plan, wall));
      const before = walls.filter(
        (wall) =>
          Math.abs(acrossOf(plan, wall) - middle) < 1.2 &&
          depthOf(plan, wall) < (Math.min(...depths) + Math.max(...depths)) / 2
      );
      expect(before).toEqual([]);
      // A fence round a garden is no wall of a room, for the house beside it to go on being come into from out of doors.
      expect(walls.every((wall) => builtKindOf(wall) === null)).toBe(true);
    }
  });

  it('has a way of stepping stones through moss from its gate, a basin by it and a lantern by that', () => {
    for (const plan of plans('roji')) {
      const { things, floors } = lay(plan);
      expect(new Set([...floors.values()].map((fill) => fill.type === 'texture' && fill.textureId))).toEqual(
        new Set(['moss_ground'])
      );
      const steps = named(things, 'prop_steppingStones');
      expect(steps.length).toBeGreaterThan(1);
      const [gate, ...more] = things.filter((thing) => isWallDoor(thing));
      expect([more, bundledNameOf(gate.look.model), gate.look.height]).toEqual([[], 'door_wicket', 0.8]);
      expect(Math.min(...steps.map((step) => Math.hypot(step.x - gate.x, step.y - gate.y)))).toBeLessThan(2.2);
      const [basin] = named(things, 'prop_tsukubai');
      const [lantern] = named(things, 'prop_stoneLantern');
      if (basin) expect(Math.hypot(basin.x - lantern.x, basin.y - lantern.y)).toBeLessThan(1.7);
      // Rows of hexes lie closer together than those of squares, and take less ground.
      const least = Math.min(plan.box.width, plan.box.height);
      if (least >= 11 || least < 9) expect(named(things, 'prop_teaHouse')).toHaveLength(least >= 11 ? 1 : 0);
    }
  });

  it('has the way up to a shrine run straight from its gate to the hall, a box for offerings before that and lanterns in pairs', () => {
    for (const plan of plans('shrine')) {
      const { things } = lay(plan);
      const [torii] = named(things, 'prop_torii');
      const [hall] = named(things, 'prop_haiden');
      const [box] = named(things, 'prop_offertoryBox');
      const middle = acrossOf(plan, torii);
      expect(acrossOf(plan, hall)).toBeCloseTo(middle, 6);
      expect(acrossOf(plan, box)).toBeCloseTo(middle, 6);
      expect(depthOf(plan, torii)).toBeLessThan(depthOf(plan, box));
      expect(depthOf(plan, box)).toBeLessThan(depthOf(plan, hall));
      const lanterns = named(things, 'prop_stoneLantern').map((lantern) => acrossOf(plan, lantern) - middle);
      expect(lanterns.length).toBeGreaterThan(1);
      expect(new Set(lanterns.map((off) => Math.round(Math.abs(off) * 100))).size).toBe(1);
      expect([torii, hall].map(({ turn }) => turn)).toEqual([hall.turn, hall.turn]);
    }
  });

  /** The cells of a jungle whose middles its path runs over. */
  const pathOf = (path: SoftStroke | null, plan: GardenPlan) => {
    const points = path!.points;
    const isOn = (cell: number) => {
      const { x, y } = cellCenterOf(grid, cell);
      const [at, down] = [x / grid.sizePx, y / grid.sizePx];
      return points.some(
        (_, index) => index % 2 === 0 && Math.hypot(points[index] - at, points[index + 1] - down) < path!.radius + 0.02
      );
    };
    return [...cellsOfGarden(plan, grid)].filter(isOn);
  };

  it('has a path through a jungle from side to side that nothing stands in the way of, however thickly it grows', () => {
    for (const plan of plans('jungle')) {
      for (const thickness of THICKNESSES) {
        const { things, path } = lay({ ...plan, thickness });
        const inTheWay = things.filter(({ look }) => look.blocksClimb);
        const free = new Set(
          pathOf(path, plan).filter((cell) => {
            const { x, y } = cellCenterOf(grid, cell);
            return inTheWay.every(({ x: at, y: down, width, depth }) => {
              const half = Math.max(width, depth) / 2;
              return Math.max(Math.abs(at - x / grid.sizePx), Math.abs(down - y / grid.sizePx)) > half;
            });
          })
        );
        const reached = new Set([...free].filter((cell) => isOnSide(plan, plan.front, cell)));
        for (const cell of reached) for (const near of aroundCell(grid, cell)) if (free.has(near)) reached.add(near);
        const across = { n: 's', s: 'n', e: 'w', w: 'e' }[plan.front] as Side;
        expect([...reached].some((cell) => isOnSide(plan, across, cell))).toBe(true);
      }
    }
  });
  const isOnSide = ({ box }: GardenPlan, side: Side, cell: number) => {
    const { col, row } = cellColRow(grid, cell);
    return {
      n: row === box.row,
      s: row === box.row + box.height - 1,
      w: col === box.col,
      e: col === box.col + box.width - 1,
    }[side];
  };

  it('grows the more the thicker a jungle is, and round a house rather than in it', () => {
    const box = { col: 4, row: 4, width: 20, height: 18 };
    const grown = THICKNESSES.map(
      (thickness) => lay({ kind: 'jungle', front: 's', seed: 3, box, thickness }).things.length
    );
    expect(grown).toEqual([...grown].sort((a, b) => a - b));
    expect(grown[2]).toBeGreaterThan(grown[0] * 2);
    const house = roomBuilt([], { col: 9, row: 9, width: 8, height: 7 }, roomStyleOf('templeGallery'), 2, builder);
    const built = builtOn(house, grid);
    const { things, floors } = lay({ kind: 'jungle', front: 's', seed: 3, box, thickness: 3 }, built);
    const within = roomAt(built, grid, cellIndexOf(grid, 12, 12))!.cells;
    expect([...within].filter((cell) => floors.has(cell))).toEqual([]);
    const under = things.map(({ x, y }) => cellIndexAt(grid, x * grid.sizePx, y * grid.sizePx));
    expect(under.filter((cell) => within.has(cell) || built.has(cell))).toEqual([]);
  });

  it('is looked at from the house beside it, or leads up to it, and leaves the house as it is', () => {
    const house = roomBuilt([], { col: 8, row: 4, width: 10, height: 8 }, roomStyleOf('mattedHouse'), 2, builder);
    const built = builtOn(house, grid);
    const box = { col: 8, row: 11, width: 10, height: 10 };
    expect(frontOf(box, 'raked', built, grid)).toBe('n');
    expect(frontOf(box, 'roji', built, grid)).toBe('s');
    for (const kind of ['raked', 'roji'] as const) {
      const { things, floors } = lay({ kind, front: frontOf(box, kind, built, grid), seed: 4, box }, built);
      // Its ground runs on under the wall of the house, as far as that is out of doors, and into none of its rooms.
      const inside = [...floors.keys()].filter((cell) => !built.has(cell) && !cellsOfGarden({ box }, grid).has(cell));
      expect(inside).toEqual([]);
      expect(named(things, 'prop_teaHouse')).toEqual([]);
      const onHouse = named(things, 'clay_fence', 'bamboo_fence').filter(({ x, y }) => y < 11 && x > 9.6 && x < 17);
      expect(onHouse).toEqual([]);
    }
    expect(frontOf({ col: 25, row: 25, width: 10, height: 10 }, 'raked', built, grid)).toBe('s');
  });

  it('is told from its things what it was laid out by, and nothing from any others', () => {
    const plan = { kind: 'roji', front: 'e', seed: 77, box: { col: 3, row: 4, width: 9, height: 11 } } as const;
    const { things } = lay(plan);
    expect(new Set(things.map(({ group }) => group)).size).toBe(1);
    expect(gardenOf(things[0].group)).toEqual(plan);
    const jungle = { ...plan, kind: 'jungle', thickness: 3 } as const;
    expect(gardenOf(lay(jungle).things[0].group)).toEqual(jungle);
    const moved = gardenMovedTo(lay(jungle).things[0].group!, 2, 4);
    expect(gardenOf(moved)).toEqual({ ...jungle, box: { ...plan.box, col: 5, row: 8 } });
    expect(['', 'k1', 'garden:lawn:s:1:0:0:9:9:x', 'garden:raked:s:1:0:0:nine:9:x', undefined].map(gardenOf)).toEqual(
      Array.from({ length: 5 }, () => null)
    );
  });
});

describe('the room a garden needs', () => {
  it('is told by the side it is looked at from, and that side is one it has room for', () => {
    const long = { col: 0, row: 0, width: 11, height: 9 };
    expect([isRoomForGarden(long, 'shrine', 's'), isRoomForGarden(long, 'shrine', 'w')]).toEqual([false, true]);
    const { grid } = roomBuilder(GridType.SQUARE, 20, 20);
    expect(frontOf(long, 'shrine', builtOn([], grid), grid)).toBe('w');
    expect(cellIndexOf(grid, 0, 0)).toBe(0);
  });
});
