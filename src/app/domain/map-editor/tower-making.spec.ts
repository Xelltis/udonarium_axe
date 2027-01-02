import { heightsOnMap, layBuilding } from '@axe/domain/map-editor/building-laying';
import { builtOn, cellsUnderThing, roomAt } from '@axe/domain/map-editor/rooms';
import { createScene } from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { wellsOverStairs } from '@axe/domain/map-editor/stairwells';
import { floorAtOf, floorLaidOver, storeysOf } from '@axe/domain/map-editor/storeys';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import { TowerHull } from '@axe/domain/map-editor/tower-hull';
import { type Mason, TOWER_LEVELS, TOWER_TALL, towerLaid, type TowerPlan } from '@axe/domain/map-editor/tower-making';
import { cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { wallLookOf } from '@axe/domain/tabletop/wall-look';
import { roomBuilder } from '@axe/testing/room-builder';

const named = (things: readonly SceneThing[], name: string) =>
  things.filter(({ look }) => bundledNameOf(look.model) === name);

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'a tower built on a grid of kind %s',
  (type) => {
    const mason: Mason = { ...roomBuilder(type, 32, 28), nameOfModel: ({ id }) => id };
    const { grid } = mason;
    const planOf = (told: Partial<TowerPlan> = {}): TowerPlan => ({
      ...{ middle: cellIndexOf(grid, 13, 13), reach: 5, toward: { x: 1, y: 0 }, levels: 4, isFitted: true, seed: 5 },
      ...told,
    });
    const hullOf = ({ middle, reach, toward }: TowerPlan) => new TowerHull(grid, middle, reach, toward);

    it('has as many floors as asked for and a roof, a stair up from every one of those floors', () => {
      for (let levels: number = TOWER_LEVELS.least; levels <= TOWER_LEVELS.most; levels++) {
        const storeys = towerLaid(planOf({ levels }), mason);
        expect(storeys).toHaveLength(levels + 1);
        const stairs = storeys.map(({ things }) => named(things, 'prop_spiralStair').length);
        expect(stairs).toEqual([...Array.from({ length: levels }, () => 1), 0]);
      }
      expect(towerLaid(planOf({ middle: cellIndexOf(grid, 2, 13) }), mason)).toEqual([]);
    });

    it('closes off a room and the well of its stair on every floor, a door between the two and one into the lowest', () => {
      const plan = planOf();
      const hull = hullOf(plan);
      towerLaid(plan, mason).forEach(({ things }, level, all) => {
        const built = builtOn(things, grid);
        const well = roomAt(built, grid, [...hull.shaft][0])!;
        expect(well.cells).toEqual(hull.shaft);
        const doors = [...built].filter(([, { kind }]) => kind === 'door').map(([cell]) => cell);
        expect(new Set(doors)).toEqual(new Set([hull.landing, ...(level === 0 ? [hull.entry] : [])]));
        expect(roomAt(built, grid, plan.middle)!.cells).toEqual(hull.within);
        const isRoof = level === all.length - 1;
        expect(named(things, 'tower_parapet').length > 0).toBe(isRoof);
        expect([...built.values()].some(({ thing }) => wallLookOf(thing.look.wallLook) === 'window')).toBe(true);
      });
    });

    it('sets out a telescope under its roof, which is left open over that, and nothing at all in an empty one', () => {
      const plan = planOf();
      const storeys = towerLaid(plan, mason);
      const [telescope] = named(storeys[3].things, 'prop_greatTelescope');
      const middle = cellsUnderThing({ ...telescope, width: 1, depth: 1, turn: 0 }, grid);
      const roof = storeys[4].floors;
      expect(middle.some((cell) => !roof.has(cell))).toBe(true);
      expect(named(storeys[1].things, 'prop_ladderShelf').length).toBeGreaterThan(1);
      const bare = towerLaid(planOf({ isFitted: false }), mason);
      expect(bare.flatMap(({ things }) => things).filter(({ fitting }) => fitting)).toEqual([]);
      expect(bare[4].floors.size).toBe(hullOf(plan).cells.size);
    });

    it('is laid on a map storey by storey, the floors over its stair cut out round it, and gives way to another in its place', () => {
      const scene = createScene(32, 28, 50, type);
      const lay = (plan: TowerPlan) => {
        const heights = heightsOnMap(scene, plan.levels + 1, TOWER_TALL);
        const { cells } = hullOf(plan);
        layBuilding(scene, towerLaid(plan, mason, heights), cells, heights, { builder: mason, floorName: 'floor' });
      };
      lay(planOf());
      expect(storeysOf(scene)).toHaveLength(5);
      const { shaft, cells } = hullOf(planOf());
      const [hall, library] = storeysOf(scene);
      const wells = wellsOverStairs(hall.things!, floorAtOf(scene, 2));
      expect(wells).toHaveLength(1);
      const over = floorLaidOver(cells, wells, [...hall.things!, ...library.things!], grid);
      // Nobody stands on the floor over the stair where there is a tread to stand on.
      expect([...shaft].filter((cell) => over.floor.has(cell))).toEqual([]);
      expect(over.cells.size).toBeGreaterThan(cells.size - shaft.size - 1);
      const count = storeysOf(scene)[0].things!.length;
      lay(planOf());
      expect(storeysOf(scene)[0].things).toHaveLength(count);
    });
  }
);
