import { seededRandom } from '@axe/core/util/seeded-random';
import { FIELD_ATMOSPHERES, type TownPlan } from '@axe/domain/tabletop/field/field-atmosphere';
import {
  type BuildingFormId,
  heightOverCell,
  massesOf,
  type RoofThing,
  type RoofThingId,
  roofThingsOf,
  weighed,
} from '@axe/domain/tabletop/field/town-buildings';

const CITY = FIELD_ATMOSPHERES.city.town!;
const LOT = { x: 3, y: 2, w: 5, h: 4 };

function massed(form: BuildingFormId, tall = 7, lot = LOT, seed = 5) {
  return massesOf(lot, tall, { ...CITY, forms: { [form]: 1 } }, seededRandom(seed));
}

function roofed(kind: RoofThingId, tall = 7, seed = 1, most = 3): RoofThing[] {
  const plan: TownPlan = { ...CITY, roof: { share: 100, most, things: { [kind]: 1 } } };
  return roofThingsOf(massed('block', tall), plan, seededRandom(seed));
}

describe('weighed()', () => {
  it('draws each as often as its weight, never one without any, and nothing where none has', () => {
    const rng = seededRandom(3);
    const drawn = Array.from({ length: 400 }, () => weighed({ one: 1, three: 3, none: 0 }, rng));
    const count = (id: string) => drawn.filter((each) => each === id).length;

    expect(count('none')).toBe(0);
    expect(count('three')).toBeGreaterThan(count('one') * 2);
    expect(weighed({ none: 0 }, rng)).toBeNull();
  });
});

describe('massesOf()', () => {
  it('sets a tower a cell in from a podium the size of its lot', () => {
    const [podium, tower] = massed('podium');

    expect(podium).toMatchObject({ ...LOT, foot: 0 });
    expect(tower).toEqual({ x: 4, y: 3, w: 3, h: 2, foot: podium.top, top: 7 });
  });

  it('steps a building back twice, each step within the one under it', () => {
    const steps = massed('stepped');

    expect(steps.map(({ w, h }) => [w, h])).toEqual([
      [5, 4],
      [4, 3],
      [3, 2],
    ]);
    for (let step = 1; step < steps.length; step++) {
      expect(steps[step].foot).toBe(steps[step - 1].top);
      expect(steps[step].x).toBeGreaterThanOrEqual(steps[step - 1].x);
      expect(steps[step].x + steps[step].w).toBeLessThanOrEqual(steps[step - 1].x + steps[step - 1].w);
    }
  });

  it('builds two wings of unlike height side by side, over the whole of the lot', () => {
    const wings = massed('wings');

    expect(wings.every(({ foot }) => foot === 0)).toBe(true);
    expect(wings[0].top).not.toBe(wings[1].top);
    expect(wings.reduce((sum, { w, h }) => sum + w * h, 0)).toBe(LOT.w * LOT.h);
  });

  it('puts a room over the roof of one, a storey tall', () => {
    const [house, room] = massed('core');

    expect(house).toMatchObject({ ...LOT, top: 6 });
    expect(room).toMatchObject({ foot: 6, top: 7, h: 1 });
  });

  it('builds a low building, or one on a narrow lot, as a plain block whatever its town builds', () => {
    for (const form of ['podium', 'stepped', 'wings', 'core'] as const) {
      expect(massed(form, 3), form).toEqual([{ ...LOT, foot: 0, top: 3 }]);
      expect(massed(form, 7, { x: 0, y: 0, w: 2, h: 2 }), form).toHaveLength(1);
    }
    expect(massesOf(LOT, 2, { ...CITY, forms: { core: 1 }, shapedAbove: 2 }, seededRandom(1))).toHaveLength(2);
  });

  it('tells how tall a building stands over a cell by the highest of its boxes there', () => {
    const masses = massed('podium');

    expect(heightOverCell(masses, { x: 3, y: 2 })).toBe(masses[0].top);
    expect(heightOverCell(masses, { x: 5, y: 3 })).toBe(7);
    expect(heightOverCell(masses, { x: 0, y: 0 })).toBe(0);
  });
});

describe('roofThingsOf()', () => {
  it('stands each thing on a roof, clear of the next and of whatever rises through that roof', () => {
    for (let seed = 0; seed < 40; seed++) {
      const rng = seededRandom(seed);
      const masses = massesOf(LOT, 7, CITY, rng);
      const things = roofThingsOf(masses, CITY, rng);
      const taken = new Set<string>();
      for (const { x, y, w, h, foot } of things) {
        for (let at = 0; at < w * h; at++) {
          const cell = { x: x + (at % w), y: y + Math.floor(at / w) };
          expect(heightOverCell(masses, cell)).toBe(foot);
          expect(taken.has(`${cell.x},${cell.y}`)).toBe(false);
          taken.add(`${cell.x},${cell.y}`);
        }
      }
    }
  });

  it('stands a sign at the edge of its roof, looking out over the street', () => {
    const outward = { 0: LOT.y + LOT.h, 90: LOT.x, 180: LOT.y, 270: LOT.x + LOT.w } as Record<number, number>;
    const signs = Array.from({ length: 30 }, (_unused, seed) => roofed('billboard', 7, seed)).flat();

    expect(new Set(signs.map(({ turn }) => turn)).size).toBe(4);
    for (const { x, y, w, h, turn } of signs) {
      const edge = { 0: y + h, 90: x, 180: y, 270: x + w }[turn];
      expect(edge).toBe(outward[turn]);
      expect([w, h]).toEqual(turn % 180 === 0 ? [2, 1] : [1, 2]);
    }
  });

  it('has nobody land on a low building, and leaves the roofs of a town that says nothing of them bare', () => {
    const pads = (tall: number) => Array.from({ length: 12 }, (_unused, seed) => roofed('helipad', tall, seed)).flat();

    expect(pads(7).length).toBeGreaterThan(0);
    expect(pads(4)).toEqual([]);
    expect(roofThingsOf(massed('block'), { ...CITY, roof: undefined }, seededRandom(1))).toEqual([]);
  });
});
