import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import {
  againstWall,
  copied,
  isOnThing,
  middleOf,
  resized,
  settled,
  thingAt,
  thingsWithin,
  turnedTogether,
  withChanged,
  withTheirGroups,
} from '@axe/domain/map-editor/thing-hands';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { GridType } from '@axe/domain/tabletop/game-table';
import { cellCentre } from '@axe/domain/tabletop/map-grid';

const GRID = cellGridOf(20, 15, 50, GridType.SQUARE);
const HEXES = cellGridOf(20, 15, 50, GridType.HEX_VERTICAL);

function thing(id: string, over: Partial<SceneThing> = {}): SceneThing {
  const { placement: _placement, altitude: _altitude, ...look } = DEFAULT_FUNCTION_SPEC.terrain;
  return { id, x: 2.5, y: 2.5, width: 1, depth: 1, turn: 0, lift: 0, look: { ...look, height: 1 }, ...over };
}

describe('taking hold of the things of a map', () => {
  it('tells what lies on a thing as it is turned', () => {
    const plank = thing('plank', { width: 4, depth: 0.5, turn: 90 });

    expect(isOnThing(plank, { x: 2.5, y: 4 })).toBe(true);
    expect(isOnThing(plank, { x: 4, y: 2.5 })).toBe(false);
  });

  it('takes the smallest under the hand, and of two alike the one set down later', () => {
    const room = thing('room', { width: 6, depth: 6 });
    const table = thing('table', { width: 2, depth: 1 });
    const cup = thing('cup', { width: 0.2, depth: 0.2 });
    const twin = thing('twin', { width: 2, depth: 1 });

    expect(thingAt([cup, table, room], { x: 2.5, y: 2.5 })?.id).toBe('cup');
    expect(thingAt([table, twin, room], { x: 3.2, y: 2.5 })?.id).toBe('twin');
    expect(thingAt([cup, table, room], { x: 5, y: 5 })?.id).toBe('room');
    expect(thingAt([cup, table, room], { x: 9, y: 9 })).toBeNull();
  });

  it('lets a press miss a small thing by a little', () => {
    const cup = thing('cup', { width: 0.2, depth: 0.2 });

    expect(thingAt([cup], { x: 2.7, y: 2.5 })?.id).toBe('cup');
    expect(thingAt([cup], { x: 2.8, y: 2.5 })).toBeNull();
  });

  it('takes the things whose middles a box drawn any way round holds, with the rest of their groups', () => {
    const things = [thing('a'), thing('b', { x: 8.5, group: 'g' }), thing('c', { x: 15.5, group: 'g' })];

    const taken = thingsWithin(things, { x: 9, y: 3 }, { x: 2, y: 2 }).map(({ id }) => id);

    expect(taken).toEqual(['a', 'b']);
    expect([...withTheirGroups(things, taken)]).toEqual(['a', 'b', 'c']);
    expect([...withTheirGroups(things, ['a'])]).toEqual(['a']);
  });
});

describe('where a thing comes to stand', () => {
  const chest = { width: 0.8, depth: 0.5, turn: 30 };
  const wallsAt =
    (...cells: string[]) =>
    (col: number, row: number) =>
      cells.includes(`${col},${row}`);

  it('is brought to the half cell on squares, to the middle of the hex on hexes, and left where it is for a free hand', () => {
    expect(settled(chest, { x: 3.2, y: 4.8 }, GRID, false)).toEqual({ x: 3, y: 5, turn: 30 });
    expect(settled(chest, { x: 3.2, y: 4.8 }, GRID, true)).toEqual({ x: 3.2, y: 4.8, turn: 30 });
    const middle = cellCentre({ x: 5, y: 4 }, HEXES);
    const near = { x: middle.x / 50 + 0.2, y: middle.y / 50 - 0.1 };
    const stand = settled(chest, near, HEXES, false);
    expect(stand.x).toBeCloseTo(middle.x / 50, 9);
    expect(stand.y).toBeCloseTo(middle.y / 50, 9);
    expect(settled(chest, { x: -40, y: 2 }, HEXES, false)).toEqual({ x: -40, y: 2, turn: 30 });
  });

  it.each([
    ['north', '5,4', { x: 5.5, y: 5.2 }, 0],
    ['east', '6,5', { x: 5.8, y: 5.5 }, 90],
    ['south', '5,6', { x: 5.5, y: 5.8 }, 180],
    ['west', '4,5', { x: 5.2, y: 5.5 }, 270],
  ])('stands with its back to a wall to the %s, just clear of it', (_, wall, at, turn) => {
    const stand = againstWall(chest, at, GRID, wallsAt(wall))!;

    expect(stand.turn).toBe(turn);
    const [col, row] = wall.split(',').map(Number);
    const toWall = Math.abs(stand.x - col - 0.5) + Math.abs(stand.y - row - 0.5);
    expect(toWall - chest.depth / 2).toBeCloseTo(0.22, 9);
  });

  it('takes the nearer of two walls, and no wall where there is none, in the wall itself or on hexes', () => {
    const corner = wallsAt('5,4', '4,5');

    expect(againstWall(chest, { x: 5.4, y: 5.1 }, GRID, corner)?.turn).toBe(0);
    expect(againstWall(chest, { x: 5.1, y: 5.4 }, GRID, corner)?.turn).toBe(270);
    expect(againstWall(chest, { x: 9.5, y: 9.5 }, GRID, corner)).toBeNull();
    expect(againstWall(chest, { x: 5.5, y: 4.5 }, GRID, corner)).toBeNull();
    expect(againstWall(chest, { x: 5.4, y: 5.1 }, HEXES, corner)).toBeNull();
  });
});

describe('changing things together', () => {
  it('turns them about the middle of them all, each with it', () => {
    const [a, b] = turnedTogether([thing('a', { x: 2, y: 5, turn: 300 }), thing('b', { x: 6, y: 5 })], 90);

    expect(middleOf([a, b])).toEqual({ x: 4, y: 5 });
    expect([a.x, a.y, a.turn, b.x, b.y, b.turn].map((n) => Math.round(n * 1e9) / 1e9)).toEqual([4, 3, 30, 4, 7, 90]);
  });

  it('sizes a thing in its proportions, a flat one too, within what a side may be', () => {
    const [tall] = resized([thing('a', { width: 2, depth: 1 })], 2);
    expect([tall.width, tall.depth, tall.look.height]).toEqual([4, 2, 2]);
    const flat = thing('b', { look: { ...thing('b').look, height: 0 } });
    expect(resized([flat], 0.5)[0].look.height).toBe(0);
    expect(resized([thing('c')], 1000)[0].width).toBe(50);
    expect(resized([thing('d', { width: 0.1 })], 0.001)[0].width).toBeCloseTo(0.05, 9);
  });

  it('copies things under ids of their own, a group as another group', () => {
    let count = 0;
    const made = copied(
      [thing('a', { group: 'g' }), thing('b', { group: 'g' }), thing('c')],
      { x: 1, y: 0 },
      () => `n${++count}`
    );

    expect(new Set(made.map(({ id }) => id)).size).toBe(3);
    expect(made.map(({ x }) => x)).toEqual([3.5, 3.5, 3.5]);
    expect(made[0].group).toBe(made[1].group);
    expect(made[0].group).not.toBe('g');
    expect(made[2]).not.toHaveProperty('group');
  });

  it('puts a changed thing in the place it had', () => {
    const things = [thing('a'), thing('b'), thing('c')];
    const moved = { ...things[1], x: 9 };

    expect(withChanged(things, [moved])).toEqual([things[0], moved, things[2]]);
  });
});
