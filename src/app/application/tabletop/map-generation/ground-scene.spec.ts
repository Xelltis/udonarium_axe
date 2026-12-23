import { buildGroundScene } from '@axe/application/tabletop/map-generation/ground-scene';
import { cellOriginOffset } from '@axe/domain/map-editor/grid-cells';
import { cellKey, CellLayer, type ShapeLayer } from '@axe/domain/map-editor/scene';
import { IMAGE_TEXTURE_PREFIX } from '@axe/domain/map-editor/textures';
import { DungeonAtmosphereId } from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';
import { planDungeon } from '@axe/domain/tabletop/dungeon/dungeon-generator';
import { GridType } from '@axe/domain/tabletop/game-table';

const stone = { kind: 'texture' as const, id: 'stone_paving_big' };
const lava = { kind: 'texture' as const, id: 'lava' };

function scene(atmosphere: DungeonAtmosphereId = 'stoneDungeon') {
  const plan = planDungeon({ atmosphere, roomCount: 8, seed: 7 });
  return {
    plan,
    built: buildGroundScene(plan.layout, plan.blocks.paint, { floor: stone, hazard: lava }, 50),
  };
}

describe('buildGroundScene()', () => {
  it('covers the board a cell at a time, on squares', () => {
    const { plan, built } = scene();

    expect(built.cols).toBe(plan.layout.width);
    expect(built.rows).toBe(plan.layout.height);
    expect(built.cellPx).toBe(50);
    expect(built.gridType).toBe(GridType.SQUARE);
    expect(built.gridVisible).toBe(false);
  });

  it('paints every cell of every patch and nothing else', () => {
    const { plan, built } = scene();
    const layer = built.layers[0] as CellLayer;
    const cells = plan.blocks.paint.reduce((total, patch) => total + patch.rect.w * patch.rect.h, 0);

    expect(built.layers.length).toBe(1);
    expect(Object.keys(layer.cells).length).toBe(cells);
    for (const patch of plan.blocks.paint) {
      expect(layer.cells[cellKey(patch.rect.x, patch.rect.y)]).toBeDefined();
    }
  });

  it('gives the ground the chosen texture and the hazard its own', () => {
    const { plan, built } = scene('lavaCavern');
    const layer = built.layers[0] as CellLayer;
    const hazard = plan.blocks.paint.find((patch) => patch.kind === 'hazard');
    const floor = plan.blocks.paint.find((patch) => patch.kind === 'floor');

    expect(hazard).toBeDefined();
    expect(layer.cells[cellKey(floor!.rect.x, floor!.rect.y)]).toEqual({
      type: 'texture',
      textureId: 'stone_paving_big',
      scale: 1,
      rotation: 0,
    });
    expect(layer.cells[cellKey(hazard!.rect.x, hazard!.rect.y)]).toMatchObject({ textureId: 'lava' });
  });

  it('points a picture from the library at the image it came from', () => {
    const plan = planDungeon({ atmosphere: 'stoneDungeon', roomCount: 3, seed: 1 });
    const material = { kind: 'library' as const, identifier: 'some-hash' };
    const built = buildGroundScene(plan.layout, plan.blocks.paint, { floor: material, hazard: material }, 50);
    const layer = built.layers[0] as CellLayer;
    const first = plan.blocks.paint[0];

    expect(layer.cells[cellKey(first.rect.x, first.rect.y)]).toMatchObject({
      textureId: IMAGE_TEXTURE_PREFIX + 'some-hash',
    });
  });

  it('darkens the floor round where thin walls stand, and blackens all that lies past them', () => {
    const past = [{ x: 0, y: 0, w: 0.5, h: 4 }];
    const feet = [{ x: 0.5, y: 0.25, w: 4, h: 0.5 }];
    const built = buildGroundScene({ width: 5, height: 4 }, [], { floor: stone, hazard: stone }, 50, GridType.SQUARE, {
      past,
      feet,
    });
    const shapes = built.layers.slice(1) as ShapeLayer[];
    const shaded = shapes.filter((layer) => layer.items.every((item) => item.shadow));
    const plain = shapes.filter((layer) => layer.items.every((item) => !item.shadow));

    expect(built.background).toBe('#000000');
    expect(shaded.length).toBeGreaterThanOrEqual(1);
    for (const layer of shaded) expect(layer.items.map((item) => item.points)).toEqual([[25, 12.5, 200, 25]]);
    expect(plain.map((layer) => layer.items.map((item) => item.points))).toEqual([[[0, 0, 25, 200]]]);
    expect(built.layers.at(-1)).toBe(plain[0]);
  });

  it('lays what is given by its corners as that shape, on hexes from where their first cell begins', () => {
    const corners = [
      { x: 0, y: 0 },
      { x: 1, y: 0.5 },
      { x: 0, y: 1 },
    ];
    const build = (gridType: GridType) =>
      (
        buildGroundScene({ width: 5, height: 4 }, [], { floor: stone, hazard: stone }, 50, gridType, {
          past: [{ corners }],
          feet: [],
        }).layers.at(-1) as ShapeLayer
      ).items[0];
    const offset = cellOriginOffset(GridType.HEX_VERTICAL, 50);

    expect(build(GridType.SQUARE)).toMatchObject({ shape: 'polygon', points: [0, 0, 50, 25, 0, 50] });
    expect(offset.x).toBeGreaterThan(0);
    expect(build(GridType.HEX_VERTICAL).points).toEqual(
      [0, 0, 50, 25, 0, 50].map((value, at) => value + (at % 2 === 0 ? offset.x : offset.y))
    );
  });

  it('lays what tints the ground on its cells over the floor and under the dark of the walls, a colour to a layer', () => {
    const snow = { color: '#ffffff', opacity: 0.6 };
    const side = { color: '#2f6fe0', opacity: 0.45 };
    const built = buildGroundScene(
      { width: 5, height: 4 },
      [{ kind: 'floor', rect: { x: 0, y: 0, w: 5, h: 4 } }],
      { floor: stone, hazard: stone },
      50,
      GridType.HEX_VERTICAL,
      { past: [{ x: 0, y: 0, w: 0.5, h: 4 }], feet: [] },
      [
        { rect: { x: 0, y: 0, w: 2, h: 1 }, ...snow },
        { rect: { x: 3, y: 2, w: 1, h: 2 }, ...snow },
        { rect: { x: 1, y: 0, w: 1, h: 2 }, ...side },
        { rect: { x: 4, y: 3, w: 1, h: 1 }, ...side, opacity: 0.2 },
      ]
    );
    const tints = built.layers.filter((layer) => layer.name === 'tint') as CellLayer[];

    expect(built.layers.indexOf(tints[0])).toBe(1);
    expect(built.layers.findIndex((layer) => layer.kind === 'shape')).toBe(1 + tints.length);
    expect(tints.map(({ opacity, cells }) => [opacity, Object.keys(cells).sort()])).toEqual([
      [0.6, [cellKey(0, 0), cellKey(1, 0), cellKey(3, 2), cellKey(3, 3)].sort()],
      [0.45, [cellKey(1, 0), cellKey(1, 1)].sort()],
      [0.2, [cellKey(4, 3)]],
    ]);
    expect(tints[1].cells[cellKey(1, 0)]).toEqual({ type: 'solid', color: '#2f6fe0' });
  });

  it('leaves the ground as painted under walls as thick as their cells', () => {
    expect(scene().built.background).not.toBe('#000000');
    expect(scene().built.layers).toHaveLength(1);
  });
});
