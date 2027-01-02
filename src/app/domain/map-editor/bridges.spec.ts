import { isSpan, spanBetween, spansHeld, thingOfSpan } from '@axe/domain/map-editor/bridges';
import { levelledTo, treadsOfCells } from '@axe/domain/map-editor/ground-shapes';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import type { GroundChunkData } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { groundLiftOfBlock, groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { overlaid } from '@axe/domain/tabletop/ground/tread-laying';

const GRID = cellGridOf(20, 12, 50, GridType.SQUARE);
const LOOK = { width: 2, rise: 2, free: false };

/** The ground with some of its columns raised or dug to a height, all the way down the board. */
function banks(...columns: [from: number, to: number, height: number][]): GroundChunkData[] {
  return columns.reduce<GroundChunkData[]>((chunks, [from, to, height]) => {
    const cells = new Set<number>();
    for (let row = 0; row < GRID.rows; row++) for (let col = from; col < to; col++) cells.add(row * GRID.cols + col);
    const look = { height, face: 'rock', digs: height < 0 } as const;
    return overlaid(chunks, levelledTo(chunks, groundSurfaceOf(chunks), treadsOfCells(cells, GRID), look));
  }, []);
}
const span = (chunks: GroundChunkData[], from: [number, number], to: [number, number], look = LOOK) =>
  spanBetween(groundSurfaceOf(chunks), GRID, { x: from[0], y: from[1] }, { x: to[0], y: to[1] }, look);

describe('drawing a bridge', () => {
  it('goes from rim to rim and no further, level with them, whichever way it is drawn', () => {
    const gorge = banks([2, 6, 2], [10, 14, 2]);
    const over = span(gorge, [4.5, 5.5], [11.5, 5.5])!;
    expect(over).toMatchObject({ foot: { x: 6 }, way: { x: 1, y: 0 }, length: 4, width: 2, top: 2, under: 0 });
    const back = span(gorge, [11.5, 5.5], [4.5, 5.5])!;
    expect(back).toMatchObject({ foot: { x: 10 }, way: { x: -1, y: 0 }, length: 4, top: 2 });
  });

  it('goes over a moat level with the ground on both sides of it', () => {
    expect(span(banks([6, 9, -1.5]), [4.5, 5.5], [10.5, 5.5])).toMatchObject({ foot: { x: 6 }, length: 3, top: 0 });
  });

  it('is level with the higher of two banks a step apart, and with the lower of two further apart', () => {
    expect(span(banks([2, 6, 1.5], [10, 14, 2]), [4.5, 5.5], [11.5, 5.5])).toMatchObject({ top: 2 });
    expect(span(banks([2, 6, 1.5], [10, 14, 4]), [4.5, 5.5], [11.5, 5.5])).toMatchObject({ top: 1.5, length: 4 });
  });

  it('is a landing stage from one bank out over what is lower', () => {
    expect(span(banks([2, 6, 2]), [4.5, 5.5], [9.5, 5.5])).toMatchObject({ foot: { x: 6 }, length: 4, top: 2 });
  });

  it('is laid as high as told over ground that is nowhere lower', () => {
    expect(span([], [4.5, 5.5], [9.5, 5.5])).toMatchObject({ foot: { x: 4 }, length: 6, top: 2 });
  });

  it('is none where there is no room for one', () => {
    expect(span(banks([2, 6, 2]), [3.5, 5.5], [4.5, 5.5], { ...LOOK, free: true })).toBeTruthy();
    expect(span([], [3.5, 5.5], [3.6, 5.5], { ...LOOK, free: true })).toBeNull();
  });

  it('stands on the map as a slab walked on at the height of the banks, over whatever lies under it', () => {
    const gorge = banks([2, 6, 2], [10, 14, 2], [7, 8, -1]);
    const ground = groundSurfaceOf(gorge);
    const over = span(gorge, [4.5, 5.5], [11.5, 5.5])!;
    const thing = thingOfSpan(over, ground, GRID, { id: 'a', face: 'earth', name: '橋' });
    expect(thing).toMatchObject({ width: 4, depth: 2, turn: 0, x: 8, look: { model: 'span_rock', height: 0.25 } });
    expect(isSpan(thing)).toBe(true);
    const location = { x: (thing.x - 2) * 50, y: (thing.y - 1) * 50 };
    const lift = groundLiftOfBlock(ground, 50, { location, width: 4, depth: 2, rotate: 0 }) / 50;
    expect(lift + thing.lift + thing.look.height).toBe(2);
  });

  it('stays where it is as the ground is dug under it, where a tree goes down with it', () => {
    const gorge = banks([2, 6, 2], [10, 14, 2]);
    const over = span(gorge, [4.5, 5.5], [11.5, 5.5])!;
    const bridge = thingOfSpan(over, groundSurfaceOf(gorge), GRID, { id: 'a', face: 'timber', name: '橋' });
    const tree = { ...bridge, id: 'b', look: { ...bridge.look, model: 'tree_oak' } };
    const deeper = banks([2, 6, 2], [10, 14, 2], [7, 9, -2]);
    const held = spansHeld([bridge, tree], groundSurfaceOf(gorge), groundSurfaceOf(deeper), GRID);
    expect(held[0].lift).toBeCloseTo(bridge.lift + 2);
    expect(held[1]).toBe(tree);
    const things = [tree];
    expect(spansHeld(things, groundSurfaceOf(gorge), groundSurfaceOf(deeper), GRID)).toBe(things);
  });
});
