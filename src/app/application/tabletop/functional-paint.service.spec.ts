import { TestBed } from '@angular/core/testing';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { blockedCellKeysOn, FunctionalPaintService } from '@axe/application/tabletop/functional-paint.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DataElement } from '@axe/domain/data/data-element';
import { objectBlocksOf } from '@axe/domain/map-editor/object-placements';
import { createScene, type FunctionLayer, type MapScene } from '@axe/domain/map-editor/scene';
import { laidByPlan, thingsOfBlocks } from '@axe/domain/map-editor/scene-things';
import { planFunctionPaint } from '@axe/domain/map-editor/table-apply';
import { sceneFromTable } from '@axe/domain/map-editor/table-import';
import { CellRect, rectKey } from '@axe/domain/tabletop/cell-rectangles';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import {
  blockChange,
  DEFAULT_FUNCTION_SPEC,
  FunctionPaintPlan,
  MaskBlock,
  MaskPaintSpec,
  TerrainBlock,
  TerrainPaintSpec,
} from '@axe/domain/tabletop/function-paint';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { GROUND_CHUNK_SAMPLE_COUNT } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { groundFieldOn } from '@axe/domain/tabletop/ground/ground-field';
import { cellCentre } from '@axe/domain/tabletop/map-grid';
import { ensureMoveBlockMapOn } from '@axe/domain/tabletop/move/move-block-map';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { moveCostsOn } from '@axe/domain/tabletop/table-move-cost';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('FunctionalPaintService', () => {
  let service: FunctionalPaintService;
  let table: GameTable;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.width = 10;
    table.height = 8;
    table.gridSize = 50;
    table.initialize();
    service = TestBed.inject(FunctionalPaintService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function grid() {
    return cellGridOf(table.width, table.height, table.gridSize, table.gridType);
  }

  it('reads the size and the grid of the table that is out', () => {
    const snapshot = service.snapshot()!;

    expect(snapshot.cols).toBe(10);
    expect(snapshot.rows).toBe(8);
    expect(snapshot.cellPx).toBe(50);
  });

  it('reads the cells the table is closed on', () => {
    const bits = new CellBits(80);
    bits.set(0);
    bits.set(12);
    ensureMoveBlockMapOn(table).write(grid(), bits);

    expect([...service.snapshot()!.blockedCells].sort()).toEqual(['0,0', '2,1']);
  });

  it('reads every wall that sits square on the grid, however it got there', () => {
    const square = Terrain.create('揃った壁', 1, 1, 1, '', '');
    square.location = { name: 'table', x: 3 * 50, y: 4 * 50 };
    table.appendChild(square);
    const byHand = Terrain.create('置いた壁', 3, 2, 4, '', '');
    byHand.location = { name: 'table', x: 1 * 50, y: 1 * 50 };
    table.appendChild(byHand);

    expect(service.snapshot()!.terrainBlocks.map(rectKey).sort()).toEqual(['1,1,3,2', '3,4,1,1']);
  });

  it('reads a wall that was turned, and remembers how it stands', () => {
    const turned = Terrain.create('回した壁', 2, 1, 2, '', '');
    turned.location = { name: 'table', x: 0, y: 0 };
    turned.rotate = 45;
    table.appendChild(turned);

    const block = service.snapshot()!.terrainBlocks[0];

    expect(rectKey(block)).toBe('0,0,2,1');
    expect(block.spec.placement).toEqual({ x: 0, y: 0, width: 2, depth: 1, rotate: 45 });
  });

  it('reads a wall standing between cells, and remembers where', () => {
    const askew = Terrain.create('ずれた壁', 1, 1, 1, '', '');
    askew.location = { name: 'table', x: 25, y: 0 };
    table.appendChild(askew);

    const block = service.snapshot()!.terrainBlocks[0];

    expect(rectKey(block)).toBe('0,0,1,1');
    expect(block.spec.placement?.x).toBe(25);
  });

  it('reads a door as a door', () => {
    const door = Terrain.create('扉', 1, 1, 2, '', '');
    door.location = { name: 'table', x: 0, y: 0 };
    door.doorStyle = 'swing';
    door.isDoorOpen = true;
    table.appendChild(door);

    const block = service.snapshot()!.terrainBlocks[0];

    expect(block.spec.doorStyle).toBe('swing');
    expect(block.spec.doorOpen).toBe(true);
    expect(block.spec.doorLocked).toBe(false);

    door.isDoorLocked = true;
    expect(service.snapshot()!.terrainBlocks[0].spec.doorLocked).toBe(true);
  });

  it('says nothing of a placement for a wall that sits square on its cells', () => {
    const square = Terrain.create('揃った壁', 2, 1, 2, '', '');
    square.location = { name: 'table', x: 2 * 50, y: 3 * 50 };
    table.appendChild(square);

    expect(service.snapshot()!.terrainBlocks[0].spec.placement).toBeNull();
  });

  it('reads every cover that sits square on the grid', () => {
    const square = GameTableMask.create('揃った覆い', 1, 1, 100);
    square.location = { name: 'table', x: 5 * 50, y: 6 * 50 };
    table.appendChild(square);
    const byHand = GameTableMask.create('置いた覆い', 4, 4, 100);
    byHand.location = { name: 'table', x: 0, y: 0 };
    table.appendChild(byHand);

    expect(service.snapshot()!.maskBlocks.map(rectKey).sort()).toEqual(['0,0,4,4', '5,6,1,1']);
  });

  describe('laying what was painted on the table', () => {
    function plan(over: Partial<FunctionPaintPlan> = {}): FunctionPaintPlan {
      return {
        blocked: [],
        terrain: { add: [], remove: [] },
        mask: { add: [], remove: [] },
        trigger: { add: [], remove: [] },
        moveCost: { add: [], remove: [] },
        ambience: { add: [], remove: [] },
        ...over,
      };
    }

    function wall(rect: CellRect, spec: Partial<TerrainPaintSpec> = {}): TerrainBlock {
      return { ...rect, spec: { ...DEFAULT_FUNCTION_SPEC.terrain, ...spec } };
    }

    function cover(rect: CellRect, spec: Partial<MaskPaintSpec> = {}): MaskBlock {
      return { ...rect, spec: { ...DEFAULT_FUNCTION_SPEC.mask, ...spec } };
    }

    const oneCell = { col: 0, row: 0, width: 1, height: 1 };

    function terrainOn(): Terrain[] {
      return table.children.filter((child): child is Terrain => child instanceof Terrain);
    }

    function masksOn(): GameTableMask[] {
      return table.children.filter((child): child is GameTableMask => child instanceof GameTableMask);
    }

    it('lays one wall across a whole block rather than one per cell', () => {
      service.apply(plan({ terrain: { add: [wall({ col: 1, row: 2, width: 4, height: 2 })], remove: [] } }));

      const laid = terrainOn();
      expect(laid).toHaveLength(1);
      expect(laid[0].width).toBe(4);
      expect(laid[0].depth).toBe(2);
      expect(laid[0].location.x).toBe(1 * 50);
      expect(laid[0].location.y).toBe(2 * 50);
    });

    it('writes the chunks of raised ground it is handed, reads them back, and leaves the ground alone when handed none', () => {
      const heights = new Int16Array(GROUND_CHUNK_SAMPLE_COUNT);
      heights[5] = 64;
      service.apply(plan({ ground: [{ cx: 0, cy: 0, heights, paint: null }] }));

      expect(service.snapshot()!.groundChunks!.map((chunk) => chunk.heights[5])).toEqual([64]);

      service.apply(plan());

      expect(
        groundFieldOn(table)!
          .readChunks()
          .map((chunk) => chunk.heights[5])
      ).toEqual([64]);
    });

    it('reads a table that keeps no ground as having none to bring in', () => {
      expect(service.snapshot()!.groundChunks).toEqual([]);
    });

    it('reads a laid block back as the block it is', () => {
      service.apply(plan({ terrain: { add: [wall({ col: 1, row: 2, width: 4, height: 2 })], remove: [] } }));

      expect(service.snapshot()!.terrainBlocks.map(rectKey)).toEqual(['1,2,4,2']);
    });

    it('still reads a block the master put out of sight, so laying the painting again does not bring it back', () => {
      service.apply(plan({ terrain: { add: [wall({ col: 1, row: 2, width: 4, height: 2 })], remove: [] } }));
      TestBed.inject(ConcealmentService).conceal(terrainOn()[0]);

      expect(terrainOn()).toHaveLength(0);
      expect(service.snapshot()!.terrainBlocks.map(rectKey)).toEqual(['1,2,4,2']);
    });

    it('takes away a block out of sight once the painting no longer holds it', () => {
      const stood = wall({ col: 1, row: 2, width: 4, height: 2 });
      service.apply(plan({ terrain: { add: [stood], remove: [] } }));
      const laid = terrainOn()[0];
      TestBed.inject(ConcealmentService).conceal(laid);

      service.apply(plan({ terrain: { add: [], remove: [stood] } }));

      expect(ObjectStore.instance.get(laid.identifier)).toBeNull();
    });

    it('pulls a block down only when the block itself is the one going', () => {
      const stood = wall({ col: 1, row: 2, width: 4, height: 2 });
      service.apply(plan({ terrain: { add: [stood], remove: [] } }));

      service.apply(plan({ terrain: { add: [], remove: [wall({ col: 1, row: 2, width: 1, height: 1 })] } }));
      expect(terrainOn()).toHaveLength(1);

      service.apply(plan({ terrain: { add: [], remove: [stood] } }));
      expect(terrainOn()).toHaveLength(0);
    });

    it('leaves what shares a footprint with the block that is going', () => {
      const ground = wall({ col: 1, row: 2, width: 2, height: 2 }, { name: '床', height: 0.1 });
      const above = wall({ col: 1, row: 2, width: 2, height: 2 }, { name: '壁', height: 3 });
      service.apply(plan({ terrain: { add: [ground, above], remove: [] } }));
      expect(terrainOn()).toHaveLength(2);

      service.apply(plan({ terrain: { add: [], remove: [above] } }));

      expect(terrainOn().map((terrain) => terrain.name)).toEqual(['床']);
    });

    it('fills a cover with the colour it was painted', () => {
      service.apply(plan({ mask: { add: [cover(oneCell, { color: '#3366ff' })], remove: [] } }));

      expect(masksOn()[0].bgcolor).toBe('#3366ff');
    });

    it('reads a cover back by the colour it is filled with, so applying it again keeps it', () => {
      service.apply(plan({ mask: { add: [cover(oneCell, { color: '#3366ff' })], remove: [] } }));

      const read = service.snapshot()!.maskBlocks[0];

      expect(read.spec.color).toBe('#3366ff');
    });

    it('lays a turned wall back exactly as it stood', () => {
      const turned = Terrain.create('回した壁', 2, 1, 2, '', '');
      turned.location = { name: 'table', x: 25, y: 75 };
      turned.rotate = 45;
      table.appendChild(turned);
      const read = service.snapshot()!.terrainBlocks[0];
      turned.destroy();

      service.apply(plan({ terrain: { add: [read], remove: [] } }));

      const laid = terrainOn()[0];
      expect(laid.rotate).toBe(45);
      expect(laid.location.x).toBe(25);
      expect(laid.location.y).toBe(75);
      expect(laid.width).toBe(2);
      expect(laid.depth).toBe(1);
    });

    it('lays a wall painted elsewhere in the same layer at the cell it was painted on', () => {
      // A turned wall carries its exact placement, and that placement is part of what tells one
      // painted layer from another, so every cell painted into its layer arrives carrying it.
      const turned = Terrain.create('回した壁', 1, 1, 2, '', '');
      turned.location = { name: 'table', x: 25, y: 75 };
      turned.rotate = 45;
      table.appendChild(turned);
      const read = service.snapshot()!.terrainBlocks[0];
      turned.destroy();

      service.apply(plan({ terrain: { add: [read, { ...read, col: 5, row: 4, width: 1, height: 1 }], remove: [] } }));

      const laid = terrainOn().sort((a, b) => a.location.x - b.location.x);
      expect(laid).toHaveLength(2);
      // The one it was read from stands exactly where it stood; the other on the cell painted.
      expect([laid[0].location.x, laid[0].location.y]).toEqual([25, 75]);
      expect([laid[1].location.x, laid[1].location.y]).toEqual([5 * 50, 4 * 50]);
      expect(laid[1].rotate).toBe(0);
    });

    it('lays a wall in the middle of its cell on a board of hexes, and reads it back there', () => {
      table.gridType = GridType.HEX_VERTICAL;

      service.apply(plan({ terrain: { add: [wall({ col: 0, row: 3, width: 1, height: 1 })], remove: [] } }));

      const middle = cellCentre({ x: 0, y: 3 }, { type: table.gridType, sizePx: table.gridSize });
      const laid = terrainOn()[0];
      expect(laid.location.x).toBeCloseTo(middle.x - table.gridSize / 2, 5);
      expect(laid.location.y).toBeCloseTo(middle.y - table.gridSize / 2, 5);
      expect(service.snapshot()!.terrainBlocks.map(rectKey)).toEqual(['0,3,1,1']);
    });

    it('lays the 3D objects a brush sets out drawn as their model, and finds them already there when laid again', () => {
      for (const gridType of [GridType.SQUARE, GridType.HEX_VERTICAL]) {
        for (const object of terrainOn()) object.destroy();
        table.gridType = gridType;
        const painted = ['1,1', '2,1', '3,2', '4,4', '5,5'];
        const scatter = { ...DEFAULT_FUNCTION_SPEC.object, density: 1, seed: 9 };
        const blocks = objectBlocksOf(painted, scatter, grid(), 'held-oak');

        service.apply(plan({ terrain: { add: blocks, remove: [] } }));

        const laid = terrainOn();
        expect(laid).toHaveLength(painted.length);
        expect(laid.map((object) => object.modelIdentifier)).toEqual(new Array(painted.length).fill('held-oak'));
        expect(blockChange(blocks, service.snapshot()!.terrainBlocks)).toEqual({ add: [], remove: [] });
      }
    });

    it('reads the model a wall is drawn as back with it, so laying it again keeps it', () => {
      service.apply(
        plan({
          terrain: { add: [wall(oneCell, { model: 'held-tree', modelScale: '1.5', modelTurn: '90' })], remove: [] },
        })
      );

      const [laid] = terrainOn();
      expect([laid.modelIdentifier, laid.modelScale, laid.modelTurn]).toEqual(['held-tree', '1.5', '90']);
      expect(service.snapshot()!.terrainBlocks[0].spec).toMatchObject({
        model: 'held-tree',
        modelScale: '1.5',
        modelTurn: '90',
      });
    });

    it('lays a door back as a door', () => {
      const door = Terrain.create('扉', 1, 1, 2, '', '');
      door.location = { name: 'table', x: 0, y: 0 };
      door.doorStyle = 'swing';
      door.doorMirrored = true;
      door.isDoorLocked = true;
      table.appendChild(door);
      const read = service.snapshot()!.terrainBlocks[0];
      door.destroy();

      service.apply(plan({ terrain: { add: [read], remove: [] } }));

      expect(terrainOn()[0].doorStyle).toBe('swing');
      expect(terrainOn()[0].doorMirrored).toBe(true);
      expect(terrainOn()[0].isDoorLocked).toBe(true);
    });

    it('lays a ramp back as a ramp, with its light still on it', () => {
      const ramp = Terrain.create('坂', 1, 1, 1, '', '');
      ramp.location = { name: 'table', x: 0, y: 0 };
      ramp.isSlope = true;
      ramp.slopeDirection = 2;
      ramp.lightEnabled = true;
      ramp.lightBrightRadius = 3;
      table.appendChild(ramp);
      const read = service.snapshot()!.terrainBlocks[0];
      ramp.destroy();

      service.apply(plan({ terrain: { add: [read], remove: [] } }));

      const laid = terrainOn()[0];
      expect(laid.isSlope).toBe(true);
      expect(laid.slopeDirection).toBe(2);
      expect(laid.lightEnabled).toBe(true);
      expect(laid.lightBrightRadius).toBe(3);
    });

    it('lays a block sloping to more than one side back with every side it had', () => {
      const hill = Terrain.create('丘', 2, 2, 2, '', '');
      hill.location = { name: 'table', x: 0, y: 0 };
      hill.slopeSides = ['n', 'e', 's', 'w'];
      table.appendChild(hill);
      const read = service.snapshot()!.terrainBlocks[0];
      hill.destroy();

      service.apply(plan({ terrain: { add: [read], remove: [] } }));

      expect(terrainOn()[0].slopeSides).toEqual(['n', 'e', 's', 'w']);
    });

    it('lays a ramp from a brush saved before a block could slope to more than one side', () => {
      const ramp = Terrain.create('坂', 1, 1, 1, '', '');
      ramp.location = { name: 'table', x: 0, y: 0 };
      ramp.isSlope = true;
      ramp.slopeDirection = 2;
      table.appendChild(ramp);
      const read = { ...service.snapshot()!.terrainBlocks[0], slopeSides: '' };
      ramp.destroy();

      service.apply(plan({ terrain: { add: [read], remove: [] } }));

      expect(terrainOn()[0].slopeSides).toEqual(['s']);
    });

    it('keeps the slope on for a brush that names no side at all', () => {
      const ramp = Terrain.create('坂', 1, 1, 1, '', '');
      ramp.location = { name: 'table', x: 0, y: 0 };
      ramp.isSlope = true;
      table.appendChild(ramp);
      const read = { ...service.snapshot()!.terrainBlocks[0], slopeSides: '', slopeDirection: 0 };
      ramp.destroy();

      service.apply(plan({ terrain: { add: [read], remove: [] } }));

      expect(terrainOn()[0].isSlope).toBe(true);
    });

    it('lays a mask across a whole block too', () => {
      service.apply(plan({ mask: { add: [cover({ col: 0, row: 0, width: 3, height: 2 })], remove: [] } }));

      expect(masksOn()[0].width).toBe(3);
      expect(masksOn()[0].height).toBe(2);
    });

    it('dresses a laid wall in every picture the brush carried', () => {
      service.apply(
        plan({
          terrain: {
            add: [
              wall(oneCell, {
                height: 3,
                mode: 2,
                tiledTexture: true,
                tileCellsWide: 2,
                tileCellsHigh: 3,
                showsGrid: true,
                images: { ...DEFAULT_FUNCTION_SPEC.terrain.images, wall: 'stone', floor: 'grass', north: 'mural' },
              }),
            ],
            remove: [],
          },
        })
      );

      const laid = terrainOn()[0];
      expect(laid.height).toBe(3);
      expect(laid.mode).toBe(2);
      expect(laid.isTiledTexture).toBe(true);
      expect([laid.tileCellsWide, laid.tileCellsHigh]).toEqual([2, 3]);
      expect(laid.isGrid).toBe(true);
      expect(laid.faceImageIdentifier('wall')).toBe('stone');
      expect(laid.faceImageIdentifier('floor')).toBe('grass');
      expect(laid.faceImageIdentifier('north')).toBe('mural');
      expect(laid.faceImageIdentifier('south')).toBe('');
    });

    it('leaves a wall the brush dressed in nothing as glass', () => {
      service.apply(plan({ terrain: { add: [wall(oneCell)], remove: [] } }));

      expect(terrainOn()[0].hasFaceImage).toBe(false);
    });

    it('holds a laid wall to what the brush said about sight and light', () => {
      service.apply(
        plan({ terrain: { add: [wall(oneCell, { blocksSight: false, blocksLight: false })], remove: [] } })
      );

      expect(terrainOn()[0].blocksSight).toBe(false);
      expect(terrainOn()[0].blocksLight).toBe(false);
    });

    it('gives a laid mask the colour and the strength the brush carried', () => {
      service.apply(plan({ mask: { add: [cover(oneCell, { color: '#abcdef', opacity: 0.25 })], remove: [] } }));

      expect(masksOn()[0].color).toBe('#abcdef');
      expect(masksOn()[0].opacity).toBeCloseTo(0.25, 5);
    });

    it('closes the table on the cells it was given, letting the rest open again', () => {
      service.apply(plan({ blocked: ['0,0', '2,1'] }));
      expect([...service.snapshot()!.blockedCells].sort()).toEqual(['0,0', '2,1']);

      service.apply(plan({ blocked: ['2,1'] }));

      expect(service.snapshot()!.blockedCells).toEqual(['2,1']);
    });

    it('lays dear ground with what it charges, and reads it back the same', () => {
      const dear = {
        col: 1,
        row: 2,
        width: 3,
        height: 1,
        spec: { blocks: false, halves: false, extraCost: 2, color: '#445566' },
      };

      service.apply(plan({ moveCost: { add: [dear], remove: [] } }));

      expect(service.snapshot()!.moveCostBlocks).toEqual([dear]);
    });

    it('leaves dear ground that was painted again exactly where it stood', () => {
      const dear = {
        col: 1,
        row: 2,
        width: 3,
        height: 1,
        spec: { blocks: false, halves: false, extraCost: 2, color: '#445566' },
      };
      service.apply(plan({ moveCost: { add: [dear], remove: [] } }));
      const laid = moveCostsOn(table)[0];

      service.apply(plan({ moveCost: { add: [], remove: [] } }));

      expect(moveCostsOn(table)[0]).toBe(laid);
    });

    it('takes dear ground away when the painting stops holding it', () => {
      const dear = {
        col: 1,
        row: 2,
        width: 3,
        height: 1,
        spec: { blocks: false, halves: false, extraCost: 2, color: '#445566' },
      };
      service.apply(plan({ moveCost: { add: [dear], remove: [] } }));

      service.apply(plan({ moveCost: { add: [], remove: [dear] } }));

      expect(moveCostsOn(table)).toEqual([]);
    });

    it('lays a look over the ground, and reads it back where it stood', () => {
      const look = {
        col: 2,
        row: 3,
        width: 4,
        height: 2,
        spec: {
          kind: 'lava',
          color: '',
          density: 0.6,
          blocksSight: false,
          surfaceHeight: 0.5,
          turbidity: 0.15,
          dirt: 0,
          leaves: 0,
          flowSpeed: 0,
          flowDirection: 0,
          ice: 0,
        },
      };

      service.apply(plan({ ambience: { add: [look], remove: [] } }));

      expect(service.snapshot()!.ambienceBlocks).toEqual([look]);
    });

    it('leaves a look that was laid again exactly where it stood', () => {
      const look = {
        col: 2,
        row: 3,
        width: 4,
        height: 2,
        spec: {
          kind: 'lava',
          color: '',
          density: 0.6,
          blocksSight: false,
          surfaceHeight: 0.5,
          turbidity: 0.15,
          dirt: 0,
          leaves: 0,
          flowSpeed: 0,
          flowDirection: 0,
          ice: 0,
        },
      };
      service.apply(plan({ ambience: { add: [look], remove: [] } }));
      const laid = table.ambiences[0];

      service.apply(plan({ ambience: { add: [], remove: [] } }));

      expect(table.ambiences[0]).toBe(laid);
    });

    it('stands water as deep and flowing as it was painted, and leaves it be when painted again the same', () => {
      const pond = {
        col: 2,
        row: 3,
        width: 4,
        height: 2,
        spec: {
          kind: 'water',
          color: '#5f6b4a',
          density: 0.6,
          blocksSight: false,
          surfaceHeight: 1.5,
          turbidity: 0.7,
          dirt: 0.8,
          leaves: 0.6,
          flowSpeed: 0.5,
          flowDirection: 135,
          ice: 0.8,
        },
      };
      service.apply(plan({ ambience: { add: [pond], remove: [] } }));
      const laid = table.ambiences[0];

      expect(laid.surface).toBe(1.5);
      expect(laid.murk).toBe(0.7);
      expect(laid.dirt).toBe(0.8);
      expect(laid.leaves).toBe(0.6);
      expect(laid.flow).toBe(0.5);
      expect(laid.flowHeading).toBe(135);
      expect(laid.ice).toBe(0.8);
      expect(laid.ambienceColor).toBe('#5f6b4a');
      expect(service.snapshot()!.ambienceBlocks).toEqual([pond]);
    });

    it('lays a look in the middle of its cell on a board of hexes, and reads it back there', () => {
      table.gridType = GridType.HEX_VERTICAL;
      const look = {
        col: 0,
        row: 3,
        width: 1,
        height: 1,
        spec: {
          kind: 'lava',
          color: '',
          density: 0.6,
          blocksSight: false,
          surfaceHeight: 0.5,
          turbidity: 0.15,
          dirt: 0,
          leaves: 0,
          flowSpeed: 0,
          flowDirection: 0,
          ice: 0,
        },
      };

      service.apply(plan({ ambience: { add: [look], remove: [] } }));

      const middle = cellCentre({ x: 0, y: 3 }, { type: table.gridType, sizePx: table.gridSize });
      const laid = table.ambiences[0];
      expect(laid.location.x).toBeCloseTo(middle.x - table.gridSize / 2, 5);
      expect(laid.location.y).toBeCloseTo(middle.y - table.gridSize / 2, 5);
      // Read back where it was laid, or the same painting would lay a second one every time.
      expect(service.snapshot()!.ambienceBlocks.map(rectKey)).toEqual(['0,3,1,1']);
    });

    it('leaves a look somebody put on the table by hand where they put it', () => {
      const byHand = TableAmbience.create('毒沼', 'swamp', 2, 2);
      byHand.location = { name: 'table', x: 0, y: 0 };
      table.appendChild(byHand);
      const look = {
        col: 2,
        row: 3,
        width: 4,
        height: 2,
        spec: {
          kind: 'lava',
          color: '',
          density: 0.6,
          blocksSight: false,
          surfaceHeight: 0.5,
          turbidity: 0.15,
          dirt: 0,
          leaves: 0,
          flowSpeed: 0,
          flowDirection: 0,
          ice: 0,
        },
      };

      service.apply(plan({ ambience: { add: [look], remove: [] } }));

      // The brush is in charge of what it laid, which it lays nameless. A named look is
      // somebody else's - the table's own menu, the map generator - and stays put.
      expect(table.ambiences).toContain(byHand);
      expect(service.snapshot()!.ambienceBlocks).toEqual([look]);
    });

    it('takes a look away when the painting stops holding it', () => {
      const look = {
        col: 2,
        row: 3,
        width: 4,
        height: 2,
        spec: {
          kind: 'lava',
          color: '',
          density: 0.6,
          blocksSight: false,
          surfaceHeight: 0.5,
          turbidity: 0.15,
          dirt: 0,
          leaves: 0,
          flowSpeed: 0,
          flowDirection: 0,
          ice: 0,
        },
      };
      service.apply(plan({ ambience: { add: [look], remove: [] } }));

      service.apply(plan({ ambience: { add: [], remove: [look] } }));

      expect(table.ambiences).toEqual([]);
    });

    it('will not lay anything with no table out', () => {
      table.gridSize = 0;

      expect(service.apply(plan({ terrain: { add: [wall(oneCell)], remove: [] } }))).toBeNull();
    });
  });

  describe('reading a block in and laying it back down', () => {
    function planWith(over: Partial<FunctionPaintPlan> = {}): FunctionPaintPlan {
      return {
        blocked: [],
        terrain: { add: [], remove: [] },
        mask: { add: [], remove: [] },
        trigger: { add: [], remove: [] },
        moveCost: { add: [], remove: [] },
        ambience: { add: [], remove: [] },
        ...over,
      };
    }

    it('keeps the height a wall was built at, where gravity cannot rub it out', () => {
      const before = Terrain.create('梁', 2, 1, 1, 'wood', 'wood');
      before.location = { name: 'table', x: 0, y: 0 };
      before.altitude = 3;
      table.appendChild(before);

      const read = service.snapshot()!.terrainBlocks[0];
      before.destroy();
      service.apply(planWith({ terrain: { add: [read], remove: [] } }));

      const after = table.children.filter((child): child is Terrain => child instanceof Terrain)[0];
      expect(after.altitude).toBe(3);
      expect(after.posZ).toBe(0);
    });

    it('keeps the look of the walls of a place, those side by side in the same look too', () => {
      for (const [x, look] of [
        [0, 'window'],
        [50, 'window'],
        [100, 'grate'],
      ] as const) {
        const wall = Terrain.create('壁', 1, 1, 2, '', '');
        wall.location = { name: 'table', x, y: 0 };
        wall.modelIdentifier = 'kit';
        wall.modelLook = '{"finish":"steel"}';
        wall.wallLook = look;
        table.appendChild(wall);
      }

      const snapshot = service.snapshot()!;
      service.apply(planFunctionPaint(sceneFromTable(snapshot), snapshot)!);

      const looks = table.children
        .filter((child): child is Terrain => child instanceof Terrain)
        .sort((a, b) => a.location.x - b.location.x)
        .map((wall) => [wall.width, wall.wallLook, wall.modelLook]);
      expect(looks).toEqual([
        [1, 'window', '{"finish":"steel"}'],
        [1, 'window', '{"finish":"steel"}'],
        [1, 'grate', '{"finish":"steel"}'],
      ]);
    });

    it('returns a wall with everything it had', () => {
      const before = Terrain.create('石の壁', 2, 3, 4, 'granite', 'moss');
      before.location = { name: 'table', x: 25, y: 75 };
      before.rotate = 30;
      before.posZ = 12;
      before.isAltitudeIndicate = true;
      before.mode = 2;
      before.isLocked = true;
      before.isTiledTexture = true;
      before.tileCellsWide = 3;
      before.tileCellsHigh = 2;
      before.passage = 'shut';
      before.isGrid = true;
      before.isDropShadow = false;
      before.isSurfaceShading = false;
      before.blocksSight = false;
      before.blocksLight = false;
      before.doorStyle = 'slide';
      before.isDoorOpen = true;
      before.doorMirrored = true;
      before.isSlope = true;
      before.slopeDirection = 3;
      before.lightEnabled = true;
      before.lightPreset = 'torch';
      before.lightBrightRadius = 5;
      before.lightDimRadius = 9;
      before.lightColor = '#ff8800';
      before.lightAngle = 120;
      before.lightDirection = 45;
      before.lightPitch = 10;
      before.lightAnimation = 'flicker';
      before.setFaceImage('imageIdentifier', 'thumb');
      for (const face of ['top', 'bottom', 'north', 'south', 'east', 'west'] as const) {
        before.setFaceImage(face, `face-${face}`);
      }
      table.appendChild(before);

      const read = service.snapshot()!.terrainBlocks[0];
      before.destroy();
      service.apply(planWith({ terrain: { add: [read], remove: [] } }));

      const after = table.children.filter((child): child is Terrain => child instanceof Terrain)[0];
      expect(after.name).toBe('石の壁');
      expect(after.location).toMatchObject({ x: 25, y: 75 });
      expect([after.width, after.depth, after.height]).toEqual([2, 3, 4]);
      expect([after.rotate, after.isAltitudeIndicate]).toEqual([30, true]);
      expect(after.altitude * table.gridSize + after.posZ).toBe(12);
      expect([after.mode, after.isLocked, after.isTiledTexture, after.isGrid]).toEqual([2, true, true, true]);
      expect([after.tileCellsWide, after.tileCellsHigh]).toEqual([3, 2]);
      expect(after.passage).toBe('shut');
      expect([after.isDropShadow, after.isSurfaceShading]).toEqual([false, false]);
      expect([after.blocksSight, after.blocksLight]).toEqual([false, false]);
      expect([after.doorStyle, after.isDoorOpen, after.doorMirrored]).toEqual(['slide', true, true]);
      expect([after.isSlope, after.slopeDirection]).toEqual([true, 3]);
      expect(after.lightSpec).toMatchObject({
        enabled: true,
        preset: 'torch',
        brightRadius: 5,
        dimRadius: 9,
        color: '#ff8800',
        angle: 120,
        pitch: 10,
        animation: 'flicker',
      });
      expect(after.faceImageIdentifier('imageIdentifier')).toBe('thumb');
      expect(after.faceImageIdentifier('wall')).toBe('granite');
      expect(after.faceImageIdentifier('floor')).toBe('moss');
      for (const face of ['top', 'bottom', 'north', 'south', 'east', 'west'] as const) {
        expect(after.faceImageIdentifier(face)).toBe(`face-${face}`);
      }
    });

    it('returns a cover with its scratches still on it', () => {
      const before = GameTableMask.create('覆い', 3, 2, 100);
      before.location = { name: 'table', x: 2 * 50, y: 1 * 50 };
      before.posZ = 4;
      before.isLock = true;
      before.dispLockMark = false;
      before.owner = 'someone';
      before.scratchedGrids = '1:2,3:4';
      before.scratchingGrids = '5:6';
      before.isPreview = true;
      table.appendChild(before);

      const read = service.snapshot()!.maskBlocks[0];
      before.destroy();
      service.apply(planWith({ mask: { add: [read], remove: [] } }));

      const after = table.children.filter((child): child is GameTableMask => child instanceof GameTableMask)[0];
      expect(after.name).toBe('覆い');
      expect([after.width, after.height]).toEqual([3, 2]);
      expect(after.posZ).toBe(4);
      expect([after.isLock, after.dispLockMark, after.isPreview]).toEqual([true, false, true]);
      expect(after.owner).toBe('someone');
      expect(after.scratchedGrids).toBe('1:2,3:4');
      expect(after.scratchingGrids).toBe('5:6');
    });
  });

  describe('laying the things set down on a map one by one', () => {
    function terrains(): Terrain[] {
      return table.children.filter((child): child is Terrain => child instanceof Terrain);
    }

    /** The map the table is read as with every block a thing of its own. */
    function readThings(): MapScene {
      const snapshot = service.snapshot()!;
      let count = 0;
      const read = thingsOfBlocks(snapshot.terrainBlocks, grid(), () => `t${++count}`);
      return { ...createScene(snapshot.cols, snapshot.rows, snapshot.cellPx, snapshot.gridType), ...read };
    }

    /** Lays a map on the table, and answers the map as it knows its blocks afterwards. */
    function lay(scene: MapScene): MapScene {
      const laying = planFunctionPaint(scene, service.snapshot()!)!;
      const made = service.apply(laying)!;
      return { ...scene, laid: laidByPlan(scene.things ?? [], scene.laid ?? {}, laying.things!, made) };
    }

    it('moves a block where it is, with what is written on it, what is in it and how high it rests', () => {
      const chest = Terrain.create('宝箱', 1, 1, 1, 'wood', 'wood');
      chest.location = { name: 'table', x: 50, y: 50 };
      chest.altitude = 1;
      chest.posZ = 12;
      chest.wallLook = 'window';
      table.appendChild(chest);
      const inside = DataElement.create('中身', '金貨', {});
      chest.appendChild(inside);
      const scene = readThings();

      const things = scene.things!.map((thing) => ({
        ...thing,
        x: 7.5,
        turn: 90,
        look: { ...thing.look, name: '箱' },
      }));
      lay({ ...scene, things });

      expect(terrains()).toEqual([chest]);
      expect(chest.children).toContain(inside);
      expect([chest.location.x, chest.location.y, chest.rotate, chest.name]).toEqual([350, 50, 90, '箱']);
      expect([chest.altitude, chest.posZ, chest.wallLook]).toEqual([1, 12, 'window']);
    });

    it('takes a picture off a face, and gives a new height over the floor in place of where it rested', () => {
      const wall = Terrain.create('壁', 1, 1, 2, 'stone', 'moss');
      wall.location = { name: 'table', x: 0, y: 0 };
      wall.setFaceImage('north', 'poster');
      wall.posZ = 30;
      table.appendChild(wall);
      const scene = readThings();
      const [thing] = scene.things!;

      const look = { ...thing.look, height: 3, images: { ...thing.look.images, north: '' } };
      lay({ ...scene, things: [{ ...thing, lift: 2, width: 2, look }] });

      expect([wall.faceImageIdentifier('north'), wall.faceImageIdentifier('wall')]).toEqual(['', 'stone']);
      expect([wall.width, wall.height, wall.altitude, wall.posZ]).toEqual([2, 3, 2, 0]);
    });

    it('keeps a block put on a wall of the table on it, and a block out of sight out of sight', () => {
      const sign = Terrain.create('看板', 1, 1, 1, 'wood', 'wood');
      sign.location = { name: 'table', x: 100, y: 0, surface: 'north-wall' };
      table.appendChild(sign);
      const hidden = Terrain.create('隠し', 1, 1, 1, 'wood', 'wood');
      hidden.location = { name: 'table', x: 200, y: 200 };
      table.appendChild(hidden);
      TestBed.inject(ConcealmentService).conceal(hidden);
      const parent = hidden.parent;
      const scene = readThings();

      lay({ ...scene, things: scene.things!.map((thing) => ({ ...thing, x: thing.x + 1 })) });

      expect([sign.location.surface, sign.location.x]).toEqual(['north-wall', 150]);
      expect([hidden.parent, hidden.location.x]).toEqual([parent, 250]);
    });

    it('builds what is set down, takes away what is not there any more, and does nothing laid again', () => {
      const old = Terrain.create('古い壁', 1, 1, 1, 'stone', 'stone');
      old.location = { name: 'table', x: 0, y: 0 };
      table.appendChild(old);
      const scene = readThings();
      const added = { ...scene.things![0], id: 'new', x: 5.5, look: { ...scene.things![0].look, name: '新しい壁' } };

      const laid = lay({ ...scene, things: [added] });

      expect(terrains().map((terrain) => [terrain.name, terrain.location.x])).toEqual([['新しい壁', 250]]);
      expect(planFunctionPaint(laid, service.snapshot()!)!.things).toEqual({
        add: [],
        change: [],
        found: [],
        remove: [],
      });
    });
  });

  it('reads nothing at all from a table with no size', () => {
    table.gridSize = 0;

    expect(service.snapshot()).toBeNull();
  });

  it.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
    'lays water and looks painted over the ground and reads them again as they were painted, on a grid of kind %s',
    (gridType) => {
      table.gridType = gridType;
      const layer = (kind: string, keys: string[]) => ({
        ...{ id: kind, kind: 'function', name: kind, visible: true, locked: false, opacity: 1, role: 'ambience' },
        cells: Object.fromEntries(keys.map((key) => [key, true])),
        spec: { ...DEFAULT_FUNCTION_SPEC, ambience: { ...DEFAULT_FUNCTION_SPEC.ambience, kind, color: '#112233' } },
      });
      const circle = [2, 3, 4].flatMap((row) => [2, 3, 4].map((col) => `${col},${row}`));
      const scene = {
        ...createScene(10, 8, 50, gridType),
        layers: [layer('circle', circle), layer('water', ['6,1', '6,2', '7,2'])],
      } as MapScene;

      service.apply(planFunctionPaint(scene, service.snapshot()!)!);
      expect(table.ambiences.filter(({ kind }) => kind === 'circle').map(({ width }) => width)).toEqual([3]);

      expect(planFunctionPaint(scene, service.snapshot()!)!.ambience).toEqual({ add: [], remove: [] });
      const read = sceneFromTable(service.snapshot()!);
      const looks = read.layers.filter((one) => one.kind === 'function' && one.role === 'ambience');
      expect(looks.map((one) => Object.keys((one as FunctionLayer).cells).sort())).toEqual([
        circle.sort(),
        ['6,1', '6,2', '7,2'],
      ]);
      expect(planFunctionPaint(read, service.snapshot()!)!.ambience).toEqual({ add: [], remove: [] });

      service.apply(planFunctionPaint({ ...read, layers: [], paintedRoles: ['ambience'] }, service.snapshot()!)!);
      expect(table.ambiences).toEqual([]);
    }
  );

  it('leaves water another laid where it is, though the map has water of its own', () => {
    const pond = TableAmbience.create('池', 'water', 2, 2);
    pond.location = { name: 'table', x: 0, y: 0 };
    table.appendChild(pond);
    const scene = { ...createScene(10, 8, 50), paintedRoles: ['ambience'] } as MapScene;
    service.apply(planFunctionPaint(scene, service.snapshot()!)!);
    expect(table.ambiences).toEqual([pond]);
    expect(sceneFromTable(service.snapshot()!).layers.some(({ kind }) => kind === 'function')).toBe(false);
  });
});

describe('blockedCellKeysOn()', () => {
  it('answers with nothing for a table that was never closed anywhere', () => {
    const table = new GameTable();
    table.width = 4;
    table.height = 4;
    table.gridSize = 50;
    table.initialize();

    expect(blockedCellKeysOn(table, cellGridOf(4, 4, 50, table.gridType))).toEqual([]);

    table.destroy();
  });
});
