import {
  BATTLEFIELD_GROUND_IDS,
  type BattlefieldGroundId,
  isWalkedGround,
} from '@axe/domain/tabletop/battlefield/battlefield-ground';
import {
  battlefieldCellAt,
  type BattlefieldPlan,
  planBattlefield,
} from '@axe/domain/tabletop/battlefield/battlefield-plan';
import {
  BATTLEFIELD_COMPOSITION_IDS,
  BATTLEFIELD_COMPOSITIONS,
  type BattlefieldCompositionId,
  type BattlefieldMakeup,
} from '@axe/domain/tabletop/battlefield/battlefield-request';
import { battlefieldNumbers } from '@axe/domain/tabletop/battlefield/battlefield-summary';
import { hexStepsAt, ORTHOGONAL_STEPS, SQUARE_STEPS_WITH_CORNERS } from '@axe/domain/tabletop/cell-steps';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import type { MapRect } from '@axe/domain/tabletop/map-blocks';

const GRIDS = [GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL];
const SIZES = [20, 40, 60];

/** Everything there is to ask for, all of it at once, which leaves the least room of any board. */
const EVERYTHING: BattlefieldMakeup = {
  climate: 'green',
  towns: 2,
  forts: 1,
  forest: 'many',
  mountain: 'many',
  river: 'many',
  coast: 'many',
  lake: 'many',
  harbour: true,
};

function seedsTo(count: number): number[] {
  return Array.from({ length: count }, (_, at) => at + 1);
}

/** The boards planned so far, which the checks look over by turns rather than plan again each. */
const planned = new Map<string, BattlefieldPlan>();

afterAll(() => planned.clear());

function planFor(makeup: BattlefieldMakeup, seed: number, size = 40, gridType = GridType.SQUARE): BattlefieldPlan {
  const key = JSON.stringify([makeup, seed, size, gridType]);
  const plan = planned.get(key) ?? planBattlefield({ makeup, size, gridType, seed });
  planned.set(key, plan);
  return plan;
}

function planOf(id: BattlefieldCompositionId, seed: number, size?: number, gridType?: GridType): BattlefieldPlan {
  return planFor(BATTLEFIELD_COMPOSITIONS[id], seed, size, gridType);
}

/** Hands over every board of so many seeds, three sizes and three shapes of cell, or of one of the shapes. */
function onEveryBoard(
  makeup: BattlefieldMakeup,
  seeds: number,
  look: (plan: BattlefieldPlan) => void,
  grids: readonly GridType[] = GRIDS
): void {
  for (const gridType of grids) {
    for (const size of SIZES) for (const seed of seedsTo(seeds)) look(planFor(makeup, seed, size, gridType));
  }
}

function nameOf({ width, height, request }: BattlefieldPlan): string {
  return `seed ${request.seed}, ${width} by ${height}, grid ${request.gridType}`;
}

function groundAt(plan: BattlefieldPlan, index: number): BattlefieldGroundId {
  return BATTLEFIELD_GROUND_IDS[plan.ground[index]];
}

function sharesOf(plan: BattlefieldPlan, ...grounds: BattlefieldGroundId[]): number {
  const numbers = new Set(grounds.map((ground) => BATTLEFIELD_GROUND_IDS.indexOf(ground)));
  let cells = 0;
  for (const ground of plan.ground) if (numbers.has(ground)) cells++;
  return cells / plan.ground.length;
}

function cellsOf(plan: BattlefieldPlan, rect: MapRect): number[] {
  const cells: number[] = [];
  for (let y = rect.y; y < rect.y + rect.h; y++) {
    for (let x = rect.x; x < rect.x + rect.w; x++) cells.push(y * plan.width + x);
  }
  return cells;
}

function neighboursOf(plan: BattlefieldPlan, index: number, sidesOnly = false): number[] {
  const x = index % plan.width;
  const y = Math.floor(index / plan.width);
  const { gridType } = plan.request;
  const steps = sidesOnly
    ? ORTHOGONAL_STEPS
    : isHexGrid(gridType)
      ? hexStepsAt(isFlatTopGrid(gridType), x, y)
      : SQUARE_STEPS_WITH_CORNERS;
  return steps
    .filter(([dx, dy]) => battlefieldCellAt(plan, x + dx, y + dy) !== null)
    .map(([dx, dy]) => (y + dy) * plan.width + x + dx);
}

/**
 * The cells walked to from the first cell of the players' own ground: over ground that lets a piece in
 * and is not deep water, up no step over a cell.
 */
function walkedTo(plan: BattlefieldPlan): Set<number> {
  const start = plan.zones[0].rect.y * plan.width + plan.zones[0].rect.x;
  const reached = new Set([start]);
  for (const index of reached) {
    for (const next of neighboursOf(plan, index, true)) {
      const cell = battlefieldCellAt(plan, next % plan.width, Math.floor(next / plan.width))!;
      if (!cell.passable || cell.extraCost > 2) continue;
      if (Math.abs(plan.levels[next] - plan.levels[index]) > 1 + 1e-9) continue;
      reached.add(next);
    }
  }
  return reached;
}

/** What must be walked to, with what it is: every cell of both zones, and every gate of every town and fort. */
function placesOf(plan: BattlefieldPlan): [string, number][] {
  return [
    ...plan.zones.flatMap(({ side, rect }) => cellsOf(plan, rect).map((index): [string, number] => [side, index])),
    ...plan.towns.flatMap(({ gates }) => gates.map((index): [string, number] => ['town gate', index])),
    ...plan.forts.flatMap(({ gates }) => gates.map((index): [string, number] => ['fort gate', index])),
  ];
}

describe('a town, a wood and a coast', () => {
  it.each(GRIDS.flatMap((grid) => SIZES.flatMap((size) => [0, 25].map((from) => [size, grid, from] as const))))(
    'always has six houses, a wood and a coast of some size, %i cells wide, on grid %i, for 25 seeds past %i',
    (size, grid, from) => {
      const short: string[] = [];
      for (const seed of seedsTo(25).map((nth) => from + nth)) {
        const plan = planOf('coast', seed, size, grid);
        const houses = battlefieldNumbers(plan).houses;
        const wood = sharesOf(plan, 'forest');
        const coast = sharesOf(plan, 'sea', 'sand');
        if (houses < 6 || wood < 0.15 || coast < 0.12) short.push(`${nameOf(plan)}: ${houses} ${wood} ${coast}`);
      }

      expect(short).toEqual([]);
    }
  );

  it('has one sea, with shallows before the deep of it and sand before the land', () => {
    const wrong: string[] = [];
    onEveryBoard(BATTLEFIELD_COMPOSITIONS.coast, 5, (plan) => {
      const sea = new Set(
        [...plan.ground.keys()].filter((index) => ['sea', 'shallows'].includes(groundAt(plan, index)))
      );
      const first = [...sea][0];
      const joined = new Set([first]);
      for (const index of joined) {
        const beside = neighboursOf(plan, index);
        for (const next of beside) if (sea.has(next)) joined.add(next);
        const grounds = beside.map((next) => groundAt(plan, next));
        if (groundAt(plan, index) === 'sea' && grounds.some((ground) => ground !== 'sea' && ground !== 'shallows')) {
          wrong.push(`${nameOf(plan)}: the deep reaches land at ${index}`);
        }
        if (grounds.some((ground) => ['plain', 'forest', 'house', 'street'].includes(ground))) {
          wrong.push(`${nameOf(plan)}: no sand at ${index}`);
        }
      }
      if (joined.size !== sea.size) wrong.push(`${nameOf(plan)}: two seas`);
    });

    expect(wrong).toEqual([]);
  });
});

describe('a board of nothing but town', () => {
  it('is streets, houses and squares over 85% of it, with one square or more', () => {
    onEveryBoard(BATTLEFIELD_COMPOSITIONS.town, 5, (plan) => {
      expect(sharesOf(plan, 'house', 'street', 'plaza', 'fixture'), nameOf(plan)).toBeGreaterThanOrEqual(0.85);
      expect(plan.towns[0].squares.length, nameOf(plan)).toBeGreaterThanOrEqual(1);
      expect(sharesOf(plan, 'house'), nameOf(plan)).toBeGreaterThan(0.25);
    });
  });
});

describe('any battlefield', () => {
  it.each(BATTLEFIELD_COMPOSITION_IDS)('is the same board for the same seed and another for another, as %s', (id) => {
    for (const gridType of GRIDS) {
      const again = planBattlefield({ makeup: BATTLEFIELD_COMPOSITIONS[id], size: 40, gridType, seed: 4 });
      expect(again).toEqual(planOf(id, 4, 40, gridType));
      expect(again.ground).not.toEqual(planOf(id, 5, 40, gridType).ground);
    }
  });

  it.each(
    ([...BATTLEFIELD_COMPOSITION_IDS, 'everything'] as const).flatMap((id) => GRIDS.map((grid) => [id, grid] as const))
  )('joins both sides and every gate on foot, as %s, on grid %i', (id, grid) => {
    const shut: string[] = [];
    const makeup = id === 'everything' ? EVERYTHING : BATTLEFIELD_COMPOSITIONS[id];
    const look = (plan: BattlefieldPlan): void => {
      const reached = walkedTo(plan);
      expect(plan.zones.map(({ side }) => side)).toEqual(['ally', 'enemy']);
      for (const [name, index] of placesOf(plan)) if (!reached.has(index)) shut.push(`${nameOf(plan)}: ${name}`);
    };
    onEveryBoard(makeup, id === 'coast' ? 50 : 5, look, [grid]);

    expect(shut).toEqual([]);
  });

  it.each(BATTLEFIELD_COMPOSITION_IDS)('gives each side eight to twelve open cells at its own end, as %s', (id) => {
    onEveryBoard(BATTLEFIELD_COMPOSITIONS[id], 5, (plan) => {
      const [ally, enemy] = plan.zones.map(({ rect }) => rect);
      expect(ally.x + ally.w, nameOf(plan)).toBeLessThanOrEqual(plan.width / 2);
      expect(enemy.x, nameOf(plan)).toBeGreaterThanOrEqual(plan.width / 2);
      for (const rect of [ally, enemy]) {
        const cells = cellsOf(plan, rect);
        expect(cells.length, nameOf(plan)).toBeGreaterThanOrEqual(8);
        expect(cells.length, nameOf(plan)).toBeLessThanOrEqual(12);
        for (const index of cells) expect(['plain', 'sand', 'street'], nameOf(plan)).toContain(groundAt(plan, index));
      }
    });
  });

  it.each(['coast', 'river', 'fort', 'lake'] as const)('steps up no more than a cell at a time, as %s', (id) => {
    const steep: string[] = [];
    for (const relief of [2, 6]) {
      for (const gridType of GRIDS) {
        for (const seed of seedsTo(3)) {
          const makeup = { ...BATTLEFIELD_COMPOSITIONS[id], mountain: 'many' as const };
          const plan = planBattlefield({ makeup, size: 40, gridType, seed, relief });
          plan.levels.forEach((level, index) => {
            for (const next of neighboursOf(plan, index)) {
              if (level - plan.levels[next] > 1 + 1e-9 && plan.levels[next] >= plan.land) {
                steep.push(`${nameOf(plan)}: ${index}`);
              }
            }
          });
        }
      }
    }

    expect(steep).toEqual([]);
  });

  it.each(['fort', 'everything'] as const)(
    'has hills all round the foot of its mountains, and peaks only among mountains, as %s',
    (id) => {
      const ranks: Partial<Record<BattlefieldGroundId, number>> = { hill: 1, mountain: 2, peak: 3 };
      const sheer: string[] = [];
      onEveryBoard(id === 'everything' ? EVERYTHING : BATTLEFIELD_COMPOSITIONS[id], 5, (plan) => {
        for (const index of plan.ground.keys()) {
          const rank = ranks[groundAt(plan, index)] ?? 0;
          if (rank === 0) continue;
          const beside = neighboursOf(plan, index).map((next) => ranks[groundAt(plan, next)] ?? 0);
          if (Math.min(...beside) < rank - 1) sheer.push(`${nameOf(plan)}: ${index}`);
        }
      });

      expect(sheer).toEqual([]);
    }
  );

  it('raises nothing where the ground is asked for flat', () => {
    const plan = planBattlefield({ makeup: BATTLEFIELD_COMPOSITIONS.fort, size: 40, seed: 1, relief: 0 });

    expect(plan.levels.every((level) => level === 0)).toBe(true);
    expect(sharesOf(plan, 'mountain')).toBeGreaterThan(0);
  });
});

describe('the houses of a town', () => {
  it('look out on ground that is walked, whichever side they face', () => {
    for (const id of ['town', 'coast', 'port'] as const) {
      for (const seed of seedsTo(5)) {
        const plan = planOf(id, seed);
        for (const { rect, faces } of plan.towns.flatMap(({ buildings }) => buildings)) {
          const front = {
            n: { ...rect, y: rect.y - 1, h: 1 },
            s: { ...rect, y: rect.y + rect.h, h: 1 },
            w: { ...rect, x: rect.x - 1, w: 1 },
            e: { ...rect, x: rect.x + rect.w, w: 1 },
          }[faces];
          for (const index of cellsOf(plan, front)) {
            expect(isWalkedGround(groundAt(plan, index)), `${nameOf(plan)}: ${JSON.stringify(rect)}`).toBe(true);
          }
        }
      }
    }
  });

  it('take up cells of their own, seven of them for a house on hexes', () => {
    for (const gridType of GRIDS) {
      const plan = planOf('town', 3, 40, gridType);
      const cells = plan.towns[0].buildings.flatMap((building) => building.cells);
      expect(new Set(cells).size).toBe(cells.length);
      expect(cells.every((index) => groundAt(plan, index) === 'house')).toBe(true);
      const large = plan.towns[0].buildings.filter(({ rect }) => rect.w === 3 && rect.h === 3);
      expect(large.length).toBeGreaterThan(0);
      expect(large.every((house) => house.cells.length === (isHexGrid(gridType) ? 7 : 9))).toBe(true);
    }
  });

  it('are among a church, an inn and shops where the town is large', () => {
    const kinds = new Set(planOf('town', 1).towns[0].buildings.map(({ kind }) => kind));

    expect([...kinds]).toEqual(
      expect.arrayContaining(['houseSmall', 'houseLong', 'houseLarge', 'shop', 'inn', 'church'])
    );
  });
});

describe('a river', () => {
  it('is always laid where one is asked for, and crossed by two bridges or more', () => {
    onEveryBoard(BATTLEFIELD_COMPOSITIONS.river, 5, (plan) => {
      expect(plan.rivers.length, nameOf(plan)).toBe(1);
      const [{ cells }] = plan.rivers;
      const bridged = cells.filter((index) => groundAt(plan, index) === 'bridge');
      const joined = (index: number) => neighboursOf(plan, index, true).filter((next) => bridged.includes(next));
      const stretches: Set<number>[] = [];
      for (const index of bridged) {
        if (stretches.some((stretch) => stretch.has(index))) continue;
        const stretch = new Set([index]);
        for (const at of stretch) for (const next of joined(at)) stretch.add(next);
        stretches.push(stretch);
      }
      expect(stretches.length, nameOf(plan)).toBeGreaterThanOrEqual(2);
    });
  });

  it('runs on from the one edge of the board to the other', () => {
    for (const seed of seedsTo(10)) {
      const plan = planOf('river', seed);
      const rows = new Set(plan.rivers[0].cells.map((index) => Math.floor(index / plan.width)));
      expect(rows.size, nameOf(plan)).toBe(plan.height);
    }
  });
});

describe('a fort in the mountains', () => {
  it('stands walled about a court with a keep in it, a gate or two let into the wall', () => {
    onEveryBoard(BATTLEFIELD_COMPOSITIONS.fort, 5, (plan) => {
      expect(plan.forts.length, nameOf(plan)).toBe(1);
      const [{ rect, ramparts, gates }] = plan.forts;
      expect([2, 4], nameOf(plan)).toContain(gates.length);
      expect(ramparts.filter(({ kind }) => kind === 'keep').length).toBe(1);
      const inside = new Set(cellsOf(plan, { x: rect.x + 1, y: rect.y + 1, w: rect.w - 2, h: rect.h - 2 }));
      const ring = cellsOf(plan, rect).filter((index) => !inside.has(index));
      for (const index of ring) expect(['rampart', 'gate'], nameOf(plan)).toContain(groundAt(plan, index));
    });
  });
});

describe('a town with a harbour', () => {
  it('runs a pier or two out over the water, three cells or more from the shore', () => {
    onEveryBoard(BATTLEFIELD_COMPOSITIONS.port, 5, (plan) => {
      const piers = plan.crossings.filter(({ kind }) => kind === 'pier');
      expect(piers.length, nameOf(plan)).toBeGreaterThanOrEqual(1);
      const reached = walkedTo(plan);
      for (const { rect } of piers) {
        const cells = cellsOf(plan, rect);
        expect(cells.length, nameOf(plan)).toBeGreaterThanOrEqual(3);
        expect(
          cells.every((index) => reached.has(index)),
          nameOf(plan)
        ).toBe(true);
      }
    });
  });
});
