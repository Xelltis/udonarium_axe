import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { wallBodiesOf, wallPlanOf } from '@axe/domain/map-editor/wall-plan';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { GridType } from '@axe/domain/tabletop/game-table';
import { DoorStyle } from '@axe/domain/tabletop/terrain';

const { placement: _placement, altitude: _altitude, ...plain } = DEFAULT_FUNCTION_SPEC.terrain;

function wall(
  x: number,
  y: number,
  over: Partial<SceneThing> = {},
  look: Partial<SceneThing['look']> = {}
): SceneThing {
  const id = `${x},${y}`;
  return {
    ...{ id, x, y, width: 1, depth: 1, turn: 0, lift: 0 },
    look: { ...plain, model: 'wall_crypt', ...look },
    ...over,
  };
}

const runsOf = (things: SceneThing[], grid = GridType.SQUARE) =>
  wallPlanOf(things, grid).cells.map(({ x, y, runs }) => [x, y, runs.map((to) => [to.x, to.y]).sort()]);

describe('wallPlanOf()', () => {
  it('runs a stretch of wall from cell to cell, and round a corner, but not aslant', () => {
    const long = wall(2, 0.5, { width: 3 });
    expect(runsOf([long, wall(3.5, 1.5), wall(1.5, 2.5)])).toEqual([
      [1, 0.5, [[1.5, 0.5]]],
      [
        2,
        0.5,
        [
          [1.5, 0.5],
          [2.5, 0.5],
        ],
      ],
      [3, 0.5, [[2.5, 0.5]]],
      [3.5, 1.5, []],
      [1.5, 2.5, []],
    ]);
    expect(runsOf([wall(1.5, 0.5), wall(1.5, 1.5)])).toEqual([
      [1.5, 0.5, [[1.5, 1]]],
      [1.5, 1.5, [[1.5, 1]]],
    ]);
  });

  it('reads a stretch turned a quarter as running the other way', () => {
    expect(runsOf([wall(0.5, 1, { width: 2, turn: 90 })])).toEqual([
      [0.5, 0.5, [[0.5, 1]]],
      [0.5, 1.5, [[0.5, 1]]],
    ]);
  });

  it('runs up to a door, which is no wall itself, and leaves a pillar standing alone', () => {
    const door = wall(2.5, 0.5, { depth: 0.2 }, { model: '', doorStyle: DoorStyle.SWING });
    const plan = wallPlanOf([wall(1.5, 0.5), door, wall(3.5, 0.5), wall(1.5, 1.5, {}, { wallLook: 'pier' })], 1);

    expect(plan.others).toEqual([door]);
    expect(plan.cells.map(({ runs }) => runs)).toEqual([[{ x: 2, y: 0.5 }], [{ x: 3, y: 0.5 }], []]);
  });

  it('fills no more of a cell than its stone, and lets what stands beside it be taken', () => {
    const { cells } = wallPlanOf([wall(1.5, 0.5), wall(2.5, 0.5)], GridType.SQUARE);
    const [hub, arm] = wallBodiesOf(cells).get('1.5,0.5')!;
    expect(hub).toEqual({ x: 1.5, y: 0.5, width: 0.4, depth: 0.4, turn: 0 });
    expect(arm).toEqual({ x: 1.75, y: 0.5, width: 0.5, depth: 0.4, turn: 0 });
  });

  it('runs along hexes, whose middles stand nearer one way than the other', () => {
    const [one, two] = wallPlanOf([wall(1, 1), wall(1.87, 1.5)], GridType.HEX_VERTICAL).cells;
    expect(one.runs).toHaveLength(1);
    expect(two.runs).toHaveLength(1);
  });

  it('leaves a wall turned aslant, and what is no wall of a kit, to be drawn as they are', () => {
    const aslant = wall(2.5, 2.5, { turn: 30 });
    const crate = wall(5.5, 2.5, {}, { model: 'prop_crate' });
    expect(wallPlanOf([aslant, crate], GridType.SQUARE)).toEqual({ cells: [], others: [aslant, crate] });
  });
});
