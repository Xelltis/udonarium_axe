import { blocksOfStone, stoneBlockAt, stoneOnTable } from '@axe/domain/adventure/stone-blocks';
import type { StandingSpell, StandingWall, WallSection } from '@axe/domain/rules5e/battle';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { DoorStyle, Terrain } from '@axe/domain/tabletop/terrain';
import { afterEach, describe, expect, it } from 'vitest';

const WIDE = 16;
const GRID = cellGridOf(WIDE, 6, 50, GridType.SQUARE);
const at = (col: number, row: number): number => row * WIDE + col;
const across = (row: number, from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, nth) => at(from + nth, row));

/** Two panels, the one after the other. */
const PANELS: WallSection[] = [
  { cells: [at(2, 1), at(3, 1)], hp: 180 },
  { cells: [at(4, 1), at(5, 1)], hp: 180 },
];

const wallOf = (sections: readonly WallSection[], more: Partial<StandingWall> = {}): StandingWall => ({
  key: 3,
  cells: sections.flatMap(({ cells }) => cells),
  form: 'panels',
  high: 10,
  sections: sections.map((one) => ({ ...one })),
  ...more,
});

const leftAs = (wall: StandingWall, more: Partial<StandingSpell> = {}): StandingSpell => ({
  spell: 'wall-of-stone',
  from: 'f',
  level: 5,
  dc: 15,
  bonus: 7,
  plus: 4,
  turns: 9999,
  forGood: true,
  cells: wall.cells,
  wall,
  ...more,
});

describe('the blocks a wall of stone stands as', () => {
  const made: Terrain[] = [];

  afterEach(() => {
    for (const one of made.splice(0)) one.destroy();
  });

  function block(col: number, row: number, width: number, depth: number, off = 0): Terrain {
    const terrain = Terrain.create('壁', width, depth, 2, '', '');
    terrain.location = { name: 'table', x: col * 50 + off, y: row * 50 };
    made.push(terrain);
    return terrain;
  }

  it('are its sections, each on its own, and one longer than ten cells as two', () => {
    expect(blocksOfStone(GRID, wallOf(PANELS))).toEqual([
      { section: 0, rect: { x: 2, y: 1, w: 2, h: 1 } },
      { section: 1, rect: { x: 4, y: 1, w: 2, h: 1 } },
    ]);
    expect(blocksOfStone(GRID, wallOf([{ cells: across(0, 0, 11), hp: 1 }]))).toEqual([
      { section: 0, rect: { x: 0, y: 0, w: 10, h: 1 } },
      { section: 0, rect: { x: 10, y: 0, w: 2, h: 1 } },
    ]);
    expect(blocksOfStone(GRID, { key: 1, cells: [0], form: 'panels', high: 10 })).toEqual([]);
  });

  it('are known by where they stand and how large they are, though a little off, and never a door', () => {
    const [asked] = blocksOfStone(GRID, wallOf(PANELS));
    const wrong = [block(3, 1, 2, 1), block(2, 2, 2, 1), block(2, 1, 1, 1), block(2, 1, 2, 2), block(2, 1, 2, 1, 13)];
    expect(stoneBlockAt(GRID, wrong, asked)).toBeUndefined();

    const door = block(2, 1, 2, 1);
    door.setDoor(DoorStyle.SWING, false);
    expect(stoneBlockAt(GRID, [door], asked)).toBeUndefined();

    const near = block(2, 1, 2, 1, 12);
    expect(stoneBlockAt(GRID, [...wrong, door, near], asked)).toBe(near);
  });

  it('are found on a table with the sections that were taken off it', () => {
    const [stood, other] = [block(4, 1, 2, 1), block(9, 4, 2, 1)];
    const { blocks, gone } = stoneOnTable(GRID, [leftAs(wallOf(PANELS, { built: [0, 1] }))], [stood, other]);
    expect([...blocks]).toEqual([stood]);
    expect(gone).toEqual(['wall:wall-of-stone:3:0']);
  });

  it('take nothing away of a section that never stood as one, or that is broken', () => {
    expect(stoneOnTable(GRID, [leftAs(wallOf(PANELS))], [block(2, 1, 2, 1)])).toEqual({ blocks: new Set(), gone: [] });

    const later = block(4, 1, 2, 1);
    const half = stoneOnTable(GRID, [leftAs(wallOf(PANELS, { built: [0] }))], [later]);
    expect([[...half.blocks], half.gone]).toEqual([[], ['wall:wall-of-stone:3:0']]);

    const [first, second] = PANELS;
    const broken = wallOf([{ ...first, hp: 0 }, second], { built: [0, 1] });
    expect(stoneOnTable(GRID, [leftAs(broken)], []).gone).toEqual(['wall:wall-of-stone:3:1']);
  });

  it('are of a wall that stays for good alone', () => {
    const held = leftAs(wallOf(PANELS, { built: [0, 1] }), { forGood: undefined, held: true, turns: 50 });
    expect(stoneOnTable(GRID, [held], [block(2, 1, 2, 1)])).toEqual({ blocks: new Set(), gone: [] });
  });
});
