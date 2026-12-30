import { TestBed } from '@angular/core/testing';
import { DungeonBuildService } from '@axe/application/tabletop/dungeon-build.service';
import { FunctionalPaintService } from '@axe/application/tabletop/functional-paint.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { createScene, type MapScene } from '@axe/domain/map-editor/scene';
import { laidByPlan, thingsOfBlocks } from '@axe/domain/map-editor/scene-things';
import { deserializeScene, serializeScene } from '@axe/domain/map-editor/serialize';
import { planFunctionPaint } from '@axe/domain/map-editor/table-apply';
import { DUNGEON_ATMOSPHERE_IDS } from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';
import { DEFAULT_BLOCK_OPTIONS } from '@axe/domain/tabletop/dungeon/dungeon-blocks';
import { planDungeon } from '@axe/domain/tabletop/dungeon/dungeon-generator';
import { FIELD_ATMOSPHERE_IDS } from '@axe/domain/tabletop/field/field-atmosphere';
import { planField } from '@axe/domain/tabletop/field/field-generator';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { TerrainBlock } from '@axe/domain/tabletop/function-paint';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const NOTHING = { add: [], change: [], found: [], remove: [] };

describe('a generated place read into a map and laid on its table again', () => {
  let paint: FunctionalPaintService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    paint = TestBed.inject(FunctionalPaintService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  /** Builds a place, puts its table out and reads it as a map whose every block is a thing. */
  async function read(plan: ReturnType<typeof planDungeon> | ReturnType<typeof planField>, gridType = GridType.SQUARE) {
    const { table } = await TestBed.inject(DungeonBuildService).build(plan.layout, plan.atmosphere, plan.blocks, {
      name: 'a place',
      wall: { kind: 'texture', id: 'wall_ashlar' },
      wallHeight: 2,
      floorImage: '',
      summary: '',
      gridType,
    });
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const snapshot = paint.snapshot()!;
    let count = 0;
    const grid = cellGridOf(snapshot.cols, snapshot.rows, snapshot.cellPx, snapshot.gridType);
    const things = thingsOfBlocks(snapshot.terrainBlocks, grid, () => `t${++count}`);
    const empty = createScene(snapshot.cols, snapshot.rows, snapshot.cellPx, snapshot.gridType);
    return { table, scene: { ...empty, ...things } satisfies MapScene };
  }

  /** What each block of a table looks like, by its identifier, leaving out where it stands. */
  function looks(table: GameTable): Map<string, Omit<TerrainBlock['spec'], 'placement'>> {
    expect(TableSelecter.instance.viewTable).toBe(table);
    return new Map(
      paint
        .snapshot()!
        .terrainBlocks.map(({ identifier, spec: { placement: _placement, ...look } }) => [identifier!, look])
    );
  }

  /** Lays a map as it was read, kept in a file and read again, and then with everything a cell further on. */
  function layTwice({ table, scene }: Awaited<ReturnType<typeof read>>): void {
    const before = looks(table);
    expect(before.size, 'there is something to read').toBeGreaterThan(5);
    const kept = deserializeScene(serializeScene(scene))!;
    expect(planFunctionPaint(kept, paint.snapshot()!)!.things).toEqual(NOTHING);

    const moved = { ...kept, things: kept.things!.map((thing) => ({ ...thing, x: thing.x + 1 })) };
    const plan = planFunctionPaint(moved, paint.snapshot()!)!;
    expect([plan.things!.add.length, plan.things!.change.length, plan.things!.remove.length]).toEqual([
      0,
      before.size,
      0,
    ]);
    const made = paint.apply(plan)!;

    expect(looks(table)).toEqual(before);
    const laid = laidByPlan(moved.things, moved.laid!, plan.things!, made);
    expect(planFunctionPaint({ ...moved, laid }, paint.snapshot()!)!.things).toEqual(NOTHING);
  }

  it.each(DUNGEON_ATMOSPHERE_IDS)(
    'changes nothing of %s, and keeps every block the block it is as it is moved',
    async (id) => {
      layTwice(
        await read(planDungeon({ atmosphere: id, roomCount: 4, seed: 7 }, { ...DEFAULT_BLOCK_OPTIONS, models: true }))
      );
    }
  );

  it.each(FIELD_ATMOSPHERE_IDS)(
    'changes nothing of %s, and keeps every block the block it is as it is moved',
    async (id) => {
      layTwice(await read(planField({ atmosphere: id, size: 24, density: 40, seed: 3, models: true })));
    }
  );

  it.each([GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
    'changes nothing of a place on grid %i',
    async (gridType) => {
      const plan = planDungeon({ atmosphere: 'cavern', roomCount: 4, seed: 7, gridType }, DEFAULT_BLOCK_OPTIONS);
      layTwice(await read(plan, gridType));
    }
  );
});
