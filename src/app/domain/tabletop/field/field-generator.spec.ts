import type { WallTextureId } from '@axe/domain/media/texture-catalog';
import {
  FIELD_ATMOSPHERE_IDS,
  FIELD_ATMOSPHERES,
  FIELD_PROP_SHAPES,
  fieldAtmosphereById,
  MAX_FIELD_SIZE,
} from '@axe/domain/tabletop/field/field-atmosphere';
import { fieldBoardSize, planField } from '@axe/domain/tabletop/field/field-generator';
import { propAt } from '@axe/domain/tabletop/field/field-layout';
import { FIELD_MODEL_IDS, fieldModelDrawnSize, type FieldModelId } from '@axe/domain/tabletop/field/field-models';
import {
  cellOfLayoutPoint,
  layoutPointOfSample,
  sampleOfLayoutPoint,
} from '@axe/domain/tabletop/field/field-sample-points';
import { STREAM_DEPTH } from '@axe/domain/tabletop/field/mill-stream';
import {
  cellDistancesFrom,
  settlementSiteOf,
  TERRACE_APRON_CELLS,
  TERRACE_BLEND_CELLS,
} from '@axe/domain/tabletop/field/settlement-terrace';
import { TOWN_KITS } from '@axe/domain/tabletop/field/town-models';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { MAP_MAX_TERRAINS } from '@axe/domain/tabletop/map-blocks';
import { boardExtentPx } from '@axe/domain/tabletop/map-grid';

const SEEDS = [1, 7, 42, 1234, 999];

describe('fieldBoardSize()', () => {
  it('lays a board three deep for every four across', () => {
    expect(fieldBoardSize(40)).toEqual({ width: 40, height: 30 });
    expect(fieldBoardSize(60)).toEqual({ width: 60, height: 45 });
  });

  it('holds to the sizes the panel offers', () => {
    expect(fieldBoardSize(2).width).toBe(20);
    expect(fieldBoardSize(500).width).toBe(MAX_FIELD_SIZE);
  });
});

describe('planField()', () => {
  it('stands each tree, bush and rock as one block drawn as a bundled model when asked, the rest as ever', () => {
    const built = planField({ atmosphere: 'woodland', size: 40, density: 50, seed: 7 });
    const modelled = planField({ atmosphere: 'woodland', size: 40, density: 50, seed: 7, models: true });

    expect(built.blocks.blocks.some((block) => block.model)).toBe(false);
    const dressed = modelled.blocks.blocks.filter((block) => block.model);
    expect(dressed.length).toBeGreaterThan(0);
    expect(dressed.every((block) => FIELD_MODEL_IDS.includes(block.model as FieldModelId))).toBe(true);
    const trees = modelled.layout.objects.filter((object) => object.prop === 'tree');
    expect(dressed.filter((block) => block.thing === 'tree')).toHaveLength(trees.length);
    expect(modelled.blocks.blocks.length).toBeLessThan(built.blocks.blocks.length);
    expect(modelled.blocks.blocks.filter((block) => block.thing === 'tree').every((block) => block.model)).toBe(true);
  });

  it('stands a thing drawn as a model in a block as large as the model is drawn, not over all its crown spreads to', () => {
    const modelled = planField({ atmosphere: 'woodland', size: 40, density: 50, seed: 7, models: true });

    const trees = modelled.blocks.blocks.filter((block) => block.thing === 'tree');
    for (const tree of trees) {
      const drawn = fieldModelDrawnSize(tree.model as FieldModelId, Math.min(tree.rect.w, tree.rect.h), 99);
      expect(tree.footprint!.w, JSON.stringify(tree)).toBeLessThan(tree.rect.w);
      expect(tree.footprint!.w / tree.height!).toBeCloseTo(drawn.across / drawn.tall, 6);
    }
  });

  it('grows a giant tree now and then, on raised ground too, with nothing else standing in its shade', () => {
    const plans = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) =>
      planField({ atmosphere: 'woodland', size: 60, density: 70, seed, relief: 2, models: true })
    );
    const giants = plans.flatMap((plan) =>
      plan.layout.objects.filter((object) => object.prop === 'giantTree').map((giant) => ({ giant, plan }))
    );

    expect(giants.length).toBeGreaterThan(0);
    for (const { giant, plan } of giants) {
      const reach = (giant.span - 1) / 2;
      const shaded = plan.layout.objects.filter(
        (other) => other !== giant && Math.abs(other.x - giant.x) <= reach && Math.abs(other.y - giant.y) <= reach
      );
      expect(shaded).toEqual([]);
      const others = plan.layout.objects.filter((other) => other !== giant && other.prop === 'giantTree');
      expect(others.every((other) => Math.max(Math.abs(other.x - giant.x), Math.abs(other.y - giant.y)) >= 14)).toBe(
        true
      );
    }
    const stood = plans.flatMap((plan) => plan.blocks.blocks.filter((block) => block.thing === 'giantTree'));
    expect(stood.length).toBe(giants.length);
    expect(stood.every((block) => block.model === 'tree_giant' && block.footprint!.w < block.rect.w)).toBe(true);
  });

  it('builds a town’s buildings of the kit for their facade, and their roofs’ plant, where models are asked for', () => {
    const built = planField({ atmosphere: 'city', size: 40, density: 60, seed: 7 });
    const modelled = planField({ atmosphere: 'city', size: 40, density: 60, seed: 7, models: true });
    const hexed = planField({
      atmosphere: 'slum',
      size: 40,
      density: 60,
      seed: 7,
      models: true,
      gridType: GridType.HEX_VERTICAL,
    });

    const buildings = modelled.blocks.blocks.filter((block) => block.thing === 'building');
    expect(buildings.length).toBeGreaterThan(0);
    for (const block of buildings) {
      expect(block.model).toBe(TOWN_KITS[(block.skin!.side as { id: WallTextureId }).id]);
    }
    const plant = modelled.blocks.blocks.filter((block) => block.thing === 'roofUnit');
    expect(plant.length).toBeGreaterThan(0);
    expect(plant.every((block) => block.model?.startsWith('roof_'))).toBe(true);
    expect(new Set(plant.map((block) => block.model)).size).toBeGreaterThan(3);
    expect(built.blocks.blocks.some((block) => block.model)).toBe(false);
    expect(hexed.blocks.blocks.filter((block) => block.thing === 'building').some((block) => block.model)).toBe(false);
  });

  it('stands each bush as a model of its own, as wide as it is drawn, where models are asked for', () => {
    const built = planField({ atmosphere: 'woodland', size: 40, density: 50, seed: 7 });
    const modelled = planField({ atmosphere: 'woodland', size: 40, density: 50, seed: 7, models: true });

    const bushes = modelled.blocks.blocks.filter((block) => block.thing === 'bush');
    expect(bushes.length).toBeGreaterThan(0);
    expect(bushes.every((bush) => bush.model && bush.rect.w === 1 && bush.footprint!.w < 1)).toBe(true);
    expect(built.blocks.blocks.filter((block) => block.thing === 'bush').some((bush) => bush.model)).toBe(false);
  });

  it('lays out the same field twice for one seed, and another for another', () => {
    const first = planField({ atmosphere: 'woodland', size: 40, density: 50, seed: 7 });
    const again = planField({ atmosphere: 'woodland', size: 40, density: 50, seed: 7 });
    const other = planField({ atmosphere: 'woodland', size: 40, density: 50, seed: 8 });

    expect([...again.layout.ground]).toEqual([...first.layout.ground]);
    expect(again.layout.props).toEqual(first.layout.props);
    expect([...other.layout.ground]).not.toEqual([...first.layout.ground]);
  });

  it('paints every cell of the board and no more', () => {
    for (const id of FIELD_ATMOSPHERE_IDS) {
      const plan = planField({ atmosphere: id, size: 30, density: 50, seed: 7 });
      const covered = new Set<number>();
      for (const patch of plan.blocks.paint) {
        for (let dy = 0; dy < patch.rect.h; dy++) {
          for (let dx = 0; dx < patch.rect.w; dx++) {
            covered.add((patch.rect.y + dy) * plan.layout.width + patch.rect.x + dx);
          }
        }
      }

      // Every cell is painted once, and a pool is painted again over the band it lies in.
      expect(covered.size).toBe(plan.layout.width * plan.layout.height);
      expect(plan.blocks.paint.every((patch) => patch.material)).toBe(true);
    }
  });

  it('grows every band of ground it was given, on a board big enough to hold them', () => {
    for (const id of FIELD_ATMOSPHERE_IDS.filter((each) => !fieldAtmosphereById(each).settlement)) {
      const plan = planField({ atmosphere: id, size: 50, density: 50, seed: 7 });
      const found = new Set(plan.layout.ground);

      expect(found.size).toBe(fieldAtmosphereById(id).bands.length);
    }
  });

  it('paints a village or a fort with the band of each part of it, and every part it laid', () => {
    for (const id of FIELD_ATMOSPHERE_IDS.filter((each) => fieldAtmosphereById(each).settlement)) {
      const plan = planField({ atmosphere: id, size: 50, density: 50, seed: 7 });

      expect(plan.layout.settlement, id).toBeTruthy();
      expect([...plan.layout.ground]).toEqual([...plan.layout.settlement!.zones]);
      expect(Math.max(...plan.layout.ground)).toBeLessThan(fieldAtmosphereById(id).bands.length);
    }
  });

  it('turns every standing thing off the grid and out of square, each by its own amount', () => {
    const plan = planField({ atmosphere: 'wasteland', size: 40, density: 100, seed: 7 });
    const rocks = plan.layout.objects.filter((object) => object.prop !== 'tree');

    expect(rocks.length).toBeGreaterThan(3);
    expect(new Set(rocks.map((rock) => rock.spin)).size).toBeGreaterThan(1);
    expect(rocks.some((rock) => rock.spin !== 0)).toBe(true);
    expect(rocks.some((rock) => rock.squash !== 0)).toBe(true);
  });

  it('undercuts a rock so it leans out over its foot rather than stepping up like a stair', () => {
    const plan = planField({ atmosphere: 'wasteland', size: 40, density: 100, seed: 7 });
    const stacked = plan.blocks.blocks.filter((block) => block.rotate !== undefined && block.altitude !== undefined);

    expect(stacked.length).toBeGreaterThan(0);
    for (const prop of ['boulder', 'outcrop'] as const) {
      const layers = FIELD_PROP_SHAPES[prop].layers!;
      const widest = layers.reduce((best, layer, at) => (layer.spread > layers[best].spread ? at : best), 0);

      // A course that only ever narrows is a staircase, which is what a grid makes on its own.
      expect(layers.length).toBeGreaterThan(2);
      expect(widest).toBeGreaterThan(0);
      expect(layers[widest].spread).toBeGreaterThan(layers[0].spread);
      expect(layers[layers.length - 1].spread).toBeLessThan(layers[widest].spread);
    }
  });

  it('cuts a rock from stone rather than from a built wall', () => {
    // Coursed masonry has mortar lines running through it, and a boulder wearing one reads
    // as a ruin. The ground textures are unworked stone.
    for (const prop of ['boulder', 'outcrop'] as const) {
      expect(FIELD_PROP_SHAPES[prop].side).not.toMatch(/^wall_/);
      expect(FIELD_PROP_SHAPES[prop].top).not.toMatch(/^wall_/);
    }
  });

  it('stands what belongs on the earth on the earth, and hangs only what hangs', () => {
    const plan = planField({ atmosphere: 'meadow', size: 40, density: 100, seed: 7 });
    const grounded = plan.layout.objects.filter((object) => FIELD_PROP_SHAPES[object.prop].altitude == null);

    expect(grounded.length).toBeGreaterThan(0);
    for (const object of grounded) {
      const reach = (object.span - 1) / 2;
      const layers = plan.blocks.blocks.filter(
        (block) => block.rect.x === object.x - reach && block.rect.y === object.y - reach
      );

      expect(layers.length).toBeGreaterThan(0);
      // Its own variation in height must not carry it off the ground it is standing on.
      expect(Math.min(...layers.map((layer) => layer.altitude ?? 0))).toBe(0);
    }
  });

  it('leaves a tree square to the board, since a trunk has no reason to be turned', () => {
    expect(FIELD_PROP_SHAPES.tree.spin).toBeUndefined();
    expect(FIELD_PROP_SHAPES.boulder.spin).toBeGreaterThan(0);
  });

  it('turns a rock as one thing, and sits its layers off the middle rather than on it', () => {
    const plan = planField({ atmosphere: 'wasteland', size: 40, density: 100, seed: 7 });
    const rock = plan.layout.objects.find((object) => object.prop === 'boulder')!;
    const layers = plan.blocks.blocks.filter(
      (block) => block.rect.x === rock.x && block.rect.y === rock.y && block.altitude !== undefined
    );

    // A layer turned past the one below it makes a screw. They share the one turn.
    expect(layers.length).toBeGreaterThan(1);
    expect(new Set(layers.map((layer) => layer.rotate)).size).toBe(1);
    expect(layers.some((layer) => layer.offset!.x !== 0 || layer.offset!.y !== 0)).toBe(true);
  });

  it('sets everything that grows out of the ground on the ground', () => {
    for (const id of ['wasteland', 'meadow'] as const) {
      const plan = planField({ atmosphere: id, size: 40, density: 100, seed: 7 });
      const standing = plan.layout.objects.filter((object) => !FIELD_PROP_SHAPES[object.prop].trunk);

      expect(standing.length).toBeGreaterThan(0);
      for (const object of standing) {
        const reach = (object.span - 1) / 2;
        const mine = plan.blocks.blocks.filter(
          (block) => block.rect.x === object.x - reach && block.rect.y === object.y - reach
        );

        // A rock that starts above the ground is a rock hovering over it.
        expect(Math.min(...mine.map((block) => block.altitude ?? 0))).toBe(0);
      }
    }
  });

  it('lays water over the bands of a coast, a marsh and a snowfield, every cell of them and no more, frozen on the snowfield', () => {
    const watersOf = (atmosphere: 'coast' | 'marsh' | 'snowfield' | 'woodland') => {
      const plan = planField({ atmosphere, size: 40, density: 50, seed: 7 });
      const covered = new Uint8Array(plan.layout.width * plan.layout.height);
      const waters = plan.blocks.ambiences.filter((ambience) => ambience.kind === 'water');
      for (const { rect } of waters) {
        for (let y = rect.y; y < rect.y + rect.h; y++) {
          for (let x = rect.x; x < rect.x + rect.w; x++) covered[y * plan.layout.width + x]++;
        }
      }
      const wet = [...plan.layout.ground].map((band) => (plan.atmosphere.bands[band].water ? 1 : 0));
      return { plan, waters, covered: [...covered], wet };
    };

    for (const atmosphere of ['coast', 'marsh', 'snowfield'] as const) {
      const { plan, waters, covered, wet } = watersOf(atmosphere);
      expect(waters.length).toBeGreaterThan(0);
      expect(covered).toEqual(wet);
      for (const water of waters) {
        expect(water.water!.surface).toBe(0);
        expect(water.water!.ice).toBe(atmosphere === 'snowfield' ? 1 : 0);
      }
      expect(plan.blocks.ambiences.length).toBe(
        waters.length + plan.layout.pools.length + plan.layout.dressings.length
      );
    }
    expect(watersOf('woodland').waters).toEqual([]);
  });

  it('pours a poisoned pool into a marsh now and then, with something in the air over it', () => {
    const found = [1, 7, 42, 1234, 999].map((seed) => planField({ atmosphere: 'marsh', size: 40, density: 50, seed }));
    const withPools = found.filter((plan) => plan.layout.pools.length > 0);

    // Now and then, not on every board and not a dozen to a board.
    expect(withPools.length).toBeGreaterThan(0);
    expect(withPools.length).toBeLessThan(found.length);
    for (const plan of withPools) {
      const pools = plan.blocks.ambiences.filter((ambience) => ambience.kind === 'miasma');
      expect(pools).toHaveLength(plan.layout.pools.length);
      for (const pool of pools) {
        expect(pool.density).toBeGreaterThan(0);
        // The bed of it is painted, so the ground reads as water rather than as marsh.
        expect(plan.blocks.paint.some((patch) => patch.rect.x === pool.rect.x && patch.kind === 'hazard')).toBe(true);
      }
    }
  });

  it('grows cacti in the wasteland, with arms out on their flanks', () => {
    const plan = planField({ atmosphere: 'wasteland', size: 40, density: 50, seed: 7 });
    const cacti = plan.layout.objects.filter((object) => object.prop === 'cactus');
    const arms = plan.blocks.blocks.filter((block) => block.offset && block.offset.x !== 0);

    expect(cacti.length).toBeGreaterThan(0);
    // What tells a cactus from a post is the pair of stubs on its flanks.
    expect(FIELD_PROP_SHAPES.cactus.arms!.length).toBe(2);
    expect(arms.length).toBeGreaterThanOrEqual(cacti.length);
  });

  it('leaves nothing standing in the middle of a pool', () => {
    const plan = planField({ atmosphere: 'marsh', size: 40, density: 100, seed: 42 });

    for (const pool of plan.layout.pools) {
      for (const object of plan.layout.objects) {
        const insideX = pool.x <= object.x && object.x < pool.x + pool.w;
        const insideY = pool.y <= object.y && object.y < pool.y + pool.h;
        expect(insideX && insideY).toBe(false);
      }
    }
  });

  it('leaves open water bare', () => {
    const plan = planField({ atmosphere: 'coast', size: 50, density: 100, seed: 7 });
    const atmosphere = fieldAtmosphereById('coast');

    for (let y = 0; y < plan.layout.height; y++) {
      for (let x = 0; x < plan.layout.width; x++) {
        const band = atmosphere.bands[plan.layout.ground[y * plan.layout.width + x]];
        if (band.bare) expect(propAt(plan.layout, x, y)).toBe('');
      }
    }
  });

  it('puts nothing over the edge of the board', () => {
    for (const id of FIELD_ATMOSPHERE_IDS) {
      const plan = planField({ atmosphere: id, size: 40, density: 100, seed: 42 });

      for (const block of plan.blocks.blocks) {
        expect(block.rect.x + block.rect.w).toBeLessThanOrEqual(plan.layout.width);
        expect(block.rect.y + block.rect.h).toBeLessThanOrEqual(plan.layout.height);
      }
    }
  });

  it('leaves open country open enough to walk over, the water of a stream waded through', () => {
    for (const id of FIELD_ATMOSPHERE_IDS.filter(
      (each) => !FIELD_ATMOSPHERES[each].town && FIELD_ATMOSPHERES[each].settlement !== 'castleTown'
    )) {
      for (const seed of SEEDS) {
        const plan = planField({ atmosphere: id, size: 40, density: 100, seed });
        const width = plan.layout.width;
        const waded = new Set(
          (plan.layout.settlement?.stream?.cells ?? [])
            .filter((cell) => !cell.bridge)
            .map((cell) => cell.y * width + cell.x)
        );
        const taken = plan.layout.props.filter(
          (prop, cell) => prop !== '' && prop !== 'clearing' && !waded.has(cell)
        ).length;

        expect(taken / plan.layout.props.length, `${id} ${seed}`).toBeLessThan(0.5);
      }
    }
  });

  it('builds each thing that stands out of its own stuff', () => {
    const plan = planField({ atmosphere: 'woodland', size: 40, density: 50, seed: 7 });
    const shapes = Object.values(FIELD_PROP_SHAPES);
    const pairs = [
      ...shapes.map((shape) => `${shape.side}/${shape.top}`),
      ...shapes.filter((shape) => shape.trunk).map((shape) => `${shape.trunk!.side}/${shape.trunk!.top}`),
    ];

    expect(plan.blocks.blocks.length).toBeGreaterThan(0);
    for (const block of plan.blocks.blocks) {
      expect(block.kind).toBe('prop');
      const side = block.skin?.side;
      const top = block.skin?.top;
      const named = side?.kind === 'texture' && top?.kind === 'texture';
      expect(named && pairs.includes(`${side.id}/${top.id}`)).toBe(true);
      expect(block.height).toBeGreaterThan(0);
    }
  });

  it('grows a crown several cells across over a trunk a third of one wide', () => {
    const canopy = FIELD_PROP_SHAPES.tree;

    // Minecraft's are a trunk of one block under a crown five to seven across, and the width
    // between the two is the whole silhouette. Fewer, wider trees also cost less than many.
    expect(canopy.span).toBeGreaterThanOrEqual(5);
    expect(canopy.trunk!.width).toBeLessThan(0.5);
    expect(canopy.layers!.length).toBeGreaterThan(1);
  });

  it('stands a tree on a post and hangs its crown clear of the ground', () => {
    const plan = planField({ atmosphere: 'woodland', size: 40, density: 100, seed: 7 });
    const canopy = FIELD_PROP_SHAPES.tree;
    const trees = plan.layout.objects.filter((object) => object.prop === 'tree');
    const posts = plan.blocks.blocks.filter((block) => block.footprint?.w === canopy.trunk!.width);
    const crowns = plan.blocks.blocks.filter(
      (block) => block.thing === 'tree' && block.altitude !== undefined && block.rect.w === canopy.span
    );

    expect(trees.length).toBeGreaterThan(0);
    expect(posts.length).toBe(trees.length);
    expect(crowns.length).toBeGreaterThan(0);
    for (const crown of crowns) {
      // What walks under a wood has to fit under it, so the crown starts above head height.
      expect(crown.altitude!).toBeGreaterThanOrEqual(canopy.altitude!);
      expect(crown.rect.w % 2).toBe(1);
    }

    // A crown that narrows as it rises is what tells a tree from a table on a leg.
    const layers = crowns.filter((crown) => crown.rect.w === canopy.span).slice(0, canopy.layers!.length);
    expect(layers.length).toBe(canopy.layers!.length);
    for (let i = 1; i < layers.length; i++) {
      expect(layers[i].footprint!.w).toBeLessThan(layers[i - 1].footprint!.w);
      expect(layers[i].altitude!).toBeGreaterThan(layers[i - 1].altitude!);
    }
    for (const post of posts) {
      expect(post.footprint!.w).toBeLessThan(0.5);
      expect(post.rect.w).toBe(1);
      // The post has to reach into the crown it holds up, or the crown hangs in the air.
      expect(post.height!).toBeGreaterThan(canopy.altitude!);
    }
  });

  it('stands its fires apart, out in the open', () => {
    for (const id of FIELD_ATMOSPHERE_IDS.filter((each) => !fieldAtmosphereById(each).settlement)) {
      const plan = planField({ atmosphere: id, size: 40, density: 50, seed: 7 });
      const atmosphere = fieldAtmosphereById(id);

      expect(plan.blocks.lights.length).toBeGreaterThan(0);
      expect(plan.blocks.lights.length).toBeLessThanOrEqual(atmosphere.torches);
      for (const light of plan.blocks.lights) {
        expect(propAt(plan.layout, light.x, light.y)).toBe('');
        expect(atmosphere.bands[plan.layout.ground[light.y * plan.layout.width + light.x]].bare).toBeFalsy();
      }
    }
  });

  it('lights a village or a fort where it laid its lamps and fires, every one of them', () => {
    for (const id of FIELD_ATMOSPHERE_IDS.filter((each) => fieldAtmosphereById(each).settlement)) {
      const plan = planField({ atmosphere: id, size: 40, density: 50, seed: 7 });

      expect(plan.blocks.lights.map(({ x, y, kind }) => ({ x, y, kind }))).toEqual(
        plan.layout.settlement!.fires.map(({ x, y, kind }) => ({ x, y, kind }))
      );
      expect(plan.blocks.lights.length, id).toBeGreaterThan(0);
    }
  });

  it('thins out when the panel asks for less, and thickens when it asks for more', () => {
    const bare = planField({ atmosphere: 'woodland', size: 40, density: 0, seed: 7 });
    const some = planField({ atmosphere: 'woodland', size: 40, density: 50, seed: 7 });
    const many = planField({ atmosphere: 'woodland', size: 40, density: 100, seed: 7 });

    expect(bare.blocks.blocks.length).toBe(0);
    expect(some.blocks.blocks.length).toBeGreaterThan(0);
    expect(many.blocks.blocks.length).toBeGreaterThan(some.blocks.blocks.length);
  });

  it('is thinned out where a table could not hold all that grows on the largest and thickest of boards', () => {
    for (const atmosphere of ['woodland', 'barbarianFort', 'castleTown'] as const) {
      const { layout, blocks } = planField({ atmosphere, size: 60, density: 100, seed: 977, relief: 2 });

      expect(blocks.blocks.length, atmosphere).toBeLessThanOrEqual(MAP_MAX_TERRAINS);
      expect(blocks.blocks.filter(({ thing }) => thing === 'tree').length, atmosphere).toBeGreaterThan(50);
      expect(layout.objects.length, atmosphere).toBeGreaterThan(0);
    }
  });

  it('stays inside the budget at the size and thickness it starts on', () => {
    for (const id of FIELD_ATMOSPHERE_IDS) {
      for (const seed of SEEDS) {
        const plan = planField({ atmosphere: id, size: 40, density: 50, seed });

        expect(plan.blocks.blocks.length).toBeLessThanOrEqual(MAP_MAX_TERRAINS);
      }
    }
  });
});

describe('the ground of a field raised as high as asked', () => {
  it('lays murky water over the ground of the land beside it, which shows where the ground comes up through the water', () => {
    const murky = FIELD_ATMOSPHERE_IDS.flatMap((id) =>
      FIELD_ATMOSPHERES[id].bands.flatMap((band, index, bands) =>
        (band.water?.turbidity ?? 0) >= 0.5
          ? [{ id, under: band.floor ?? band.texture, beside: bands[index + 1]?.floor ?? bands[index + 1]?.texture }]
          : []
      )
    );

    expect(murky.length).toBeGreaterThan(0);
    for (const { id, under, beside } of murky) expect(under, id).toBe(beside);
  });

  it('raises nothing where no height is asked for', () => {
    const asked = { atmosphere: 'woodland', size: 40, density: 50, seed: 7 } as const;

    for (const plan of [planField(asked), planField({ ...asked, relief: 0 })]) {
      expect(plan.layout.relief!.heights.every((height) => height === 0)).toBe(true);
    }
    expect(planField({ ...asked, atmosphere: 'sfCity' }).layout.relief).toBeNull();
  });

  it('raises the highest ground to the height asked, leaves the lowest on the board, and covers it all', () => {
    const relief = planField({ atmosphere: 'woodland', size: 40, density: 50, seed: 7, relief: 3 }).layout.relief!;

    expect(relief.columns).toBe(40 * 2 + 1);
    expect(relief.rows).toBe(30 * 2 + 1);
    expect(Math.max(...relief.heights)).toBe(3);
    expect(Math.min(...relief.heights)).toBe(0);
  });

  it('keeps the same ground and the same things standing on it, whatever height it is raised to', () => {
    const flat = planField({ atmosphere: 'woodland', size: 40, density: 50, seed: 7 });
    const raised = planField({ atmosphere: 'woodland', size: 40, density: 50, seed: 7, relief: 4 });

    expect(raised.layout.ground).toEqual(flat.layout.ground);
    expect(raised.layout.props).toEqual(flat.layout.props);
    expect(raised.blocks).toEqual(flat.blocks);
  });

  it('builds no hills of steps of blocks where the ground itself is raised, as it does on flat ground', () => {
    const flat = planField({ atmosphere: 'meadow', size: 40, density: 50, seed: 7 });
    const raised = planField({ atmosphere: 'meadow', size: 40, density: 50, seed: 7, relief: 2 });

    expect(flat.layout.objects.some((object) => object.prop === 'hill')).toBe(true);
    expect(raised.layout.objects.some((object) => object.prop === 'hill')).toBe(false);
    expect(raised.layout.relief).not.toBeNull();
  });

  it('levels a village into a terrace and raises the open country round it, the bed of its stream dug into the terrace', () => {
    const plan = planField({ atmosphere: 'village', size: 40, density: 50, seed: 7, relief: 3 });
    const { layout } = plan;
    const relief = layout.relief!;
    const site = settlementSiteOf(layout.settlement!, layout.width, layout.height);
    const distance = cellDistancesFrom(site, layout.width, layout.height);
    const heightAt = (x: number, y: number) => relief.heights[(y * 2 + 1) * relief.columns + x * 2 + 1];
    const waded = new Set(
      layout.settlement!.stream!.cells.filter((cell) => !cell.bridge).map((cell) => cell.y * layout.width + cell.x)
    );
    const level = layout.settlementLevel!;

    const onSite = new Set<number>();
    const beds = new Set<number>();
    const beyond = new Set<number>();
    for (let y = 0; y < layout.height; y++) {
      for (let x = 0; x < layout.width; x++) {
        const d = distance[y * layout.width + x];
        if (waded.has(y * layout.width + x)) beds.add(Math.round(heightAt(x, y) * 1000));
        else if (d <= TERRACE_APRON_CELLS) onSite.add(Math.round(heightAt(x, y) * 1000));
        else if (d > TERRACE_APRON_CELLS + TERRACE_BLEND_CELLS) beyond.add(Math.round(heightAt(x, y) * 1000));
      }
    }
    expect(waded.size).toBeGreaterThan(0);
    expect([...onSite]).toEqual([Math.round(level * 1000)]);
    expect(level).toBeGreaterThanOrEqual(0);
    expect([...beds]).toEqual([Math.round((level - STREAM_DEPTH) * 1000)]);
    expect(beyond.size).toBeGreaterThan(1);

    // Where the stream leaves the board its bed runs out to the very edge, no bank left across it.
    const last = { x: layout.width - 1, y: layout.height - 1 };
    const leaving = layout.settlement!.stream!.cells.filter(
      (cell) => !cell.bridge && (cell.x === 0 || cell.y === 0 || cell.x === last.x || cell.y === last.y)
    );
    expect(leaving.length).toBeGreaterThan(0);
    for (const cell of leaving) {
      const column = cell.x === 0 ? 0 : cell.x === last.x ? cell.x * 2 + 2 : cell.x * 2 + 1;
      const row = cell.y === 0 ? 0 : cell.y === last.y ? cell.y * 2 + 2 : cell.y * 2 + 1;
      expect(relief.heights[row * relief.columns + column], `${cell.x},${cell.y}`).toBeCloseTo(level - STREAM_DEPTH, 3);
    }
    expect(Math.max(...relief.heights)).toBeLessThanOrEqual(3);
    expect(Math.min(...relief.heights)).toBeGreaterThanOrEqual(Math.min(0, level - STREAM_DEPTH) - 1e-6);
  });

  it('leaves a settlement as it was where no height is asked for', () => {
    const flat = planField({ atmosphere: 'stoneFort', size: 40, density: 50, seed: 7 });
    const asked = planField({ atmosphere: 'stoneFort', size: 40, density: 50, seed: 7, relief: 0 });

    expect(asked.layout.relief!.heights.every((height) => height === 0)).toBe(true);
    expect(asked.blocks).toEqual(flat.blocks);
  });

  it('terraces a fort on a hex board as well', () => {
    const plan = planField({
      atmosphere: 'barbarianFort',
      size: 30,
      density: 50,
      seed: 3,
      relief: 2,
      gridType: GridType.HEX_VERTICAL,
    });
    const { layout } = plan;
    const relief = layout.relief!;
    const site = settlementSiteOf(layout.settlement!, layout.width, layout.height);
    const middle = layout.settlement!.ring!.middle;
    const sample = sampleOfLayoutPoint(GridType.HEX_VERTICAL, middle);
    const level = relief.heights[sample.row * relief.columns + sample.column];

    let checked = 0;
    for (let row = 0; row < relief.rows; row++) {
      for (let column = 0; column < relief.columns; column++) {
        const cell = cellOfLayoutPoint(layoutPointOfSample(GridType.HEX_VERTICAL, column, row));
        if (cell.x < 0 || cell.x >= layout.width || cell.y < 0 || cell.y >= layout.height) continue;
        if (!site[cell.y * layout.width + cell.x]) continue;
        expect(relief.heights[row * relief.columns + column]).toBeCloseTo(level, 5);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('digs the ground under open water down from the shore, no deeper than the water asks, and raises the land from over its surface', () => {
    const plan = planField({ atmosphere: 'coast', size: 40, density: 50, seed: 7, relief: 3 });
    const relief = plan.layout.relief!;
    const water = plan.atmosphere.bands.map((band) => !!band.water);
    const deepest = Math.max(...plan.atmosphere.bands.map((band) => band.water?.depth ?? 0));

    const wet: number[] = [];
    const dry: number[] = [];
    for (let y = 0; y < plan.layout.height; y++) {
      for (let x = 0; x < plan.layout.width; x++) {
        const height = relief.heights[(y * 2 + 1) * relief.columns + x * 2 + 1];
        (water[plan.layout.ground[y * plan.layout.width + x]] ? wet : dry).push(height);
      }
    }
    expect(wet.length).toBeGreaterThan(0);
    expect(Math.max(...wet)).toBeLessThanOrEqual(0);
    expect(Math.min(...wet)).toBeCloseTo(-deepest, 1);
    expect(Math.min(...dry)).toBeGreaterThanOrEqual(0.1 - 1e-6);
    expect(Math.max(...relief.heights)).toBe(3);
  });

  it('digs water no deeper than the ground is raised', () => {
    const plan = planField({ atmosphere: 'coast', size: 40, density: 50, seed: 7, relief: 0.5 });

    expect(Math.min(...plan.layout.relief!.heights)).toBeCloseTo(-0.5, 5);
  });

  it('holds the height asked for between none and six cells, in half cells', () => {
    const asked = (relief: number) =>
      Math.max(
        ...(planField({ atmosphere: 'meadow', size: 20, density: 50, seed: 1, relief }).layout.relief?.heights ?? [0])
      );

    expect(asked(1.3)).toBe(1.5);
    expect(asked(20)).toBe(6);
    expect(asked(-2)).toBe(0);
    expect(asked(Number.NaN)).toBe(0);
  });

  it('raises the ground under the whole of a hex board, as high as asked', () => {
    const plan = planField({
      atmosphere: 'woodland',
      size: 40,
      density: 50,
      seed: 7,
      relief: 3,
      gridType: GridType.HEX_VERTICAL,
    });
    const relief = plan.layout.relief!;
    const extent = boardExtentPx(plan.layout, { type: GridType.HEX_VERTICAL, sizePx: 1 });

    expect(relief.columns).toBeGreaterThanOrEqual(extent.widthPx * 2);
    expect(relief.rows).toBeGreaterThanOrEqual(extent.heightPx * 2);
    expect(Math.max(...relief.heights)).toBeGreaterThan(2.5);
    expect(Math.min(...relief.heights)).toBeLessThan(0.5);
  });
});
