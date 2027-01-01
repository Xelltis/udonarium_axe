import { asPlayersSee, drawnOut, seenOver, thingsOfMap } from '@axe/domain/map-editor/flat-map';
import type { FunctionLayer } from '@axe/domain/map-editor/scene';
import { createScene } from '@axe/domain/map-editor/scene';
import { sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import { GridType } from '@axe/domain/tabletop/game-table';
import { groundRasterOver, paintedRaster } from '@axe/domain/tabletop/ground/ground-raster';
import type { MapAmbience, MapBlock, MapBlocks } from '@axe/domain/tabletop/map-blocks';
import { DoorStyle } from '@axe/domain/tabletop/terrain';

const PICTURES = {
  wall: { side: 'wall-side', top: 'wall-top' },
  door: (prop: string) => `picture of ${prop}`,
  material: () => 'of its own',
};

const block = (given: Partial<MapBlock>): MapBlock => ({
  kind: 'wall',
  rect: { x: 2, y: 3, w: 1, h: 1 },
  blocksSight: true,
  locked: false,
  rooms: [],
  ...given,
});

const drawn = (blocks: MapBlock[], gridType = GridType.SQUARE) => thingsOfMap(blocks, gridType, 2, PICTURES);

describe('a generated map as things to be drawn from straight above', () => {
  it('stands each block by its middle, as large as the table would have it', () => {
    const [wall, door, tree] = drawn([
      block({ rect: { x: 2, y: 3, w: 4, h: 1 } }),
      block({ kind: 'door', across: 'x' }),
      block({ kind: 'prop', footprint: { w: 0.4, d: 0.5 }, rotate: 12, altitude: 1 }),
    ]);

    expect(wall).toMatchObject({ x: 4, y: 3.5, width: 4, depth: 1, turn: 0, lift: 0 });
    expect(door).toMatchObject({ x: 2.5, y: 3.5, width: 0.25, depth: 1 });
    expect(tree).toMatchObject({ x: 2.5, y: 3.5, width: 0.4, depth: 0.5, turn: 12, lift: 1 });
  });

  it('draws a door that is hidden as the very wall it is hidden in', () => {
    const [wall, hidden, door] = drawn([
      block({ model: 'wall_stone' }),
      block({ kind: 'door', across: 'x', disguised: true, model: 'wall_stone', look: 'secret' }),
      block({ kind: 'door', across: 'x', prop: 'door_steel' }),
    ]);

    expect({ ...hidden, id: wall.id }).toEqual(wall);
    expect(door.look).toMatchObject({ doorStyle: DoorStyle.SWING, images: { wall: 'picture of door_steel' } });
  });

  it('wears the pictures of its own where it has any, and those of the walls where it has none', () => {
    const [own, plain] = drawn([
      block({ kind: 'prop', skin: { side: { kind: 'texture', id: 'a' }, top: { kind: 'texture', id: 'b' } } }),
      block({ kind: 'prop' }),
    ]);

    expect(own.look.images).toMatchObject({ wall: 'of its own', floor: 'of its own' });
    expect(plain.look.images).toMatchObject({ wall: 'wall-side', floor: 'wall-top' });
  });

  it('stands a block on the cell of a board of hexes the table would stand it on', () => {
    const [even] = drawn([block({ rect: { x: 2, y: 2, w: 1, h: 1 } })], GridType.HEX_VERTICAL);
    const [odd] = drawn([block({ rect: { x: 3, y: 2, w: 1, h: 1 } })], GridType.HEX_VERTICAL);

    expect(odd.y).not.toBeCloseTo(even.y);
  });

  it('shows whoever plays a hidden door of the editor as a wall, and the rest as it is', () => {
    const [wall, hidden] = drawn([block({}), block({})]);
    const secret = {
      ...hidden,
      look: { ...hidden.look, wallLook: 'secret', doorStyle: DoorStyle.SLIDE, blocksClimb: false },
    };

    const seen = asPlayersSee([wall, secret]);

    expect(seen[0]).toBe(wall);
    expect(seen[1].look).toEqual(wall.look);
  });
});

describe('what a generated map drawn flat wears besides what stands on it', () => {
  const water = { surface: 0.75, color: '#46584a', turbidity: 0.65, dirt: 0.3, leaves: 0, ice: 0 };
  const channel: MapAmbience = { rect: { x: 2, y: 3, w: 2, h: 1 }, kind: 'water', density: 1, name: '', water };
  const mist: MapAmbience = { rect: { x: 0, y: 0, w: 1, h: 1 }, kind: 'miasma', density: 1, name: '' };

  it('is its water, which is not laid on the table as well, and not what hangs in the air, which is', () => {
    const blocks = { blocks: [block({})], ambiences: [channel, mist] } as unknown as MapBlocks;

    const [layer] = seenOver(null, blocks.ambiences) as FunctionLayer[];
    expect(Object.keys(layer.cells)).toEqual(['2,3', '3,3']);
    expect(layer.spec.ambience).toMatchObject({ kind: 'water', color: '#46584a', turbidity: 0.65 });
    expect(seenOver(null, blocks.ambiences)).toHaveLength(1);
    expect(drawnOut(blocks)).toMatchObject({ blocks: [], ambiences: [mist] });
  });

  it('is its ground as it rises and as it is painted', () => {
    const raised = groundRasterOver({ width: 8, height: 6 }, GridType.SQUARE, (x) => (x > 4 ? 2 : 0));
    const layers = seenOver(
      paintedRaster(raised, () => [255, 0, 0, 0]),
      []
    );
    const ground = sceneGroundOf({ ...createScene(8, 6, 50), layers });

    expect([ground.heightAt(1, 3), ground.heightAt(6, 3)]).toEqual([0, 2]);
    expect(layers).toHaveLength(1);
    expect(Object.keys((layers[0] as unknown as { paint: object }).paint).length).toBeGreaterThan(0);
  });
});
