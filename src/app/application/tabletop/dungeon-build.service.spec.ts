import { TestBed } from '@angular/core/testing';
import { DungeonBuildService } from '@axe/application/tabletop/dungeon-build.service';
import { wallLightInset, wallLightPitch } from '@axe/application/tabletop/dungeon-build.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ImageTag } from '@axe/domain/media/image-tag';
import { WALL_TEXTURE_ASSET_URLS } from '@axe/domain/media/texture-catalog';
import { atmosphereById } from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';
import { DEFAULT_BLOCK_OPTIONS } from '@axe/domain/tabletop/dungeon/dungeon-blocks';
import { planDungeon } from '@axe/domain/tabletop/dungeon/dungeon-generator';
import { FURNISHING_SHAPES } from '@axe/domain/tabletop/dungeon/room-furnishing';
import { MAX_DUNGEON_TRAPS } from '@axe/domain/tabletop/dungeon/trap-placing';
import { planField } from '@axe/domain/tabletop/field/field-generator';
import { SETTLEMENT_WALL_HEIGHTS } from '@axe/domain/tabletop/field/settlement-layout';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { groundFieldOn } from '@axe/domain/tabletop/ground/ground-field';
import { groundLiftOfBlock, groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { SYNC_OBJECTS_PER_TERRAIN } from '@axe/domain/tabletop/map-blocks';
import { terrainBlocksMovement } from '@axe/domain/tabletop/move/blocked-cells';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { TableMoveCost } from '@axe/domain/tabletop/table-move-cost';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { LightAnimation } from '@axe/domain/tabletop/vision-types';
import { type WaterArea, waterCellsOf } from '@axe/domain/tabletop/water/water-cells';
import { terrainCostOf } from '@axe/testing/terrain-cost';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

const GRID = 50;
const ja = createSyncTranslate('ja');

function options(overrides: Partial<Parameters<DungeonBuildService['build']>[3]> = {}) {
  return {
    name: 'Test dungeon',
    wall: { kind: 'texture' as const, id: 'wall_ashlar' },
    wallHeight: 2,
    floorImage: 'painted-ground',
    summary: 'notes',
    ...overrides,
  };
}

/** Where a light ends up, which for a bracket is set back against the stone it hangs on. */
function builtAt(lights: readonly LightSource[], planned: { x: number; y: number; kind: string; facing: number }) {
  const back = planned.kind === 'sconce' ? wallLightInset(planned.facing, 0.4) : { x: 0, y: 0 };
  const x = planned.x * 50 + back.x * 50;
  const y = planned.y * 50 + back.y * 50;
  return lights.find((entry) => Math.abs(entry.location.x - x) < 0.001 && Math.abs(entry.location.y - y) < 0.001);
}

describe('wallLightPitch', () => {
  /** Where the axis lands on the floor, which is the drop over the tangent of the angle. */
  function throwOf(altitudeCells: number, pitch: number): number {
    const drop = altitudeCells + 0.5;
    return drop / Math.tan((-pitch * Math.PI) / 180);
  }

  it('turns the lamp down, not up', () => {
    expect(wallLightPitch(2, 2)).toBeLessThan(0);
  });

  it('lands the pool the asked-for distance out from the wall', () => {
    expect(throwOf(2, wallLightPitch(2, 2))).toBeCloseTo(2, 6);
    expect(throwOf(5, wallLightPitch(5, 3))).toBeCloseTo(3, 6);
  });

  it('turns a lamp hung higher down more steeply', () => {
    expect(wallLightPitch(5, 2)).toBeLessThan(wallLightPitch(2, 2));
  });

  it('points a lamp straight down when it is asked to throw nothing', () => {
    expect(wallLightPitch(2, 0)).toBe(-90);
  });
});

describe('wallLightInset', () => {
  it.each([
    [0, -0.4, 0],
    [90, 0, -0.4],
    [180, 0.4, 0],
    [270, 0, 0.4],
  ])('sets a bracket throwing at %i back the way it came', (facing, x, y) => {
    const back = wallLightInset(facing, 0.4);

    expect(back.x).toBeCloseTo(x, 6);
    expect(back.y).toBeCloseTo(y, 6);
  });

  it('keeps the bracket inside the cell it was given, so its own stone cannot stop it', () => {
    const back = wallLightInset(0, 0.4);
    expect(Math.hypot(back.x, back.y)).toBeLessThan(0.5);
  });
});

describe('DungeonBuildService', () => {
  let service: DungeonBuildService;
  let store: ObjectStore;

  function wipe(): void {
    // The picture store outlives the object store, so a tag made in one test would look missing in the next.
    for (const image of ImageStorage.instance.images) ImageStorage.instance.delete(image.identifier);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    store = ObjectStore.instance;
    wipe();
    service = TestBed.inject(DungeonBuildService);
  });

  afterEach(() => {
    wipe();
    vi.clearAllMocks();
  });

  async function build(overrides: Partial<ReturnType<typeof options>> = {}) {
    const plan = planDungeon({ atmosphere: 'stoneDungeon', roomCount: 8, seed: 7 });
    const result = await service.build(plan.layout, plan.atmosphere, plan.blocks, options(overrides));
    return { plan, result };
  }

  it('says what the terrain of a generated dungeon costs to keep', async () => {
    const { plan, result } = await build();
    const cost = terrainCostOf(result.table.terrains);

    expect(cost.terrains).toBe(plan.blocks.blocks.length);
    expect(cost.syncObjects).toBe(cost.terrains * SYNC_OBJECTS_PER_TERRAIN);
    // Around 950 bytes of saved room per box, which is what a voxel table has to beat.
    expect(cost.xmlBytes / cost.terrains).toBeGreaterThan(700);
    expect(cost.xmlBytes / cost.terrains).toBeLessThan(1300);
  });

  describe('the dangerous ground of a generated place', () => {
    async function lavaCavern(trapCount = 0) {
      const plan = planDungeon({ atmosphere: 'lavaCavern', roomCount: 8, seed: 7, trapCount });
      const result = await service.build(plan.layout, plan.atmosphere, plan.blocks, options());
      return { plan, table: result.table };
    }

    function costsOn(table: GameTable): TableMoveCost[] {
      return table.children.filter((child): child is TableMoveCost => child instanceof TableMoveCost);
    }

    function goesOffOn(table: GameTable): TableTrigger[] {
      return table.children.filter((child): child is TableTrigger => child instanceof TableTrigger);
    }

    it('makes a pool of lava cost something to wade', async () => {
      const { plan, table } = await lavaCavern();
      const pools = plan.blocks.paint.filter((patch) => patch.kind === 'hazard');

      expect(pools.length).toBeGreaterThan(0);
      expect(costsOn(table).length).toBe(pools.length);
      expect(costsOn(table)[0].charge).toBe(2);
    });

    it('burns whoever spends a turn standing in one, in the open where the room can see it', async () => {
      const { table } = await lavaCavern();
      const burns = goesOffOn(table);

      expect(burns.length).toBeGreaterThan(0);
      expect(burns[0].amount).toBe('2d6');
      expect(burns[0].moment).toBe('turnStart');
      expect(burns[0].open).toBe(true);
    });

    it('lays a look over each pool as well, so the floor there reads as more than a red floor', async () => {
      const { plan, table } = await lavaCavern();
      const pools = plan.blocks.paint.filter((patch) => patch.kind === 'hazard');

      expect(pools.length).toBeGreaterThan(0);
      const looks = table.children.filter((child): child is TableAmbience => child instanceof TableAmbience);
      expect(looks.filter(({ kind }) => kind === 'lava').length).toBe(pools.length);
      expect(looks.length).toBe(plan.blocks.ambiences.length);
    });

    it('leaves a place with no dangerous ground with nothing to wade', async () => {
      const { result } = await build();

      expect(costsOn(result.table)).toEqual([]);
    });
  });

  describe('the traps of a generated place', () => {
    async function trapped(trapCount: number) {
      const plan = planDungeon({ atmosphere: 'stoneDungeon', roomCount: 8, seed: 7, trapCount });
      const result = await service.build(plan.layout, plan.atmosphere, plan.blocks, options());
      const set = result.table.children.filter((child): child is TableTrigger => child instanceof TableTrigger);
      return { plan, table: result.table, set };
    }

    it('sets one piece of ground that goes off for each trap', async () => {
      const { plan, set } = await trapped(6);

      expect(plan.blocks.traps.length).toBe(6);
      expect(set.length).toBe(6);
      expect(set.map((trap) => ({ x: trap.col, y: trap.row }))).toEqual(
        plan.blocks.traps.map((trap) => ({ x: trap.x, y: trap.y }))
      );
    });

    it('keeps every one of them from the room, a trap the party can see being no trap', async () => {
      const { set } = await trapped(6);

      expect(set.every((trap) => !trap.open)).toBe(true);
    });

    it('gives a trip wire nothing to take and the master alone to tell', async () => {
      const { plan, set } = await trapped(MAX_DUNGEON_TRAPS);
      const wires = plan.blocks.traps
        .map((trap, index) => ({ kind: trap.kind, laid: set[index] }))
        .filter((pair) => pair.kind === 'alarm');

      expect(wires.length).toBeGreaterThan(0);
      expect(wires.every((pair) => pair.laid.silent && pair.laid.amount === '')).toBe(true);
    });

    it('leaves an untrapped place with no ground that goes off', async () => {
      const { set } = await trapped(0);

      expect(set).toEqual([]);
    });
  });

  it('builds one table and leaves no other behind', async () => {
    const { result } = await build();

    expect(store.getObjects(GameTable).length).toBe(1);
    expect(store.getObjects(GameTable)[0]).toBe(result.table);
  });

  it('gives each tree and rock of a field stood as models the bundled model it is drawn as, read once for the build', async () => {
    const plan = planField({ atmosphere: 'woodland', size: 20, density: 50, seed: 3, models: true });
    const fetched = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => new Response(new Blob([new Uint8Array(8)])));
    const storage = TestBed.inject(ModelStorage);
    const added = vi
      .spyOn(storage, 'addAsync')
      .mockImplementation(async (file) => ({ identifier: `held-${(file as File).name}` }) as never);
    vi.spyOn(storage, 'get').mockImplementation((identifier) =>
      identifier.startsWith('held-') ? ({ identifier } as never) : null
    );

    const { table } = await service.build(plan.layout, plan.atmosphere, plan.blocks, options());

    const dressed = plan.blocks.blocks.filter((block) => block.model);
    expect(table.terrains.filter((terrain) => terrain.modelIdentifier).length).toBe(dressed.length);
    expect(
      table.terrains
        .filter((terrain) => terrain.modelIdentifier)
        .every((terrain) => terrain.modelIdentifier.startsWith('held-'))
    ).toBe(true);
    const kinds = new Set(dressed.map((block) => block.model));
    expect(fetched).toHaveBeenCalledTimes(kinds.size);
    expect(added).toHaveBeenCalledTimes(kinds.size);
    fetched.mockRestore();
  });

  it('leaves a block whose model no bundled file is named for drawn as its faces, asking nobody for it', async () => {
    const plan = planField({ atmosphere: 'woodland', size: 20, density: 50, seed: 3, models: true });
    const blocks = plan.blocks.blocks.map((block) => (block.model ? { ...block, model: 'no-such-model' } : block));
    const fetched = vi.spyOn(globalThis, 'fetch');

    const { table } = await service.build(plan.layout, plan.atmosphere, { ...plan.blocks, blocks }, options());

    expect(table.terrains.some((terrain) => terrain.modelIdentifier)).toBe(false);
    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
  });

  it('asks once for each model it cannot read, and leaves the blocks drawn as their faces', async () => {
    const plan = planField({ atmosphere: 'woodland', size: 20, density: 50, seed: 3, models: true });
    const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(null, { status: 404 }));

    const { table } = await service.build(plan.layout, plan.atmosphere, plan.blocks, options());

    const kinds = new Set(plan.blocks.blocks.flatMap((block) => block.model || []));
    expect(plan.blocks.blocks.filter((block) => block.model).length).toBeGreaterThan(kinds.size);
    expect(fetched).toHaveBeenCalledTimes(kinds.size);
    expect(table.terrains.some((terrain) => terrain.modelIdentifier)).toBe(false);
    fetched.mockRestore();
  });

  it('builds a village with fields slow to cross but walked through, paddies under water, and doors as tall as their walls', async () => {
    const plan = planField({ atmosphere: 'village', size: 40, density: 50, seed: 3 });
    const { table } = await service.build(plan.layout, plan.atmosphere, plan.blocks, options());

    const dear = table.children.filter((child): child is TableMoveCost => child instanceof TableMoveCost);
    expect(dear.map((cost) => [cost.col, cost.row, cost.width, cost.height])).toEqual(
      plan.blocks.slows!.map((patch) => [patch.rect.x, patch.rect.y, patch.rect.w, patch.rect.h])
    );
    expect(dear.every((cost) => cost.charge === 1)).toBe(true);
    const doors = table.terrains.filter((terrain) => terrain.isDoor);
    expect(doors.length).toBe(plan.blocks.blocks.filter((block) => block.kind === 'door').length);
    expect(new Set(doors.map((door) => door.height))).toEqual(
      new Set(plan.layout.settlement!.doors.map((door) => SETTLEMENT_WALL_HEIGHTS[door.wall]))
    );
    const waters = table.children.filter(
      (child): child is TableAmbience => child instanceof TableAmbience && child.kind === 'water'
    );
    const still = waters.filter((water) => water.flow === 0);
    const running = waters.filter((water) => water.flow > 0);
    expect(still.length).toBe(plan.layout.settlement!.crops.filter((crop) => crop.crop === 'rice').length);
    expect(running.length).toBeGreaterThan(0);
    expect(running.length).toBe(plan.blocks.ambiences.filter((ambience) => ambience.water?.flowSpeed).length);
    expect(running.reduce((cells, water) => cells + water.width * water.height, 0)).toBe(
      plan.layout.settlement!.stream!.cells.filter((cell) => !cell.bridge).length
    );

    const grown = planField({ atmosphere: 'village', size: 40, density: 50, seed: 3, models: true });
    const fields = (await service.build(grown.layout, grown.atmosphere, grown.blocks, options())).table.terrains.filter(
      (terrain) => terrain.height < 0.05
    );
    expect(fields.length).toBeGreaterThan(0);
    expect(fields.some((terrain) => terrainBlocksMovement(terrain))).toBe(false);

    const fort = planField({ atmosphere: 'stoneFort', size: 40, density: 50, seed: 3 });
    const built = await service.build(fort.layout, fort.atmosphere, fort.blocks, options());
    const heights = built.table.terrains.filter((terrain) => terrain.isDoor).map((door) => door.height);
    expect(new Set(heights)).toEqual(new Set([3, 3.5]));
  });

  it('lays the water of a field as water, looking as the field asks, and digs the ground under it', async () => {
    const plan = planField({ atmosphere: 'snowfield', size: 20, density: 50, seed: 3, relief: 2 });

    const { table } = await service.build(
      plan.layout,
      plan.atmosphere,
      plan.blocks,
      options({ ground: plan.layout.relief })
    );

    const waters = table.children.filter(
      (child): child is TableAmbience => child instanceof TableAmbience && child.kind === 'water'
    );
    const asked = plan.blocks.ambiences.filter((ambience) => ambience.kind === 'water');
    expect(waters.length).toBe(asked.length);
    expect(waters.length).toBeGreaterThan(0);
    for (const water of waters) {
      expect(water.surface).toBe(0);
      expect(water.ice).toBe(1);
      expect(water.murk).toBeCloseTo(asked[0].water!.turbidity);
      expect(water.isLock).toBe(true);
    }
    const ground = groundSurfaceOf(groundFieldOn(table)!.readChunks());
    const relief = plan.layout.relief!;
    const deepest = relief.heights.indexOf(Math.min(...relief.heights));
    expect(ground.sampleAt(deepest % relief.columns, Math.floor(deepest / relief.columns))).toBeLessThan(0);
  });

  it('lays the water of a sewer running the way its channels run, costly and poisonous to wade, over ground dug for it', async () => {
    const plan = planDungeon({ atmosphere: 'sewer', roomCount: 8, seed: 7 });
    const water = plan.atmosphere.waterways!;

    const { table } = await service.build(
      plan.layout,
      plan.atmosphere,
      plan.blocks,
      options({ wallHeight: plan.atmosphere.wallHeight, ground: plan.layout.relief })
    );

    const waters = table.children.filter(
      (child): child is TableAmbience => child instanceof TableAmbience && child.kind === 'water'
    );
    const asked = plan.blocks.ambiences.filter((ambience) => ambience.water);
    expect(waters.map((each) => [each.surface, each.flow, each.flowHeading])).toEqual(
      asked.map((each) => [each.water!.surface, each.water!.flowSpeed, each.water!.flowDirection])
    );
    expect(waters.some((each) => each.flow > 0 && each.flowHeading > 0)).toBe(true);
    const dear = table.children.filter((child): child is TableMoveCost => child instanceof TableMoveCost);
    expect(dear.length).toBe(plan.blocks.slows!.length);
    expect(dear.every((cost) => cost.charge === water.wading.extraCost)).toBe(true);
    const harms = table.children.filter((child): child is TableTrigger => child instanceof TableTrigger);
    expect(harms.length).toBe(plan.blocks.harms!.length);
    for (const harm of harms) {
      expect(harm.name).toBe(ja('feature.tabletop.dungeonGenerator.piece.sewage'));
      expect([harm.open, harm.moment, harm.amount, harm.ailment]).toEqual([
        true,
        water.wading.moment,
        water.wading.amount,
        water.wading.ailment,
      ]);
    }
  });

  it('lets nothing standing in a sewer down into its water, the pipes that pour into its basins alone', async () => {
    const plan = planDungeon({ atmosphere: 'sewer', roomCount: 8, seed: 7 });
    const walkway = plan.atmosphere.waterways!.walkway * GRID;

    const { table } = await service.build(
      plan.layout,
      plan.atmosphere,
      plan.blocks,
      options({ wallHeight: plan.atmosphere.wallHeight, ground: plan.layout.relief })
    );

    const ground = groundSurfaceOf(groundFieldOn(table)!.readChunks());
    const pipe = ja('feature.tabletop.dungeonGenerator.piece.drainPipe');
    const pipes = table.terrains.filter((terrain) => terrain.name === pipe);
    const standing = table.terrains.filter((terrain) => terrain.name !== pipe);
    expect(pipes.length).toBe(plan.layout.spouts!.length);
    expect(standing.length).toBe(plan.blocks.blocks.length - pipes.length);
    for (const terrain of standing) expect(groundLiftOfBlock(ground, GRID, terrain)).toBe(walkway);
    for (const terrain of pipes) expect(groundLiftOfBlock(ground, GRID, terrain)).toBeLessThan(walkway);
  });

  it('raises and paints the ground of a field as its layout has it, and keeps none for a town', async () => {
    const raised = planField({ atmosphere: 'woodland', size: 20, density: 50, seed: 3, relief: 2 });
    const flat = planField({ atmosphere: 'sfCity', size: 20, density: 50, seed: 3 });

    const built = await service.build(
      raised.layout,
      raised.atmosphere,
      raised.blocks,
      options({ ground: raised.layout.relief })
    );
    const plain = await service.build(
      flat.layout,
      flat.atmosphere,
      flat.blocks,
      options({ ground: flat.layout.relief })
    );

    const ground = groundSurfaceOf(groundFieldOn(built.table)!.readChunks());
    const relief = raised.layout.relief!;
    const highest = relief.heights.indexOf(Math.max(...relief.heights));
    expect(ground.sampleAt(highest % relief.columns, Math.floor(highest / relief.columns))).toBe(2);
    expect(Array.from(ground.paintAt(3, 5) ?? []).some((share) => share > 0)).toBe(true);
    expect(groundFieldOn(plain.table)).toBeNull();
  });

  it('leaves the table uncovered unless the fog was asked for', async () => {
    const { result } = await build();

    expect(result.table.fogEnabled).toBe(false);
  });

  it('draws the fog over a table that was asked for it', async () => {
    const { result } = await build({ fogEnabled: true });

    expect(result.table.fogEnabled).toBe(true);
  });

  it('shows the background picture past the board unless the sky that turns with the clock was asked for', async () => {
    expect((await build()).result.table.skyKind).toBe('');
    expect((await build({ skyKind: 'clock' })).result.table.skyKind).toBe('clock');
  });

  it('stands a party where it was told to, on the table and on the floor', async () => {
    const hero = GameCharacter.create('英雄', 1, '');
    hero.location = { name: 'graveyard', x: 0, y: 0 };
    hero.posZ = 300;

    await build({ muster: [{ piece: hero, cell: { x: 4, y: 6 } }] });

    expect(hero.location.name).toBe('table');
    expect(hero.location.x).toBe(4 * GRID);
    expect(hero.location.y).toBe(6 * GRID);
    expect(hero.posZ).toBe(0);
  });

  it('centres a piece wider than its cell on the ground it was given', async () => {
    const golem = GameCharacter.create('ゴーレム', 3, '');

    await build({ muster: [{ piece: golem, cell: { x: 5, y: 5 } }] });

    expect(golem.location.x).toBe(4 * GRID);
    expect(golem.location.y).toBe(4 * GRID);
  });

  describe('what goes with a member of the party', () => {
    /** A dragon three cells wide, a mount, with a head and a rider, all standing on another table. */
    function dragonWithHeadAndRider(): { dragon: GameCharacter; head: GameCharacter; rider: GameCharacter } {
      const viewed = new GameTable('table-of-sixty');
      viewed.gridSize = 60;
      viewed.initialize();
      TableSelecter.instance.viewTableIdentifier = viewed.identifier;
      const dragon = GameCharacter.create('竜', 3, '');
      dragon.location = { name: 'table', x: 1000, y: 1000 };
      dragon.mountable = '1';
      const head = GameCharacter.create('頭', 1, '');
      head.location = { name: 'table', x: 1000, y: 1000 };
      head.ridingOn = dragon.identifier;
      head.rideSeat = 'part';
      const rider = GameCharacter.create('騎手', 1, '');
      rider.location = { name: 'table', x: 1000, y: 1000 };
      rider.ridingOn = dragon.identifier;
      return { dragon, head, rider };
    }

    it('stands its parts and riders on it at the way in, by the dungeon’s cells rather than those in view', async () => {
      const { dragon, head, rider } = dragonWithHeadAndRider();

      await build({ muster: [{ piece: dragon, cell: { x: 5, y: 5 } }] });

      expect([dragon.location.x, dragon.location.y]).toEqual([4 * GRID, 4 * GRID]);
      expect([head.location.x, head.location.y]).toEqual([5 * GRID, 5 * GRID]);
      expect([rider.location.x, rider.location.y]).toEqual([5 * GRID, 5 * GRID]);
    });

    it('brings the parts put away with it out with it', async () => {
      const { dragon, head } = dragonWithHeadAndRider();
      dragon.location = { name: 'common', x: 0, y: 0 };
      head.location = { name: 'common', x: 0, y: 0 };

      await build({ muster: [{ piece: dragon, cell: { x: 5, y: 5 } }] });

      expect(head.location).toMatchObject({ name: 'table', x: 5 * GRID, y: 5 * GRID });
    });

    it('brings the mount a member rides in with it, set down on the ground given that member', async () => {
      const { dragon, rider } = dragonWithHeadAndRider();
      const knight = GameCharacter.create('騎士', 1, '');
      knight.location = { name: 'table', x: 1000, y: 1000 };
      knight.ridingOn = dragon.identifier;
      knight.rideSeat = 'passenger';

      await build({
        muster: [
          { piece: rider, cell: { x: 5, y: 5 } },
          { piece: knight, cell: { x: 6, y: 5 } },
        ],
      });

      expect([dragon.location.x, dragon.location.y]).toEqual([4 * GRID, 4 * GRID]);
      expect([rider.location.x, rider.location.y]).toEqual([5 * GRID, 5 * GRID]);
      expect([knight.location.x, knight.location.y]).toEqual([5 * GRID, 5 * GRID]);
    });

    it('takes those riding it off the board it stood on with them, onto the dungeon’s floor', async () => {
      const { dragon, rider } = dragonWithHeadAndRider();
      dragon.location = { name: 'table', x: 40, y: 40, surface: 'a-board' };
      rider.location = { name: 'table', x: 40, y: 40, surface: 'a-board' };

      await build({ muster: [{ piece: dragon, cell: { x: 5, y: 5 } }] });

      expect(rider.location.surface).toBeUndefined();
      expect([rider.location.x, rider.location.y]).toEqual([5 * GRID, 5 * GRID]);
    });
  });

  it('leaves every piece alone where no party was asked for', async () => {
    const hero = GameCharacter.create('英雄', 1, '');
    hero.location = { name: 'graveyard', x: 7, y: 9 };

    await build();

    expect(hero.location.name).toBe('graveyard');
  });

  it('sizes the table to the dungeon and pins it to squares', async () => {
    const { plan, result } = await build();

    expect(result.table.width).toBe(plan.layout.width);
    expect(result.table.height).toBe(plan.layout.height);
    expect(result.table.gridSize).toBe(GRID);
    expect(result.table.gridType).toBe(GridType.SQUARE);
  });

  it('puts one terrain on the table for every block', async () => {
    const { plan, result } = await build();

    expect(result.terrainCount).toBe(plan.blocks.blocks.length);
    expect(result.table.terrains.length).toBe(plan.blocks.blocks.length);
  });

  it('gives each terrain the width, depth and height of its block', async () => {
    // Terrain.create takes name, width, depth, height: the depth comes third, which reads backwards.
    const atmosphere = atmosphereById('stoneDungeon');
    const { plan, result } = await build({ wallHeight: atmosphere.wallHeight });

    plan.blocks.blocks.forEach((block, index) => {
      // A door is a slab thinner than its cell, which has its own tests.
      if (block.kind === 'door') return;
      const terrain = result.table.terrains[index];
      expect(terrain.width).toBe(block.footprint?.w ?? block.rect.w);
      expect(terrain.depth).toBe(block.footprint?.d ?? block.rect.h);
      if (block.kind === 'wall') expect(terrain.height).toBe(block.height ?? atmosphere.wallHeight);
    });
  });

  it('places each terrain at its cell times the grid', async () => {
    const { plan, result } = await build();

    plan.blocks.blocks.forEach((block, index) => {
      // A door, and what fills less than its cell, are set in the middle of it, which has its own tests.
      if (block.kind === 'door' || block.footprint) return;
      const terrain = result.table.terrains[index];
      expect(terrain.location.x).toBe(block.rect.x * GRID);
      expect(terrain.location.y).toBe(block.rect.y * GRID);
      expect(terrain.location.name).toBe('table');
    });
  });

  it('wears the painted ground as its surface, and builds no floor of its own', async () => {
    const { plan, result } = await build();

    expect(result.table.imageIdentifier).toBe('painted-ground');
    expect(plan.blocks.paint.length).toBeGreaterThan(0);
    expect(result.table.terrains.length).toBe(plan.blocks.blocks.length);
    expect(
      result.table.terrains.filter((terrain) => terrain.mode === TerrainViewState.FLOOR && !terrain.isSlope).length
    ).toBe(plan.blocks.blocks.filter((block) => block.floorOnly).length);
  });

  it('stands the walls and the doors at the height it was given', async () => {
    const { plan, result } = await build({ wallHeight: 4 });

    plan.blocks.blocks.forEach((block, index) => {
      if ((block.kind !== 'wall' && block.kind !== 'door') || block.height) return;
      expect(result.table.terrains[index].height).toBe(4);
    });
  });

  it('takes the height from the caller rather than the atmosphere', async () => {
    const stock = atmosphereById('stoneDungeon').wallHeight;
    const { plan, result } = await build({ wallHeight: stock + 1.5 });
    const index = plan.blocks.blocks.findIndex((block) => block.kind === 'wall');

    expect(result.table.terrains[index].height).toBe(stock + 1.5);
  });

  it('sets a door as a thin slab across the way it bars', async () => {
    const { plan, result } = await build();
    const index = plan.blocks.blocks.findIndex((block) => block.kind === 'door');
    const block = plan.blocks.blocks[index];
    const door = result.table.terrains[index];

    expect(index).toBeGreaterThanOrEqual(0);
    if (block.across === 'x') {
      expect(door.width).toBeLessThan(1);
      expect(door.depth).toBe(1);
    } else {
      expect(door.width).toBe(1);
      expect(door.depth).toBeLessThan(1);
    }
  });

  it('stands a wide door as one slab the width of its half of the opening', async () => {
    const plan = planDungeon({
      atmosphere: 'stoneDungeon',
      roomCount: 8,
      seed: 7,
      doorWidth: { least: 4, most: 4 },
      doubleDoorPercent: 100,
    });
    const result = await service.build(plan.layout, plan.atmosphere, plan.blocks, options());
    const index = plan.blocks.blocks.findIndex(
      (block) => block.kind === 'door' && Math.max(block.rect.w, block.rect.h) === 2
    );
    const block = plan.blocks.blocks[index];
    const door = result.table.terrains[index];

    expect(index).toBeGreaterThanOrEqual(0);
    expect(block.across === 'x' ? door.depth : door.width).toBe(2);
    expect(block.across === 'x' ? door.width : door.depth).toBeLessThan(1);
  });

  it('gives every door the way of opening its atmosphere calls for', async () => {
    const { plan, result } = await build();
    const style = atmosphereById('stoneDungeon').doorStyle;

    plan.blocks.blocks.forEach((block, index) => {
      if (block.kind !== 'door') return;
      const door = result.table.terrains[index];
      expect(door.doorStyle).toBe(style);
      expect(door.isDoor).toBe(true);
      expect(door.isDoorOpen).toBe(false);
      // Shut, it is a wall; the sight test must go on seeing it that way.
      expect(door.blocksSightNow).toBe(true);
    });
  });

  it('locks with a key every door the plan locks, under the name of one, and no other', async () => {
    const { plan, result } = await build();
    let locked = 0;

    plan.blocks.blocks.forEach((block, index) => {
      const terrain = result.table.terrains[index];
      if (block.kind !== 'door') {
        expect(terrain.isDoorLocked).toBe(false);
        return;
      }
      expect(terrain.isDoorLocked).toBe(block.locked);
      if (!block.locked) return;
      locked++;
      if (!block.disguised) expect(terrain.name).toBe('扉（施錠）');
    });
    expect(locked).toBeGreaterThan(0);
  });

  it('leaves the walls and floors alone, which are not doors', async () => {
    const { plan, result } = await build();

    plan.blocks.blocks.forEach((block, index) => {
      if (block.kind === 'door') return;
      expect(result.table.terrains[index].isDoor).toBe(false);
    });
  });

  it('centres a door in its cell rather than leaving it against one side', async () => {
    const { plan, result } = await build();

    plan.blocks.blocks.forEach((block, index) => {
      if (block.kind !== 'door') return;
      const door = result.table.terrains[index];
      const offsetX = door.location.x - block.rect.x * 50;
      const offsetY = door.location.y - block.rect.y * 50;
      expect(block.across === 'x' ? offsetX : offsetY).toBeGreaterThan(0);
      expect(block.across === 'x' ? offsetY : offsetX).toBe(0);
    });
  });

  it('shows walls whole and stairs flat', async () => {
    const { plan, result } = await build();

    plan.blocks.blocks.forEach((block, index) => {
      const terrain = result.table.terrains[index];
      if (block.kind === 'wall') expect(terrain.mode).toBe(TerrainViewState.ALL);
      if (block.kind === 'stairUp') expect(terrain.mode).toBe(TerrainViewState.FLOOR);
    });
  });

  it('runs a stair down to one side, so it reads as the ramp it always did', async () => {
    const { plan, result } = await build();

    plan.blocks.blocks.forEach((block, index) => {
      const terrain = result.table.terrains[index];
      if (block.kind === 'stairUp') expect(terrain.slopeSides).toEqual(['n']);
      if (block.kind === 'stairDown') expect(terrain.slopeSides).toEqual(['s']);
      if (block.kind === 'wall') expect(terrain.slopeSides).toEqual([]);
    });
  });

  it('runs the steps of a stair that is a model down to the side it is climbed from, as tall as the model', async () => {
    const plan = planDungeon(
      { atmosphere: 'cathedral', roomCount: 8, seed: 4 },
      { placeDoors: true, placeStairs: true, models: true }
    );
    const result = await service.build(plan.layout, plan.atmosphere, plan.blocks, options());
    const stairs = plan.blocks.blocks.flatMap((block, index) =>
      block.kind === 'stairUp' || block.kind === 'stairDown' ? [{ block, terrain: result.table.terrains[index] }] : []
    );

    expect(stairs).toHaveLength(2);
    for (const { block, terrain } of stairs) {
      expect(terrain.slopeSides).toEqual([block.slopeTo]);
      expect(terrain.height).toBeCloseTo(block.height!, 5);
      expect(Number(terrain.modelTurn)).toBe(block.modelTurn ?? 0);
    }
  });

  it('locks every piece and tiles its texture', async () => {
    const { result } = await build();

    for (const terrain of result.table.terrains) {
      expect(terrain.isLocked).toBe(true);
      expect(terrain.isTiledTexture).toBe(true);
    }
  });

  it('stops sight only where the block says to', async () => {
    const { plan, result } = await build();

    plan.blocks.blocks.forEach((block, index) => {
      expect(result.table.terrains[index].blocksSight).toBe(block.blocksSight);
    });
  });

  it('lets a piece walk under a block that says so', async () => {
    const { plan } = await build();
    const [first, ...others] = plan.blocks.blocks;
    const blocks = { ...plan.blocks, blocks: [{ ...first, passage: 'open' as const }, ...others] };
    const { terrains } = (await service.build(plan.layout, plan.atmosphere, blocks, options())).table;

    expect(terrains.map((terrain) => terrain.passage).filter(Boolean)).toEqual(['open']);
  });

  it('stops a climb only where the block says to', async () => {
    const { plan, result } = await build();

    plan.blocks.blocks.forEach((block, index) => {
      expect(result.table.terrains[index].blocksClimb).toBe(block.blocksClimb === true);
    });
  });

  it('builds a dungeon whose walls and doors are too sheer to get up when it is asked for', async () => {
    const plan = planDungeon(
      { atmosphere: 'stoneDungeon', roomCount: 8, seed: 7 },
      {
        placeDoors: true,
        placeStairs: true,
        sheerWalls: true,
      }
    );
    const result = await service.build(plan.layout, plan.atmosphere, plan.blocks, options());

    const sheer = result.table.terrains.filter((terrain) => terrain.blocksClimb);
    expect(sheer.length).toBe(
      plan.blocks.blocks.filter((block) => block.kind === 'wall' || block.kind === 'door').length
    );
    expect(sheer.some((terrain) => terrain.isDoor)).toBe(true);
    // Shut it is a wall; the movement test must go on seeing it that way, and let a piece
    // through the moment it is opened.
    const door = sheer.find((terrain) => terrain.isDoor)!;
    expect(terrainBlocksMovement(door)).toBe(true);
    door.isDoorOpen = true;
    expect(terrainBlocksMovement(door)).toBe(false);
  });

  it('stands a lit source of its own for every spot the plan picked', async () => {
    const { plan, result } = await build();
    const lights = result.table.lightSources;

    expect(plan.blocks.lights.length).toBeGreaterThan(0);
    expect(lights.length).toBe(plan.blocks.lights.length);
    for (const light of lights) {
      expect(light.lightEnabled).toBe(true);
      expect(['sconce', 'campfire', 'brazier', 'lantern']).toContain(light.lightPreset);
      expect(light.lightBrightRadius).toBeGreaterThan(0);
    }
  });

  it('gives every light a picture to stand as, and turns a bracket off the wall', async () => {
    const { plan, result } = await build();
    const lights = result.table.lightSources;

    expect(plan.blocks.lights.length).toBeGreaterThan(0);
    expect(lights.length).toBe(plan.blocks.lights.length);
    for (const light of lights) {
      expect(light.imageFile.identifier).toContain('assets/images/lights/');
    }
    for (const planned of plan.blocks.lights) {
      const built = builtAt(lights, planned);
      expect(built).toBeDefined();
      if (planned.kind === 'sconce') {
        expect(built!.lightDirection).toBe(planned.facing);
        expect(built!.altitude).toBeGreaterThan(0);
      }
      if (planned.kind === 'campfire') expect(built!.altitude).toBe(0);
    }
  });

  it('lets each light move as its kind of lamp does unless the lights were asked to move one way', async () => {
    const own = (await build()).result.table.lightSources;
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((light) => light.lightAnimation === LightAnimation.FLICKER)).toBe(true);

    for (const motion of [LightAnimation.NONE, LightAnimation.PULSE] as const) {
      const lights = (await build({ lightMotion: motion })).result.table.lightSources;
      expect(lights.length).toBe(own.length);
      expect(lights.every((light) => light.lightAnimation === motion)).toBe(true);
      expect(lights.every((light) => light.lightEnabled)).toBe(true);
    }
  });

  it('turns a bracket down toward the floor it is meant to light', async () => {
    const { plan, result } = await build();
    const lights = result.table.lightSources;
    const sconces = plan.blocks.lights.filter((planned) => planned.kind === 'sconce');

    expect(sconces.length).toBeGreaterThan(0);
    for (const planned of sconces) {
      const built = builtAt(lights, planned);
      expect(built!.lightPitch).toBeLessThan(0);
      expect(built!.lightPitch).toBeCloseTo(wallLightPitch(built!.altitude, 2), 3);
    }
  });

  it('keeps the light off the terrain entirely, so no block stops blocking it', async () => {
    // A lit terrain lets light through, and painted on a box the picture spills out four ways.
    const { result } = await build();

    expect(result.table.terrains.some((terrain) => terrain.lightEnabled)).toBe(false);
  });

  it('leaves nothing behind that outlives its table', async () => {
    const { result } = await build();
    const made = result.table.terrains.length;

    result.table.destroy();

    expect(made).toBeGreaterThan(0);
    expect(store.getObjects(Terrain).length).toBe(0);
    expect(store.getObjects(LightSource).length).toBe(0);
  });

  it('registers a bundled picture once and tags it', async () => {
    await build();
    const url = WALL_TEXTURE_ASSET_URLS.wall_ashlar;
    const image = ImageStorage.instance.get(url);

    expect(image).not.toBeNull();
    expect(ImageTag.get(image!.identifier)?.tag).toBe('地形');

    await build();
    expect(ImageStorage.instance.get(url)).toBe(image);
  });

  it('leaves a tag someone else already set alone', async () => {
    const url = WALL_TEXTURE_ASSET_URLS.wall_ashlar;
    ImageStorage.instance.add(url);
    ImageTag.create(url).tag = 'テクスチャ';

    await build();

    expect(ImageTag.get(url)?.tag).toBe('テクスチャ');
  });

  it('brings a bundled picture back under the tag its removed copy was left with', async () => {
    const url = WALL_TEXTURE_ASSET_URLS.wall_ashlar;
    ImageTag.create(url).tag = 'テクスチャ';

    await build();

    expect(ImageTag.get(url)?.tag).toBe('テクスチャ');
    expect(ObjectStore.instance.getObjects(ImageTag).filter((tag) => tag.imageIdentifier === url)).toHaveLength(1);
  });

  it('tags a bundled picture it brings back whose tag was left empty', async () => {
    const url = WALL_TEXTURE_ASSET_URLS.wall_ashlar;
    ImageTag.create(url);

    await build();

    expect(ImageTag.get(url)?.tag).toBe('地形');
  });

  it('takes a picture from the library as it is', async () => {
    const { result } = await build({ wall: { kind: 'library', identifier: 'some-hash' } });
    const wall = result.table.terrains.find((terrain) => terrain.mode === TerrainViewState.ALL);

    expect(wall?.imageDataElement?.getFirstElementByName('wall')?.value).toBe('some-hash');
  });

  it('never switches the table on its own', async () => {
    const { result } = await build();

    expect(result.table.selected).toBe(false);
  });

  it('clears every terrain out of the store when the table goes', async () => {
    const { result } = await build();
    const identifiers = result.table.terrains.map((terrain) => terrain.identifier);

    result.table.destroy();

    for (const identifier of identifiers) expect(store.get(identifier)).toBeNull();
  });

  it('hands the notes back as text and leaves nothing on the tabletop', async () => {
    // A shared memo is not a child of its table, so notes left here would follow the master everywhere.
    const { result } = await build();

    expect(store.getObjects(TextNote).length).toBe(0);
    expect(result.summary).toBe('notes');
  });

  it('tells the caller how far it has got', async () => {
    const plan = planDungeon({ atmosphere: 'stoneDungeon', roomCount: 8, seed: 7 });
    const seen: number[] = [];

    await service.build(plan.layout, plan.atmosphere, plan.blocks, options(), (done) => seen.push(done));

    expect(seen.length).toBeGreaterThan(1);
    expect(seen[seen.length - 1]).toBe(plan.blocks.blocks.length);
  });

  it('builds a cave with its hazard floor', async () => {
    const plan = planDungeon({ atmosphere: 'lavaCavern', roomCount: 8, seed: 7 });
    const result = await service.build(
      plan.layout,
      plan.atmosphere,
      plan.blocks,
      options({ wall: { kind: 'texture', id: 'wall_obsidian' } })
    );

    expect(result.table.terrains.length).toBe(plan.blocks.blocks.length);
    expect(plan.blocks.paint.some((patch) => patch.kind === 'hazard')).toBe(true);
  });

  describe('naming what was generated', () => {
    it('names the trees of a field trees, not the way out', async () => {
      const plan = planField({ atmosphere: 'woodland', size: 20, density: 50, seed: 7 });
      const result = await service.build(plan.layout, plan.atmosphere, plan.blocks, options());
      const names = new Set(result.table.terrains.map((terrain) => terrain.name));

      expect(names.has(ja('feature.tabletop.dungeonGenerator.piece.tree'))).toBe(true);
      expect(names.has(ja('feature.tabletop.dungeonGenerator.piece.exit'))).toBe(false);
    });
  });

  describe('furnished places and towns', () => {
    async function buildPlace(atmosphere: 'illegalBar' | 'abandonedBuilding' | 'containerWarehouse') {
      const plan = planDungeon({ atmosphere, roomCount: 10, seed: 7 });
      const result = await service.build(plan.layout, plan.atmosphere, plan.blocks, options({ wallHeight: 2.5 }));
      return { plan, result };
    }

    it('names each piece of furniture for what it is rather than for its kind', async () => {
      const { plan, result } = await buildPlace('illegalBar');
      const names = result.table.terrains.map((terrain) => terrain.name);

      for (const piece of new Set(plan.layout.furnishings!.map((each) => each.piece))) {
        expect(names).toContain(ja(`feature.tabletop.dungeonGenerator.piece.${piece}`));
      }
    });

    it('dresses a hidden door in the pictures of the wall it stands in, and calls it a hidden door', async () => {
      const { plan, result } = await buildPlace('illegalBar');
      const hidden = result.table.terrains.filter(
        (terrain) => terrain.name === ja('feature.tabletop.dungeonGenerator.piece.hiddenDoor')
      );
      const walls = result.table.terrains.filter(
        (terrain) => terrain.name === ja('feature.tabletop.dungeonGenerator.piece.wall')
      );

      expect(hidden.length).toBe(plan.blocks.blocks.filter((block) => block.disguised).length);
      expect(hidden.length).toBeGreaterThan(0);
      for (const door of hidden) {
        expect(door.isDoor).toBe(true);
        expect(door.wallImage?.identifier).toBe(walls[0].wallImage?.identifier);
        expect(door.floorImage?.identifier).toBe(walls[0].floorImage?.identifier);
      }
    });

    it('hangs the fluorescent tubes of a warehouse on its walls, looking like tubes', async () => {
      const { plan, result } = await buildPlace('containerWarehouse');
      const lights = result.table.lightSources;

      expect(lights.length).toBe(plan.blocks.lights.length);
      for (const planned of plan.blocks.lights) {
        const back = wallLightInset(planned.facing, 0.4);
        const built = lights.find(
          (entry) =>
            Math.abs(entry.location.x - (planned.x + back.x) * GRID) < 0.001 &&
            Math.abs(entry.location.y - (planned.y + back.y) * GRID) < 0.001
        );
        expect(built).toBeDefined();
        expect(built!.altitude).toBeGreaterThan(0);
        expect(built!.lightColor).toBe(planned.color);
        expect(built!.imageFile.identifier).toContain('light_fluorescent');
        expect(built!.lightAnimation).toBe('none');
      }
    });

    it('stands a column as tall as the walls and only as wide as its shape fills', async () => {
      const { result } = await buildPlace('abandonedBuilding');
      const pillars = result.table.terrains.filter(
        (terrain) => terrain.name === ja('feature.tabletop.dungeonGenerator.piece.pillar')
      );

      expect(pillars.length).toBeGreaterThan(0);
      for (const pillar of pillars) {
        expect(pillar.width).toBe(FURNISHING_SHAPES.pillar.fill);
        expect(pillar.depth).toBe(FURNISHING_SHAPES.pillar.fill);
        expect(pillar.height).toBe(2.5);
      }
    });

    describe('a cathedral', () => {
      async function buildCathedral(models: boolean) {
        const plan = planDungeon(
          { atmosphere: 'cathedral', roomCount: 10, seed: 1 },
          { ...DEFAULT_BLOCK_OPTIONS, models }
        );
        vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(new Blob([new Uint8Array(8)])));
        const storage = TestBed.inject(ModelStorage);
        vi.spyOn(storage, 'addAsync').mockImplementation(
          async (file) => ({ identifier: `held-${(file as File).name}` }) as never
        );
        vi.spyOn(storage, 'get').mockImplementation((identifier) =>
          identifier.startsWith('held-') ? ({ identifier } as never) : null
        );
        const { table } = await service.build(
          plan.layout,
          plan.atmosphere,
          plan.blocks,
          options({ wallHeight: 2.5, skyKind: 'dark' })
        );
        return { plan, table };
      }

      afterEach(() => vi.restoreAllMocks());

      it('stands its walls as its kit, its piers half a cell broad, on a table in the dark', async () => {
        const { table } = await buildCathedral(true);
        const piers = table.terrains.filter((terrain) => terrain.wallLook === 'pier');

        expect(table.skyKind).toBe('dark');
        expect(piers.length).toBeGreaterThan(0);
        for (const pier of piers) {
          expect([pier.width, pier.depth, pier.height]).toEqual([0.5, 0.5, 2.5]);
          expect(pier.modelIdentifier).toBe('held-wall_cathedral.glb');
        }
      });

      it('stands what is left of a pier half as high as its walls, seen over', async () => {
        const { table } = await buildCathedral(true);
        const stumps = table.terrains.filter((terrain) => terrain.wallLook === 'stump');

        expect(stumps.length).toBeGreaterThan(0);
        for (const stump of stumps) {
          expect([stump.width, stump.depth, stump.height]).toEqual([0.5, 0.5, 1.25]);
          expect(stump.blocksSight).toBe(false);
        }
      });

      it('hangs each arch from over the heads of those who walk under it up to the top of the walls', async () => {
        const { plan, table } = await buildCathedral(true);
        const arches = table.terrains.filter((terrain) => terrain.wallLook === 'arch');

        expect(arches).toHaveLength(plan.layout.arches!.length);
        for (const arch of arches) {
          expect(arch.altitude).toBeGreaterThanOrEqual(1);
          expect(arch.altitude + arch.height).toBeCloseTo(2.5);
          expect(arch.mode).toBe(TerrainViewState.FLOOR);
        }
      });

      it('builds the walls seen through low enough to see over where it is built of blocks', async () => {
        const { plan, table } = await buildCathedral(false);
        const low = table.terrains.filter((terrain) => terrain.height === 0.8);

        expect(low).toHaveLength(plan.blocks.blocks.filter((block) => block.height === 0.8).length);
        expect(low.length).toBeGreaterThan(0);
        expect(low.some((terrain) => terrain.blocksSight)).toBe(false);
      });
    });

    it('burns each tube of a bar the colour it was given, set back against its wall', async () => {
      const { plan, result } = await buildPlace('illegalBar');
      const lights = result.table.lightSources;

      expect(plan.blocks.lights.length).toBeGreaterThan(0);
      for (const planned of plan.blocks.lights) {
        const back = wallLightInset(planned.facing, 0.4);
        const built = lights.find(
          (entry) =>
            Math.abs(entry.location.x - (planned.x + back.x) * GRID) < 0.001 &&
            Math.abs(entry.location.y - (planned.y + back.y) * GRID) < 0.001
        );
        expect(built).toBeDefined();
        expect(built!.lightPreset).toBe('neon');
        expect(built!.lightColor).toBe(planned.color);
        expect(built!.altitude).toBeGreaterThan(0);
        expect(built!.imageFile.identifier).toContain('light_neon');
      }
    });

    it('stands the light poles of the future city on the ground, burning the colours they were given', async () => {
      const plan = planField({ atmosphere: 'sfCity', size: 40, density: 50, seed: 7 });
      const result = await service.build(plan.layout, plan.atmosphere, plan.blocks, options());
      const lights = result.table.lightSources;

      expect(lights.length).toBe(plan.blocks.lights.length);
      for (const light of lights) {
        expect(light.altitude).toBe(0);
        expect(light.imageFile.identifier).toContain('light_neon_pole');
      }
      expect(new Set(lights.map((light) => light.lightColor))).toEqual(
        new Set(plan.blocks.lights.map((light) => light.color))
      );
    });

    it('stands the street lamps of a city on the ground, each looking like a street lamp', async () => {
      const plan = planField({ atmosphere: 'city', size: 40, density: 50, seed: 7 });
      const result = await service.build(plan.layout, plan.atmosphere, plan.blocks, options());
      const lights = result.table.lightSources;

      expect(lights.length).toBe(plan.blocks.lights.length);
      for (const light of lights) {
        expect(light.altitude).toBe(0);
        expect(light.imageFile.identifier).toContain('light_streetlamp');
      }
    });
  });

  describe('building on hexes', () => {
    async function buildOn(gridType: GridType) {
      const plan = planDungeon({ atmosphere: 'stoneDungeon', roomCount: 8, seed: 7, gridType });
      return service.build(plan.layout, plan.atmosphere, plan.blocks, { ...options(), gridType });
    }

    it('lays the water of a field over every hex of its water and no other, either way the hexes stand', async () => {
      for (const gridType of [GridType.HEX_HORIZONTAL, GridType.HEX_VERTICAL]) {
        const plan = planField({ atmosphere: 'coast', size: 30, density: 50, seed: 7, gridType });
        const { table } = await service.build(plan.layout, plan.atmosphere, plan.blocks, { ...options(), gridType });
        const grid = cellGridOf(plan.layout.width, plan.layout.height, table.gridSize, gridType);
        const areas: WaterArea[] = table.children
          .filter((child): child is TableAmbience => child instanceof TableAmbience && child.kind === 'water')
          .map((water) => ({
            identifier: water.identifier,
            left: water.location.x,
            top: water.location.y,
            width: water.width * table.gridSize,
            height: water.height * table.gridSize,
            floorPx: 0,
            surfacePx: 0,
            color: '',
            density: 1,
            turbidity: 0,
            dirt: 0,
            leaves: 0,
            flowSpeed: 0,
            flowDirection: 0,
            ice: 0,
          }));

        const wet = [...plan.layout.ground]
          .map((band, index) => (plan.atmosphere.bands[band].water ? index : -1))
          .filter((index) => index >= 0);
        expect([...waterCellsOf(grid, areas).keys()].sort((a, b) => a - b)).toEqual(wet);
      }
    });

    it('gives the table the grid it was asked for', async () => {
      const result = await buildOn(GridType.HEX_VERTICAL);

      expect(result.table.gridType).toBe(GridType.HEX_VERTICAL);
    });

    it('is still squares when nothing was asked for', async () => {
      const { result } = await build();

      expect(result.table.gridType).toBe(GridType.SQUARE);
    });

    it('stands every hex block within a cell of its own, none spanning a run of them', async () => {
      const result = await buildOn(GridType.HEX_HORIZONTAL);

      // A door is thinner than its cell, so the test is that nothing reaches past one.
      expect(result.table.terrains.every((terrain) => terrain.width <= 1 && terrain.depth <= 1)).toBe(true);
      expect(result.table.terrains.some((terrain) => terrain.width === 1 && terrain.depth === 1)).toBe(true);
    });

    it('staggers the rows, which is the whole of what makes them hexes', async () => {
      const result = await buildOn(GridType.HEX_HORIZONTAL);
      const rows = new Set(result.table.terrains.map((terrain) => Math.round(terrain.location.y)));
      const lefts = new Set(result.table.terrains.map((terrain) => Math.round(terrain.location.x)));

      // Offset rows put twice as many distinct left edges on the table as there are columns.
      expect(lefts.size).toBeGreaterThan(rows.size);
    });
  });
});
