import { isWallTextureId } from '@axe/domain/media/texture-catalog';
import { FIELD_ATMOSPHERES, TownPlan } from '@axe/domain/tabletop/field/field-atmosphere';
import { planField } from '@axe/domain/tabletop/field/field-generator';
import { heightOverCell } from '@axe/domain/tabletop/field/town-buildings';
import { FieldBuilding, layTown, TownGround } from '@axe/domain/tabletop/field/town-layout';
import { ROOF_THING_LOOKS } from '@axe/domain/tabletop/field/town-models';
import { GridType } from '@axe/domain/tabletop/game-table';

const SEEDS = [1, 7, 42, 1234, 99999];
const CITY = FIELD_ATMOSPHERES.city.town!;
const FUTURE = FIELD_ATMOSPHERES.sfCity.town!;
const ROWS = FIELD_ATMOSPHERES.slum.town!;
const DUMP = FIELD_ATMOSPHERES.dump.town!;
const TOWNS = [CITY, FUTURE, ROWS, DUMP];
const WIDTH = 40;
const HEIGHT = 30;

function builtOn(town: TownGround): Uint8Array {
  const taken = new Uint8Array(WIDTH * HEIGHT);
  for (const building of town.buildings) {
    for (let dy = 0; dy < building.h; dy++) {
      for (let dx = 0; dx < building.w; dx++) taken[(building.y + dy) * WIDTH + building.x + dx]++;
    }
  }
  return taken;
}

/** How many cells of street and pavement there are, and whether they all join up. */
function streets(town: TownGround, plan: TownPlan): { cells: number; joined: boolean } {
  const walkable = (index: number) =>
    town.ground[index] === plan.zones.street ||
    town.ground[index] === plan.zones.kerb ||
    (plan.zones.puddle !== undefined && town.ground[index] === plan.zones.puddle);
  const all = [...town.ground.keys()].filter(walkable);
  const seen = new Set([all[0]]);
  const queue = [all[0]];
  for (let head = 0; head < queue.length; head++) {
    const x = queue[head] % WIDTH;
    const y = Math.floor(queue[head] / WIDTH);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= WIDTH || ny >= HEIGHT) continue;
      const next = ny * WIDTH + nx;
      if (!walkable(next) || seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return { cells: all.length, joined: seen.size === all.length };
}

/** Whether a building stands with one side against the pavement. */
function facesPavement(town: TownGround, plan: TownPlan, building: FieldBuilding): boolean {
  const at = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT && town.ground[y * WIDTH + x] === plan.zones.kerb;
  for (let dx = 0; dx < building.w; dx++) {
    if (at(building.x + dx, building.y - 1) || at(building.x + dx, building.y + building.h)) return true;
  }
  for (let dy = 0; dy < building.h; dy++) {
    if (at(building.x - 1, building.y + dy) || at(building.x + building.w, building.y + dy)) return true;
  }
  return false;
}

function middleOf(building: FieldBuilding): number {
  return Math.hypot(building.x + building.w / 2 - WIDTH / 2, building.y + building.h / 2 - HEIGHT / 2);
}

describe('layTown()', () => {
  it('joins every street to every other, so the whole town can be walked', () => {
    for (const plan of TOWNS) {
      for (const seed of SEEDS) {
        const found = streets(layTown(plan, WIDTH, HEIGHT, seed, 50), plan);

        expect(found.cells).toBeGreaterThan(0);
        expect(found.joined).toBe(true);
      }
    }
  });

  it('puts every building on the board, on a lot, and never two on one cell', () => {
    for (const plan of TOWNS) {
      for (const seed of SEEDS) {
        const town = layTown(plan, WIDTH, HEIGHT, seed, 100);
        const taken = builtOn(town);

        expect(town.buildings.length).toBeGreaterThan(0);
        for (const building of town.buildings) {
          expect(building.x).toBeGreaterThanOrEqual(0);
          expect(building.y).toBeGreaterThanOrEqual(0);
          expect(building.x + building.w).toBeLessThanOrEqual(WIDTH);
          expect(building.y + building.h).toBeLessThanOrEqual(HEIGHT);
          expect(town.ground[building.y * WIDTH + building.x]).toBe(plan.zones.lot);
        }
        expect(Math.max(...taken)).toBe(1);
      }
    }
  });

  it('never builds on a lot too narrow to hold more than a sliver, nor on one bigger than the plan allows', () => {
    for (const plan of TOWNS) {
      const widest = Math.max(plan.lot.most + plan.lot.least - 1, plan.frontage ?? 0);
      for (const seed of SEEDS) {
        for (const building of layTown(plan, WIDTH, HEIGHT, seed, 100).buildings) {
          expect(Math.min(building.w, building.h)).toBeGreaterThanOrEqual(2);
          expect(Math.max(building.w, building.h)).toBeLessThanOrEqual(widest);
        }
      }
    }
  });

  it('builds each as tall as the plan allows and no taller, in one of the facades it offers', () => {
    for (const plan of TOWNS) {
      const worn = new Set<number>();
      for (const seed of SEEDS) {
        for (const building of layTown(plan, WIDTH, HEIGHT, seed, 50).buildings) {
          expect(building.height).toBeGreaterThanOrEqual(plan.storeys.least);
          expect(building.height).toBeLessThanOrEqual(plan.storeys.most);
          worn.add(building.skin);
        }
      }
      expect([...worn].sort()).toEqual(plan.skins.map((_, index) => index));
    }
  });

  it('raises the tallest towers in the middle of a city', () => {
    for (const plan of [CITY, FUTURE]) {
      for (const seed of SEEDS) {
        const buildings = layTown(plan, WIDTH, HEIGHT, seed, 100).buildings;
        const byNearness = [...buildings].sort((left, right) => middleOf(left) - middleOf(right));
        const half = Math.floor(byNearness.length / 2);
        const mean = (some: FieldBuilding[]) => some.reduce((sum, each) => sum + each.height, 0) / some.length;

        expect(mean(byNearness.slice(0, half))).toBeGreaterThan(mean(byNearness.slice(half)));
      }
    }
  });

  it('masses a building of boxes that cover its lot, no two over one another, the highest as tall as it stands', () => {
    for (const plan of TOWNS) {
      for (const seed of SEEDS) {
        for (const { x, y, w, h, height, masses } of layTown(plan, WIDTH, HEIGHT, seed, 100).buildings) {
          expect(Math.max(...masses.map(({ top }) => top))).toBe(height);
          for (let at = 0; at < w * h; at++) {
            const over = masses.filter(
              (mass) =>
                x + (at % w) >= mass.x &&
                x + (at % w) < mass.x + mass.w &&
                y + Math.floor(at / w) >= mass.y &&
                y + Math.floor(at / w) < mass.y + mass.h
            );
            expect(over[0].foot).toBe(0);
            for (let next = 1; next < over.length; next++) expect(over[next].foot).toBe(over[next - 1].top);
          }
        }
      }
    }
  });

  it('shapes the tall buildings of a city, and leaves the houses of a row plain', () => {
    const buildings = SEEDS.flatMap((seed) => layTown(CITY, WIDTH, HEIGHT, seed, 100).buildings);
    const shaped = buildings.filter(({ masses }) => masses.length > 1);

    expect(shaped.length).toBeGreaterThan(buildings.length * 0.4);
    expect(new Set(shaped.map(({ masses }) => masses.length))).toEqual(new Set([2, 3]));
    for (const { masses } of layTown(ROWS, WIDTH, HEIGHT, 42, 100).buildings) expect(masses.length).toBe(1);
  });

  it('dresses a building only in a facade that is built as high as it stands', () => {
    for (const plan of [CITY, FUTURE]) {
      for (const seed of SEEDS) {
        for (const { height, skin } of layTown(plan, WIDTH, HEIGHT, seed, 100).buildings) {
          const { least = 0, most = Infinity } = plan.skins[skin];
          expect(height).toBeGreaterThanOrEqual(least);
          expect(height).toBeLessThanOrEqual(most);
        }
      }
    }
  });

  it('dresses no two buildings put up one after another alike, where their town has another facade for them', () => {
    for (const seed of SEEDS) {
      const { buildings } = layTown(CITY, WIDTH, HEIGHT, seed, 100);
      for (let next = 1; next < buildings.length; next++) {
        expect(buildings[next].skin).not.toBe(buildings[next - 1].skin);
      }
    }
  });

  it('lines a block of row houses with them along the pavement and keeps the yards behind them', () => {
    for (const seed of SEEDS) {
      const town = layTown(ROWS, WIDTH, HEIGHT, seed, 100);
      const taken = builtOn(town);
      const yards = [...town.ground.keys()].filter((index) => town.ground[index] === ROWS.zones.lot && !taken[index]);

      for (const building of town.buildings) expect(facesPavement(town, ROWS, building)).toBe(true);
      expect(town.buildings.some((building) => Math.min(building.w, building.h) === ROWS.frontage)).toBe(true);
      expect(yards.length).toBeGreaterThan(0);
    }
  });

  it('builds more of the lots up the higher the density', () => {
    for (const plan of TOWNS) {
      const count = (density: number) =>
        SEEDS.reduce((sum, seed) => sum + layTown(plan, WIDTH, HEIGHT, seed, density).buildings.length, 0);

      expect(count(0)).toBeLessThan(count(50));
      expect(count(50)).toBeLessThan(count(100));
    }
  });

  it('runs the avenues of a planned town straight across the board', () => {
    for (const plan of [CITY, FUTURE, ROWS]) {
      const town = layTown(plan, WIDTH, HEIGHT, 42, 100);
      const taken = builtOn(town);
      const open = (x: number) => [...Array(HEIGHT).keys()].every((y) => taken[y * WIDTH + x] === 0);

      expect([...Array(WIDTH).keys()].some(open)).toBe(true);
    }
  });

  it('lets the lanes of the dump wander, where no avenue runs straight across it', () => {
    const straight = (town: TownGround) => {
      const taken = builtOn(town);
      return [...Array(WIDTH).keys()].filter((x) => [...Array(HEIGHT).keys()].every((y) => taken[y * WIDTH + x] === 0))
        .length;
    };

    expect(SEEDS.some((seed) => straight(layTown(DUMP, WIDTH, HEIGHT, seed, 100)) === 0)).toBe(true);
  });

  it('knocks the shacks of the dump off square, and leaves every other town square to its streets', () => {
    const shacks = SEEDS.flatMap((seed) => layTown(DUMP, WIDTH, HEIGHT, seed, 50).buildings);

    expect(shacks.some((shack) => shack.spin !== 0)).toBe(true);
    expect(shacks.every((shack) => Math.abs(shack.spin) <= DUMP.spin!)).toBe(true);
    for (const plan of [CITY, FUTURE, ROWS]) {
      for (const building of layTown(plan, WIDTH, HEIGHT, 42, 50).buildings) expect(building.spin).toBe(0);
    }
  });

  it('floods only the lanes of the dump, and about as much of them as the plan says', () => {
    for (const seed of SEEDS) {
      const town = layTown(DUMP, WIDTH, HEIGHT, seed, 50);
      const flooded = [...town.ground].filter((band) => band === DUMP.zones.puddle).length;
      const street = [...town.ground].filter((band) => band === DUMP.zones.street).length;

      expect(flooded / (flooded + street)).toBeCloseTo(DUMP.puddles!, 1);
      for (const building of town.buildings) {
        expect(town.ground[building.y * WIDTH + building.x]).not.toBe(DUMP.zones.puddle);
      }
    }
    for (const plan of [CITY, FUTURE, ROWS]) {
      expect([...layTown(plan, WIDTH, HEIGHT, 42, 50).ground].every((band) => band <= 2)).toBe(true);
    }
  });

  it('lays out the same town twice for one seed, and another for another', () => {
    expect(layTown(CITY, WIDTH, HEIGHT, 42, 50)).toEqual(layTown(CITY, WIDTH, HEIGHT, 42, 50));
    expect(layTown(CITY, WIDTH, HEIGHT, 42, 50)).not.toEqual(layTown(CITY, WIDTH, HEIGHT, 43, 50));
  });
});

describe('a town on the table', () => {
  it('builds a building as a block to each of the boxes it is massed of on squares', () => {
    const plan = planField({ atmosphere: 'city', size: 40, density: 100, seed: 42 });
    const blocks = plan.blocks.blocks.filter((block) => block.thing === 'building');
    const { buildings } = plan.layout;

    expect(blocks.length).toBe(buildings.reduce((sum, { masses }) => sum + masses.length, 0));
    for (const { masses, skin } of buildings) {
      for (const { foot, top, ...rect } of masses) {
        const block = blocks.find(
          (each) => (each.altitude ?? 0) === foot && each.rect.x === rect.x && each.rect.y === rect.y
        )!;
        expect(block.rect).toEqual(rect);
        expect(block.height).toBeCloseTo(top - foot);
        expect(block.blocksSight).toBe(true);
        expect(block.skin?.side).toEqual({ kind: 'texture', id: CITY.skins[skin].side });
        expect(block.skin?.top).toEqual({ kind: 'texture', id: CITY.skins[skin].top });
      }
    }
  });

  it('builds a column to a cell on hexes, each as tall as the building stands over it, and only small things on them', () => {
    const plan = planField({ atmosphere: 'city', size: 60, density: 100, seed: 42, gridType: GridType.HEX_VERTICAL });
    const blocks = plan.blocks.blocks.filter((block) => block.thing === 'building');
    const cells = plan.layout.buildings.reduce((sum, building) => sum + building.w * building.h, 0);

    expect(blocks.length).toBe(cells);
    expect(blocks.every((block) => block.rect.w === 1 && block.rect.h === 1 && !block.altitude)).toBe(true);
    for (const { x, y, w, h, masses } of plan.layout.buildings) {
      for (let at = 0; at < w * h; at++) {
        const cell = { x: x + (at % w), y: y + Math.floor(at / w) };
        const block = blocks.find(({ rect }) => rect.x === cell.x && rect.y === cell.y)!;
        expect(block.height).toBe(heightOverCell(masses, cell));
      }
    }
    const units = plan.blocks.blocks.filter((block) => block.thing === 'roofUnit');
    expect(units.length).toBeGreaterThan(0);
    expect(units.every(({ rect }) => rect.w === 1 && rect.h === 1)).toBe(true);
  });

  it('stands what is on a roof on that roof, in stuff the building material leaves alone', () => {
    const plan = planField({ atmosphere: 'city', size: 40, density: 100, seed: 42 });
    const units = plan.blocks.blocks.filter((block) => block.thing === 'roofUnit');
    const things = plan.layout.buildings.flatMap(({ roof }) => roof);

    expect(units.length).toBe(things.length);
    for (const { x, y, w, h, foot, kind } of things) {
      const unit = units.find(({ rect, altitude }) => rect.x === x && rect.y === y && altitude === foot)!;
      expect(unit.rect).toEqual({ x, y, w, h });
      expect(unit.skin?.side).toEqual({ kind: 'texture', id: ROOF_THING_LOOKS[kind].skin });
      expect(isWallTextureId(ROOF_THING_LOOKS[kind].skin)).toBe(false);
    }
  });

  it('sets a shack of the dump in from the edge of its lot and turns it the way it stands', () => {
    const plan = planField({ atmosphere: 'dump', size: 40, density: 50, seed: 42 });
    const shack = plan.layout.buildings.find((building) => building.spin !== 0)!;
    const block = plan.blocks.blocks.find(
      (each) => each.thing === 'building' && each.rect.x === shack.x && each.rect.y === shack.y
    )!;

    expect(block.rotate).toBe(shack.spin);
    expect(block.footprint).toEqual({ w: shack.w - DUMP.inset! * 2, d: shack.h - DUMP.inset! * 2 });
  });

  it('keeps the water of an old walk-up in a wooden tank on its roof, and marks its streets as a city does', () => {
    const plan = planField({ atmosphere: 'slum', size: 40, density: 100, seed: 42 });
    const kinds = plan.layout.buildings.flatMap(({ roof }) => roof.map(({ kind }) => kind));

    expect(kinds).toContain('tub');
    expect(kinds).not.toContain('tank');
    expect(plan.blocks.inlays?.map(({ of }) => of)).toEqual([{ color: ROWS.markings }]);
    expect(planField({ atmosphere: 'dump', size: 40, density: 50, seed: 42 }).blocks.inlays).toBeUndefined();
  });

  it('lights its pavements by the lamps of the place, in the colours it asks for', () => {
    for (const seed of SEEDS) {
      for (const [id, kinds] of [
        ['city', ['streetlamp']],
        ['sfCity', ['neonpole']],
        ['slum', ['streetlamp', 'brazier']],
        ['dump', ['brazier', 'campfire']],
      ] as const) {
        const plan = planField({ atmosphere: id, size: 40, density: 50, seed });
        const fires = FIELD_ATMOSPHERES[id].fires!;

        expect(plan.blocks.lights.length).toBeGreaterThan(0);
        plan.blocks.lights.forEach((light, index) => {
          const at = light.y * plan.layout.width + light.x;
          expect(kinds as readonly string[]).toContain(light.kind);
          expect(fires.bands).toContain(plan.layout.ground[at]);
          expect(plan.layout.props[at]).toBe('');
          expect(light.color).toBe(fires.colors?.[index % fires.colors.length]);
        });
      }
    }
  });

  it('plants the squares of a city, and trees along the pavements of the row houses', () => {
    const city = planField({ atmosphere: 'city', size: 60, density: 50, seed: 7 });
    const rows = planField({ atmosphere: 'slum', size: 40, density: 50, seed: 7 });
    const bushes = city.layout.props.flatMap((mark, index) => (mark === 'bush' ? [index] : []));
    const trees = rows.layout.objects.filter((object) => object.prop === 'streetTree');

    expect(bushes.length).toBeGreaterThan(0);
    for (const index of bushes) expect(city.layout.ground[index]).toBe(CITY.zones.lot);
    expect(trees.length).toBeGreaterThan(0);
    for (const tree of trees) expect(rows.layout.ground[tree.y * rows.layout.width + tree.x]).toBe(ROWS.zones.kerb);
    for (const plan of [city, rows]) {
      for (const object of plan.layout.objects) {
        expect(plan.layout.props[object.y * plan.layout.width + object.x]).not.toBe('building');
      }
    }
  });
});
