import { FunctionLayer, ImageLayer, sceneHeightPx, sceneWidthPx } from '@axe/domain/map-editor/scene';
import { planFunctionPaint } from '@axe/domain/map-editor/table-apply';
import { sceneFromTable, TableSnapshot } from '@axe/domain/map-editor/table-import';
import { DEFAULT_FUNCTION_SPEC, type TerrainBlock } from '@axe/domain/tabletop/function-paint';
import { GridType } from '@axe/domain/tabletop/game-table';

function snapshot(over: Partial<TableSnapshot> = {}): TableSnapshot {
  return {
    cols: 10,
    rows: 8,
    cellPx: 50,
    gridType: GridType.SQUARE,
    floorImageIdentifier: '',
    blockedCells: [],
    terrainBlocks: [],
    maskBlocks: [],
    moveCostBlocks: [],
    ambienceBlocks: [],
    triggerBlocks: [],
    ...over,
  };
}

describe('sceneFromTable()', () => {
  it('takes the size and the grid from the table', () => {
    const scene = sceneFromTable(snapshot({ cols: 12, rows: 9, cellPx: 64, gridType: GridType.HEX_VERTICAL }));

    expect(scene.cols).toBe(12);
    expect(scene.rows).toBe(9);
    expect(scene.cellPx).toBe(64);
    expect(scene.gridType).toBe(GridType.HEX_VERTICAL);
  });

  it('brings a table with nothing on it in as an empty scene', () => {
    expect(sceneFromTable(snapshot()).layers).toEqual([]);
  });

  it('brings the floor in as a locked picture covering the whole scene', () => {
    const scene = sceneFromTable(snapshot({ floorImageIdentifier: 'floor-image' }));

    const layer = scene.layers[0] as ImageLayer;
    expect(layer.kind).toBe('image');
    expect(layer.locked).toBe(true);
    expect(layer.items[0].imageIdentifier).toBe('floor-image');
    expect(layer.items[0].w).toBe(10 * 50);
    expect(layer.items[0].h).toBe(8 * 50);
  });

  it('places the floor by its middle, which is where a picture is hung from', () => {
    const scene = sceneFromTable(snapshot({ floorImageIdentifier: 'floor-image' }));

    // Hung from the corner instead, three quarters of the floor would sit off the map.
    const item = (scene.layers[0] as ImageLayer).items[0];
    expect(item.x).toBe(sceneWidthPx(scene) / 2);
    expect(item.y).toBe(sceneHeightPx(scene) / 2);
  });

  it('covers a hex map by the width the hexes actually take', () => {
    const scene = sceneFromTable(snapshot({ floorImageIdentifier: 'floor-image', gridType: GridType.HEX_VERTICAL }));

    const item = (scene.layers[0] as ImageLayer).items[0];
    expect(item.w).toBe(sceneWidthPx(scene));
    expect(item.h).toBe(sceneHeightPx(scene));
  });

  it('brings the cells the table is closed on in as a layer of their own', () => {
    const scene = sceneFromTable(snapshot({ blockedCells: ['1,1', '2,3'] }));

    const layer = scene.layers.find((held) => held.kind === 'function') as FunctionLayer;
    expect(layer.role).toBe('moveCost');
    expect(layer.spec.moveCost.blocks).toBe(true);
    expect(Object.keys(layer.cells).sort()).toEqual(['1,1', '2,3']);
  });

  it('keeps each kind of painted cell in its own layer, and what stands on the table out of them', () => {
    const scene = sceneFromTable(
      snapshot({
        blockedCells: ['0,0'],
        terrainBlocks: [{ col: 1, row: 0, width: 1, height: 1, spec: DEFAULT_FUNCTION_SPEC.terrain }],
        maskBlocks: [{ col: 2, row: 0, width: 1, height: 1, spec: DEFAULT_FUNCTION_SPEC.mask }],
      })
    );

    const roles = scene.layers.filter((held) => held.kind === 'function').map((held) => (held as FunctionLayer).role);
    expect(roles.sort()).toEqual(['mask', 'moveCost']);
    expect(scene.things!.length).toBe(1);
  });

  it('lays the floor under everything it painted', () => {
    const scene = sceneFromTable(snapshot({ floorImageIdentifier: 'floor-image', blockedCells: ['0,0'] }));

    expect(scene.layers[0].kind).toBe('image');
    expect(scene.layers[scene.layers.length - 1].kind).toBe('function');
  });

  it('refuses a table with no size at all rather than making a scene of nothing', () => {
    const scene = sceneFromTable(snapshot({ cols: 0, rows: -3 }));

    expect(scene.cols).toBe(1);
    expect(scene.rows).toBe(1);
  });
});

describe('what stands on the table already', () => {
  function wall(over: Partial<TerrainBlock> = {}, look: Partial<TerrainBlock['spec']> = {}): TerrainBlock {
    return { col: 2, row: 3, width: 3, height: 1, spec: { ...DEFAULT_FUNCTION_SPEC.terrain, ...look }, ...over };
  }

  it('comes in as things, one for each block, and as no cells at all', () => {
    const scene = sceneFromTable(
      snapshot({ terrainBlocks: [wall({ identifier: 'a' }, { name: '石' }), wall({ identifier: 'b', row: 4 })] })
    );

    expect(scene.layers).toEqual([]);
    expect(scene.things!.map(({ x, y, width, look }) => [x, y, width, look.name])).toEqual([
      [3.5, 3.5, 3, '石'],
      [3.5, 4.5, 3, ''],
    ]);
    expect(Object.values(scene.laid!).map(({ identifier }) => identifier)).toEqual(['a', 'b']);
  });

  it.each([
    ['one over another', [wall({ identifier: 'a' }), wall({ identifier: 'b' }, { altitude: 64 })]],
    ['two sharing their cells', [wall({ identifier: 'a' }), wall({ identifier: 'b' }, { name: '蔦' })]],
    ['of one look side by side', [wall({ identifier: 'a', width: 1 }), wall({ identifier: 'b', col: 3, width: 1 })]],
  ])('is left as it stands when laid again, %s', (_, terrainBlocks) => {
    const table = snapshot({ terrainBlocks });

    const plan = planFunctionPaint(sceneFromTable(table), table)!;

    expect(plan.terrain).toEqual({ add: [], remove: [] });
    expect(plan.things).toEqual({ add: [], change: [], found: [], remove: [] });
  });
});

describe('reading painted ground that goes off back into the editor', () => {
  it('brings each patch back with everything it does', () => {
    const spec = { ...DEFAULT_FUNCTION_SPEC.trigger, name: '落とし穴', element: 'HP', amount: '2d6', once: true };
    const scene = sceneFromTable(snapshot({ triggerBlocks: [{ col: 2, row: 3, width: 2, height: 1, spec }] }));

    const layer = scene.layers.find(
      (held): held is FunctionLayer => held.kind === 'function' && (held as FunctionLayer).role === 'trigger'
    )!;

    expect(layer).toBeDefined();
    expect(Object.keys(layer.cells).sort()).toEqual(['2,3', '3,3']);
    expect(layer.spec.trigger).toEqual(spec);
  });

  it('keeps two patches that do different things in two layers', () => {
    const scene = sceneFromTable(
      snapshot({
        triggerBlocks: [
          { col: 1, row: 1, width: 1, height: 1, spec: { ...DEFAULT_FUNCTION_SPEC.trigger, element: 'HP' } },
          { col: 5, row: 5, width: 1, height: 1, spec: { ...DEFAULT_FUNCTION_SPEC.trigger, element: 'MP' } },
        ],
      })
    );

    const layers = scene.layers.filter(
      (held): held is FunctionLayer => held.kind === 'function' && (held as FunctionLayer).role === 'trigger'
    );

    expect(layers.length).toBe(2);
  });

  it('adds no layer at all to a table nobody has trapped', () => {
    const scene = sceneFromTable(snapshot());

    expect(scene.layers.some((held) => held.kind === 'function' && (held as FunctionLayer).role === 'trigger')).toBe(
      false
    );
  });
});

describe('reading painted ground that costs more to cross back into the editor', () => {
  function costLayers(scene: ReturnType<typeof sceneFromTable>): FunctionLayer[] {
    return scene.layers.filter(
      (held): held is FunctionLayer => held.kind === 'function' && (held as FunctionLayer).role === 'moveCost'
    );
  }

  it('brings a stretch back with the cells it covers and what it charges', () => {
    const spec = { blocks: false, halves: false, extraCost: 2, color: '#445566' };
    const scene = sceneFromTable(snapshot({ moveCostBlocks: [{ col: 2, row: 3, width: 2, height: 1, spec }] }));

    const layer = costLayers(scene)[0];

    expect(layer).toBeDefined();
    expect(Object.keys(layer.cells).sort()).toEqual(['2,3', '3,3']);
    expect(layer.spec.moveCost).toEqual(spec);
  });

  it('keeps the bushes and the swamp in two layers', () => {
    const scene = sceneFromTable(
      snapshot({
        moveCostBlocks: [
          {
            col: 1,
            row: 1,
            width: 1,
            height: 1,
            spec: { blocks: false, halves: false, extraCost: 1, color: '#445566' },
          },
          {
            col: 5,
            row: 5,
            width: 1,
            height: 1,
            spec: { blocks: false, halves: false, extraCost: 2, color: '#445566' },
          },
        ],
      })
    );

    expect(costLayers(scene).length).toBe(2);
  });

  it('adds no layer at all to a table nobody has made dear', () => {
    expect(costLayers(sceneFromTable(snapshot())).length).toBe(0);
  });
});
