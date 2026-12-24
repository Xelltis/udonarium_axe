import {
  BATTLEFIELD_THING_IDS,
  type BattlefieldBuild,
  type BattlefieldBuildOptions,
  battlefieldZoneTints,
  buildBattlefield,
} from '@axe/domain/tabletop/battlefield/battlefield-blocks';
import { groundRuleOf } from '@axe/domain/tabletop/battlefield/battlefield-climate';
import { BATTLEFIELD_GROUND_IDS, BATTLEFIELD_GROUNDS } from '@axe/domain/tabletop/battlefield/battlefield-ground';
import {
  BATTLEFIELD_BUILDING_LOOKS,
  BATTLEFIELD_MODEL_IDS,
  BATTLEFIELD_MODEL_SIZES,
} from '@axe/domain/tabletop/battlefield/battlefield-models';
import { type BattlefieldPlan, planBattlefield } from '@axe/domain/tabletop/battlefield/battlefield-plan';
import {
  BATTLEFIELD_COMPOSITION_IDS,
  BATTLEFIELD_COMPOSITIONS,
  type BattlefieldCompositionId,
  type BattlefieldMakeup,
} from '@axe/domain/tabletop/battlefield/battlefield-request';
import { cellCenterOf, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { groundChunksOfRaster } from '@axe/domain/tabletop/ground/ground-raster';
import { groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { MAP_HEAVY_TERRAINS, MAP_MAX_TERRAINS, type MapBlock, type MapRect } from '@axe/domain/tabletop/map-blocks';
import { blockCorner } from '@axe/domain/tabletop/map-grid';
import { blockedByTerrain, terrainBlocksJump } from '@axe/domain/tabletop/move/blocked-cells';
import { Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';

const GRIDS = [GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL];
const CELL_PX = 50;

/** Drawn with every model there will be, and built of blocks. */
const LOOKS: Readonly<Record<'models' | 'blocks', BattlefieldBuildOptions>> = {
  models: { models: true, hasModel: () => true },
  blocks: { models: false },
};
const BOTH_LOOKS = ['models', 'blocks'] as const;

const EVERYTHING: BattlefieldMakeup = {
  climate: 'green',
  towns: 2,
  forts: 1,
  forest: 'many',
  mountain: 'many',
  river: 'many',
  coast: 'many',
  lake: 'many',
  harbour: true,
};
const WILDS: BattlefieldMakeup = { ...EVERYTHING, towns: 0, forts: 0, coast: 'none', lake: 'none' };

/** The boards planned so far, which the checks look over by turns rather than plan again each. */
const planned = new Map<string, BattlefieldPlan>();

afterAll(() => planned.clear());

function planFor(makeup: BattlefieldMakeup, seed: number, size = 40, gridType = GridType.SQUARE): BattlefieldPlan {
  const key = JSON.stringify([makeup, seed, size, gridType]);
  const plan = planned.get(key) ?? planBattlefield({ makeup, size, gridType, seed });
  planned.set(key, plan);
  return plan;
}

function planOf(id: BattlefieldCompositionId, seed: number, size?: number, gridType?: GridType): BattlefieldPlan {
  return planFor(BATTLEFIELD_COMPOSITIONS[id], seed, size, gridType);
}

/** A block stood on the table as the table's own building of a map stands it. */
function stood(block: MapBlock, gridType: GridType): Terrain {
  const { rect, footprint } = block;
  const width = footprint?.w ?? rect.w;
  const depth = footprint?.d ?? rect.h;
  const terrain = Terrain.create('block', width, depth, block.height ?? 1, '', '');
  terrain.mode = block.floorOnly ? TerrainViewState.FLOOR : TerrainViewState.ALL;
  terrain.blocksClimb = block.blocksClimb === true;
  if (block.altitude) terrain.altitude = block.altitude;
  const corner = blockCorner(block, { type: gridType, sizePx: CELL_PX });
  const x = corner.x + ((rect.w - width) / 2) * CELL_PX;
  const y = corner.y + ((rect.h - depth) / 2) * CELL_PX;
  terrain.location = { name: 'table', x, y };
  return terrain;
}

function groundsOf(plan: BattlefieldPlan, matches: (index: number) => boolean): number[] {
  return Array.from(plan.ground.keys()).filter(matches);
}

function coveredBy(plan: BattlefieldPlan, rects: readonly MapRect[]): number[] {
  const cells: number[] = [];
  for (const { x, y, w, h } of rects) {
    for (let row = y; row < y + h; row++) for (let at = x; at < x + w; at++) cells.push(row * plan.width + at);
  }
  return cells.sort((left, right) => left - right);
}

describe('how many blocks a battlefield is', () => {
  it.each(BOTH_LOOKS)('stays light for a town, a wood and a coast 40 by 30, in %s', (look) => {
    for (const gridType of GRIDS) {
      for (let seed = 1; seed <= 6; seed++) {
        const { blocks } = buildBattlefield(planOf('coast', seed, 40, gridType), LOOKS[look]).blocks;
        expect(blocks.length, `seed ${seed}, grid ${gridType}`).toBeLessThanOrEqual(MAP_HEAVY_TERRAINS);
      }
    }
  });

  it.each(BOTH_LOOKS.flatMap((look) => GRIDS.map((gridType) => [look, gridType] as const)))(
    'stays within what a table carries whatever is asked for, in %s, on grid %i',
    (look, gridType) => {
      const makeups = [...BATTLEFIELD_COMPOSITION_IDS.map((id) => BATTLEFIELD_COMPOSITIONS[id]), EVERYTHING, WILDS];
      for (const makeup of makeups) {
        for (const seed of [1, 2]) {
          const plan = planFor(makeup, seed, 60, gridType);
          expect(buildBattlefield(plan, LOOKS[look]).blocks.blocks.length).toBeLessThanOrEqual(MAP_MAX_TERRAINS);
        }
      }
    }
  );

  it.each(BOTH_LOOKS)('leaves a few trees out where there are more of them than a table carries, in %s', (look) => {
    const laid = planFor({ ...EVERYTHING, towns: 1, river: 'none', coast: 'none', harbour: false }, 4, 60);
    const plan = { ...laid, groves: [...laid.groves, ...laid.groves.slice(0, 40)] };
    const { blocks } = buildBattlefield(plan, LOOKS[look]).blocks;
    const trees = blocks.filter(({ thing }) => thing === 'tree').length;

    expect(blocks.length).toBe(MAP_MAX_TERRAINS);
    expect(trees).toBeLessThan(plan.groves.length);
    expect(trees).toBeGreaterThan(plan.groves.length * 0.9);
  });
});

describe('where a piece may stand on a battlefield', () => {
  const boards = (['coast', 'port', 'fort', 'river'] as const).flatMap((id) =>
    GRIDS.flatMap((gridType) => BOTH_LOOKS.map((look) => [id, gridType, look] as const))
  );

  it.each(boards)('is everywhere but on its houses, walls and peaks, as %s on grid %s in %s', (id, gridType, look) => {
    const plan = planOf(id, 4, 20, gridType);
    const { blocks } = buildBattlefield(plan, LOOKS[look]).blocks;
    const grid = cellGridOf(plan.width, plan.height, CELL_PX, gridType);
    const terrains = blocks.map((block) => stood(block, gridType));
    const barred = groundsOf(plan, (index) => BATTLEFIELD_GROUNDS[BATTLEFIELD_GROUND_IDS[plan.ground[index]]].barred);

    for (const stops of [undefined, terrainBlocksJump]) {
      const shut = blockedByTerrain(grid, terrains, stops);
      expect(groundsOf(plan, (index) => shut.get(index))).toEqual(barred);
    }
  });

  it.each(BOTH_LOOKS)('is on the ground in a wood and on no part of a tree, in %s', (look) => {
    for (const gridType of GRIDS) {
      const plan = planOf('lake', 2, 40, gridType);
      const grid = cellGridOf(plan.width, plan.height, CELL_PX, gridType);
      const { blocks } = buildBattlefield(plan, LOOKS[look]).blocks;
      const trees = blocks.filter(({ thing, floorOnly }) => thing === 'tree' && !floorOnly);
      if (look === 'models') expect(trees).toEqual([]);
      else expect(trees.length).toBeGreaterThan(0);
      for (const tree of trees) {
        const { location, width, depth } = stood(tree, gridType);
        for (const index of coveredBy(plan, [tree.rect])) {
          const { x, y } = cellCenterOf(grid, index);
          const over =
            x >= location.x &&
            x <= location.x + width * CELL_PX &&
            y >= location.y &&
            y <= location.y + depth * CELL_PX;
          expect(over).toBe(false);
        }
      }
      const flat = blocks.filter(({ floorOnly }) => floorOnly);
      expect(flat.every(({ height, blocksSight }) => (height ?? 1) < 0.05 && !blocksSight)).toBe(true);
    }
  });

  it('has a tree on every cell of its woods', () => {
    for (const gridType of GRIDS) {
      const plan = planOf('coast', 3, 40, gridType);
      const wooded = groundsOf(plan, (index) => BATTLEFIELD_GROUND_IDS[plan.ground[index]] === 'forest');
      const { blocks } = buildBattlefield(plan, LOOKS.models).blocks;
      expect(
        coveredBy(
          plan,
          blocks.filter(({ thing }) => thing === 'tree').map(({ rect }) => rect)
        )
      ).toEqual(wooded);
    }
  });
});

describe('the ground of a battlefield', () => {
  it('costs what the rules of its grounds say, once each, and nothing where costs are left off', () => {
    for (const id of ['coast', 'fort', 'river', 'frozenLake', 'volcano'] as const) {
      const plan = planOf(id, 2);
      const { climate } = plan.request.makeup;
      const { slows = [] } = buildBattlefield(plan).blocks;
      const costs = new Uint8Array(plan.ground.length);
      for (const { rect, extraCost } of slows) for (const index of coveredBy(plan, [rect])) costs[index] += extraCost;
      const wanted = plan.ground.map((ground) => groundRuleOf(BATTLEFIELD_GROUND_IDS[ground], climate).extraCost);
      expect(costs).toEqual(wanted);
      expect(buildBattlefield(plan, { costs: false }).blocks.slows).toBeUndefined();
    }
  });

  it('is painted all over, no cell twice', () => {
    for (const gridType of GRIDS) {
      const plan = planOf('port', 2, 40, gridType);
      const { paint } = buildBattlefield(plan).blocks;
      expect(
        coveredBy(
          plan,
          paint.map(({ rect }) => rect)
        )
      ).toEqual(Array.from(plan.ground.keys()));
    }
  });

  it('is under water wherever it is wet and nowhere else, a river running where it does', () => {
    for (const gridType of GRIDS) {
      for (const id of ['port', 'river', 'lake'] as const) {
        const plan = planOf(id, 2, 40, gridType);
        const ambiences = buildBattlefield(plan).blocks.ambiences.filter(({ kind }) => kind === 'water');
        const wet = groundsOf(plan, (index) =>
          ['sea', 'lake', 'shallows', 'river'].includes(BATTLEFIELD_GROUND_IDS[plan.ground[index]])
        );
        expect(
          coveredBy(
            plan,
            ambiences.map(({ rect }) => rect)
          )
        ).toEqual(wet);
        const running = ambiences.filter(({ water }) => (water?.flowSpeed ?? 0) > 0).map(({ rect }) => rect);
        const river = groundsOf(plan, (index) => BATTLEFIELD_GROUND_IDS[plan.ground[index]] === 'river');
        expect(coveredBy(plan, running)).toEqual(river);
      }
    }
  });

  it('runs with lava where a volcano has it, which burns whoever is in it unless costs are left off', () => {
    const plan = planOf('volcano', 2);
    const { ambiences, harms = [] } = buildBattlefield(plan).blocks;
    const lava = groundsOf(plan, (index) => BATTLEFIELD_GROUND_IDS[plan.ground[index]] === 'river');
    const covered = (rects: readonly { rect: MapRect }[]) =>
      coveredBy(
        plan,
        rects.map(({ rect }) => rect)
      );

    expect(lava.length).toBeGreaterThan(0);
    expect(covered(ambiences.filter(({ kind }) => kind === 'lava'))).toEqual(lava);
    expect(ambiences.filter(({ kind }) => kind === 'water')).toEqual([]);
    expect(covered(harms)).toEqual(lava);
    expect(harms.every(({ amount, thing }) => amount !== '' && thing === 'lava')).toBe(true);
    expect(buildBattlefield(plan, { costs: false }).blocks.harms).toBeUndefined();
    expect(buildBattlefield(planOf('river', 2)).blocks.harms).toBeUndefined();
  });

  it('is frozen over in a land of snow, its ice lying still', () => {
    const { ambiences } = buildBattlefield(planOf('snowTown', 2)).blocks;

    expect(ambiences.length).toBeGreaterThan(0);
    expect(ambiences.every(({ water }) => water?.ice === 1 && !water.flowSpeed)).toBe(true);
  });

  it('is grown over only where it is wild, clear of where the sides come up', () => {
    const plan = planOf('marsh', 2);
    const grown = buildBattlefield(plan).blocks.ambiences.filter(({ kind }) => kind === 'grass');
    const under = coveredBy(
      plan,
      grown.map(({ rect }) => rect)
    );
    const zoned = new Set(
      coveredBy(
        plan,
        plan.zones.map(({ rect }) => rect)
      )
    );

    expect(under.length).toBeGreaterThan(0);
    for (const index of under) {
      expect(BATTLEFIELD_GROUND_IDS[plan.ground[index]]).toBe('plain');
      expect(zoned.has(index)).toBe(false);
    }
  });

  it('stands at the level of each cell over its middle, and is level out to the edges of the plain', () => {
    for (const gridType of GRIDS) {
      const plan = planBattlefield({ makeup: WILDS, size: 20, gridType, seed: 3 });
      const surface = groundSurfaceOf(groundChunksOfRaster(buildBattlefield(plan).ground!));
      const grid = cellGridOf(plan.width, plan.height, 1, gridType);
      plan.levels.forEach((level, index) => {
        const { x, y } = cellCenterOf(grid, index);
        if (gridType === GridType.SQUARE) expect(surface.heightAt(x, y)).toBeCloseTo(level, 1);
        else expect(Math.abs(surface.heightAt(x, y) - level)).toBeLessThan(0.65);
        if (gridType !== GridType.SQUARE || BATTLEFIELD_GROUND_IDS[plan.ground[index]] !== 'plain') return;
        for (const dx of [-0.5, 0, 0.5]) {
          for (const dy of [-0.5, 0, 0.5]) expect(surface.heightAt(x + dx, y + dy)).toBeCloseTo(plan.land, 1);
        }
      });
    }
  });

  it('wears its land where nobody has built, and nothing over the middle of anything built or where a side comes up', () => {
    for (const gridType of GRIDS) {
      const plan = planOf('fort', 2, 40, gridType);
      const zoned = new Set(
        coveredBy(
          plan,
          plan.zones.map(({ rect }) => rect)
        )
      );
      const surface = groundSurfaceOf(groundChunksOfRaster(buildBattlefield(plan).ground!));
      const grid = cellGridOf(plan.width, plan.height, 1, gridType);
      plan.ground.forEach((ground, index) => {
        const { x, y } = cellCenterOf(grid, index);
        const shares = surface.paintAt(Math.round(x * 2), Math.round(y * 2));
        const worn = Array.from(shares ?? []).reduce((sum, share) => sum + share, 0);
        const kind = BATTLEFIELD_GROUND_IDS[ground];
        if (zoned.has(index) || kind === 'court' || kind === 'rampart') expect(worn, kind).toBe(0);
        else if (['plain', 'road', 'forest', 'mountain', 'peak'].includes(kind)) expect(worn, kind).toBeGreaterThan(5);
      });
    }
  });

  it('shows what is slow to cross in a paler colour under snow', () => {
    const colorsOf = (season: '' | 'winter') => {
      const plan = planBattlefield({ makeup: WILDS, size: 20, season, seed: 3 });
      return new Set((buildBattlefield(plan).blocks.slows ?? []).map(({ color }) => color));
    };

    expect(colorsOf('')).toContain(BATTLEFIELD_GROUNDS.hill.color);
    expect(colorsOf('winter')).not.toContain(BATTLEFIELD_GROUNDS.hill.color);
    expect(colorsOf('winter')).toContain(BATTLEFIELD_GROUNDS.river.color);
  });

  it('is left flat on a board with neither water nor hills', () => {
    expect(buildBattlefield(planOf('town', 1)).ground).toBeNull();
  });
});

describe('what stands on a battlefield', () => {
  function modelsOf({ blocks }: BattlefieldBuild): string[] {
    return blocks.blocks.flatMap(({ model }) => (model ? [model] : []));
  }

  it('is drawn as models only where they are asked for and there are any', () => {
    const plan = planOf('port', 2);

    expect(modelsOf(buildBattlefield(plan, LOOKS.blocks))).toEqual([]);
    const drawn = new Set(modelsOf(buildBattlefield(plan, LOOKS.models)));
    expect([...drawn]).toEqual(expect.arrayContaining(['house_small', 'grove_single', 'grove_quad', 'pier_wood']));
    const missing = { models: true, hasModel: (model: string) => !model.startsWith('grove') };
    const trees = buildBattlefield(plan, missing).blocks.blocks.filter(({ thing }) => thing === 'tree');
    expect(trees.length).toBeGreaterThan(0);
    expect(trees.some(({ model }) => model)).toBe(false);
  });

  it('turns a building to face its street', () => {
    const plan = planOf('town', 2);
    const { blocks } = buildBattlefield(plan, LOOKS.models).blocks;
    const turns = { s: 0, w: 90, n: 180, e: 270 };

    for (const building of plan.towns[0].buildings) {
      const block = blocks.find(({ rect }) => rect === building.rect);
      expect(block?.modelTurn).toBe(turns[building.faces]);
      expect(block?.model).toBe(BATTLEFIELD_BUILDING_LOOKS[building.kind].model);
    }
  });

  it('lays a bridge along the way it runs', () => {
    const plan = planOf('river', 5);
    const bridges = buildBattlefield(plan, LOOKS.models).blocks.blocks.filter(({ thing }) => thing === 'bridge');

    expect(bridges.length).toBe(plan.crossings.length);
    plan.crossings.forEach(({ rect, along }, at) => {
      expect(bridges[at]).toMatchObject({ rect, floorOnly: true, blocksClimb: false });
      expect(bridges[at].modelTurn ?? 0).toBe(along === 'x' ? 0 : 90);
      expect(along === 'x' ? rect.h : rect.w).toBe(1);
    });
  });

  it.each(['modern', 'sf'] as const)('is built of blocks of flats in a town of the %s kind', (townStyle) => {
    const plan = planBattlefield({ makeup: BATTLEFIELD_COMPOSITIONS.town, size: 40, seed: 2, townStyle });
    const { blocks, paint } = buildBattlefield(plan, LOOKS.models).blocks;
    const buildings = blocks.filter(({ thing }) => thing === 'building');

    expect(buildings.length).toBe(plan.towns[0].buildings.length);
    expect(buildings.every(({ height = 0 }) => height >= 2 && height <= 5.5)).toBe(true);
    expect(buildings.every(({ model }) => model?.startsWith('town_'))).toBe(true);
    const textures = paint.map(({ material }) => (material?.kind === 'texture' ? material.id : ''));
    expect(textures).toContain(townStyle === 'modern' ? 'asphalt' : 'sf_road');
  });

  it('shows where each side comes up, unless it is left off', () => {
    const plan = planOf('river', 1);
    const tints = battlefieldZoneTints(plan);

    expect(tints.map(({ side, rect }) => ({ side, rect }))).toEqual(plan.zones);
    expect(new Set(tints.map(({ color }) => color)).size).toBe(2);
    expect(tints.every(({ opacity }) => opacity < 1)).toBe(true);
    expect(buildBattlefield(plan).blocks.tints).toEqual(tints);
    expect(buildBattlefield(plan, { zones: false }).blocks.tints).toEqual([]);
  });

  it.each(['plain', 'sand'] as const)('shows the sides as blue and red on %s, not as what the two mix to', (ground) => {
    const channels = (hex: string): number[] => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
    const under = channels(BATTLEFIELD_GROUNDS[ground].color);
    const seen = battlefieldZoneTints(planOf('river', 1)).map(({ side, color, opacity }) => {
      const [red, green, blue] = channels(color).map((each, at) => each * opacity + under[at] * (1 - opacity));
      return side === 'ally' ? blue - Math.max(red, green) : red - Math.max(green, blue);
    });

    expect(
      seen.every((lead) => lead > 60),
      seen.join()
    ).toBe(true);
  });

  it('lies under what its season lays over it, below where the sides come up, laid out as in summer', () => {
    const summer = planOf('coast', 3);
    const winter = planBattlefield({ ...summer.request, season: 'winter' });
    const { blocks } = buildBattlefield(winter);
    const zones = battlefieldZoneTints(winter);
    const washes = blocks.tints!.slice(0, -zones.length);
    const wet = ['sea', 'lake', 'shallows', 'river'];

    expect(winter.ground).toEqual(summer.ground);
    expect(blocks.tints!.slice(-zones.length)).toEqual(zones);
    expect(
      coveredBy(
        winter,
        washes.map(({ rect }) => rect)
      )
    ).toEqual(groundsOf(winter, (index) => !wet.includes(BATTLEFIELD_GROUND_IDS[winter.ground[index]])));
  });

  it('grows the trees its season has, and the ordinary ones where there are none of its own', () => {
    const plan = planBattlefield({ ...planOf('lake', 2).request, season: 'autumn' });
    const treesOf = (options: BattlefieldBuildOptions) =>
      buildBattlefield(plan, options).blocks.blocks.filter(({ thing }) => thing === 'tree');
    const ordinary = { models: true, hasModel: (model: string) => !model.endsWith('Autumn') };

    expect(new Set(treesOf(LOOKS.models).map(({ model }) => model))).toEqual(
      new Set(['grove_singleAutumn', 'grove_quadAutumn'])
    );
    expect(new Set(treesOf(ordinary).map(({ model }) => model))).toEqual(new Set(['grove_single', 'grove_quad']));
    const crowns = treesOf(LOOKS.blocks).map(({ skin }) => JSON.stringify(skin?.top));
    expect(crowns.some((crown) => crown?.includes('"sand"'))).toBe(true);
    expect(crowns.some((crown) => crown?.includes('"forest"'))).toBe(false);
  });

  it('stands the mountains of its land, and the ordinary ones where there are none of its own', () => {
    const plan = planOf('canyon', 2);
    const mountainsOf = (options: BattlefieldBuildOptions) =>
      buildBattlefield(plan, options).blocks.blocks.flatMap(({ thing, model }) => (thing === 'outcrop' ? [model] : []));
    const ordinary = { models: true, hasModel: (model: string) => !model.endsWith('Desert') };

    expect(mountainsOf(LOOKS.models).length).toBeGreaterThan(0);
    expect(mountainsOf(LOOKS.models).every((model) => model?.endsWith('Desert'))).toBe(true);
    expect(mountainsOf(ordinary)).toEqual(mountainsOf(LOOKS.models).map((model) => model?.replace('Desert', '')));
  });

  it('is laid and built on a table without cells as on squares', () => {
    const { request } = planOf('port', 2, 20);
    const squares = buildBattlefield(planBattlefield(request), LOOKS.models);
    const without = buildBattlefield(planBattlefield({ ...request, gridType: GridType.NONE }), LOOKS.models);

    expect(without).toEqual(squares);
  });
});

describe('the models a battlefield is to have', () => {
  it('are each as wide and deep as what is stood on their blocks', () => {
    const footprints = {
      houseSmall: [2, 2],
      houseLong: [3, 2],
      houseLarge: [3, 3],
      shop: [2, 2],
      inn: [3, 3],
      church: [3, 3],
    };
    for (const [kind, [wide, deep]] of Object.entries(footprints)) {
      const { model } = BATTLEFIELD_BUILDING_LOOKS[kind as keyof typeof footprints];
      expect(BATTLEFIELD_MODEL_SIZES[model]).toMatchObject({ wide, deep, fit: 'stretch' });
    }
    expect(Object.keys(BATTLEFIELD_MODEL_SIZES)).toEqual([...BATTLEFIELD_MODEL_IDS]);
  });

  it('are called on the table by names of a battlefield or ones other maps have', () => {
    const others = ['building', 'fountain', 'well', 'marketStallFruit', 'marketStallCloth', 'marketStallPottery'];
    const named = new Set([...BATTLEFIELD_THING_IDS, ...others, 'stoneWall', 'tower', 'tree', 'outcrop']);
    for (const id of BATTLEFIELD_COMPOSITION_IDS) {
      const { blocks } = buildBattlefield(planOf(id, 3), LOOKS.models).blocks;
      for (const { thing } of blocks) expect(named).toContain(thing);
    }
  });
});
