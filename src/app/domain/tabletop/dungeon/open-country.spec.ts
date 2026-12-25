import { DUNGEON_ATMOSPHERES } from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';
import { planDungeon } from '@axe/domain/tabletop/dungeon/dungeon-generator';
import { cellAt, DungeonCell } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { GROUND_PAINT_LAYERS } from '@axe/domain/tabletop/ground/ground-chunk-data';

const GRIDS = [GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL];
const { margin, floor } = DUNGEON_ATMOSPHERES.ruins.about!;

describe('the country about a place under the open sky', () => {
  it('goes as far past its walls on every side, an even number of cells, with its rooms and its way in moved along', () => {
    expect(margin % 2).toBe(0);
    for (const gridType of GRIDS) {
      const { layout } = planDungeon({ atmosphere: 'ruins', roomCount: 8, seed: 7, gridType });

      for (let x = 0; x < layout.width; x++) {
        for (let y = 0; y < margin; y++) expect(cellAt(layout, x, y)).toBe(DungeonCell.Rock);
      }
      expect(cellAt(layout, layout.entrance.x, layout.entrance.y)).not.toBe(DungeonCell.Rock);
      expect(layout.mouth).toEqual(layout.entrance);
      for (const { x, y } of layout.doors) expect(cellAt(layout, x, y)).toBe(DungeonCell.Door);
    }
  });

  it('is floored and painted as turf, the floor of the place left bare of paint', () => {
    const { layout, blocks } = planDungeon({ atmosphere: 'ruins', roomCount: 8, seed: 7 });
    const { paint, columns } = layout.relief!;
    const wornAt = (x: number, y: number) => {
      const at = ((y * 2 + 1) * columns + x * 2 + 1) * GROUND_PAINT_LAYERS.length;
      return paint!.subarray(at, at + GROUND_PAINT_LAYERS.length).reduce((sum, share) => sum + share, 0);
    };

    expect(layout.relief!.heights.every((height) => height === 0)).toBe(true);
    expect(blocks.paint.some(({ material }) => material?.kind === 'texture' && material.id === floor)).toBe(true);
    for (let y = 0; y < layout.height; y++) {
      for (let x = 0; x < layout.width; x++) {
        if (layout.outside![y * layout.width + x]) expect(wornAt(x, y)).toBeGreaterThan(0);
        else if (cellAt(layout, x, y) !== DungeonCell.Rock) expect(wornAt(x, y)).toBe(0);
      }
    }
  });

  it('has trees standing in it and none within the walls or against them, as models or as blocks', () => {
    for (const models of [true, false]) {
      const { layout, blocks } = planDungeon(
        { atmosphere: 'ruins', roomCount: 8, seed: 7 },
        { placeDoors: true, placeStairs: true, models }
      );
      const trees = blocks.blocks.filter(({ thing }) => thing === 'tree');

      expect(trees.length).toBeGreaterThan(3);
      expect(trees.every(({ model }) => (model !== undefined) === models)).toBe(true);
      for (const { rect } of trees) {
        const [x, y] = [rect.x + (rect.w - 1) / 2, rect.y + (rect.h - 1) / 2];
        expect(layout.outside![y * layout.width + x]).toBe(1);
      }
    }
  });

  it('is no part of a place under rock, past whose walls the ground is black', () => {
    const under = planDungeon(
      { atmosphere: 'crypt', roomCount: 8, seed: 7 },
      { placeDoors: true, placeStairs: true, models: true }
    );
    const open = planDungeon(
      { atmosphere: 'ruins', roomCount: 8, seed: 7 },
      { placeDoors: true, placeStairs: true, models: true }
    );

    expect(under.layout.relief).toBeUndefined();
    expect(under.blocks.wallGround!.past.length).toBeGreaterThan(0);
    expect(open.blocks.wallGround!.past).toEqual([]);
    expect(open.blocks.wallGround!.feet.length).toBeGreaterThan(0);
  });
});
