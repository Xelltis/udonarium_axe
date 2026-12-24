import type { BattlefieldBoard } from '@axe/domain/tabletop/battlefield/battlefield-board';
import type { BattlefieldGroundId } from '@axe/domain/tabletop/battlefield/battlefield-ground';
import type { BattlefieldRiver } from '@axe/domain/tabletop/battlefield/battlefield-river';
import { findWay, type Way, type WayRules } from '@axe/domain/tabletop/battlefield/way-finder';
import { fbm, makeValueNoise } from '@axe/domain/tabletop/field/field-noise';
import type { MapRect } from '@axe/domain/tabletop/map-blocks';

/** A bridge over water or a pier out into it, a cell wide: the cells it takes up and the way it runs. */
export interface BattlefieldCrossing {
  readonly kind: 'bridge' | 'pier';
  readonly rect: MapRect;
  /** Whether it runs from west to east, or else from north to south. */
  readonly along: 'x' | 'y';
}

/** The kinds of water a bridge may be carried over, and what each cell of it costs to carry it. */
const SPANNED: Readonly<Partial<Record<BattlefieldGroundId, number>>> = { river: 5, shallows: 14, lake: 40, sea: 60 };

/** What a road costs over each kind of ground: least along one already there, most cut through the mountains. */
const ROAD_COSTS: Readonly<Partial<Record<BattlefieldGroundId, number>>> = {
  street: 0.35,
  plaza: 0.6,
  court: 0.6,
  gate: 0.35,
  road: 0.25,
  bridge: 0.25,
  plain: 1,
  sand: 1.6,
  forest: 1.6,
  hill: 4,
  mountain: 9,
  peak: 16,
};

/** What a turn costs a road, which would rather run straight. */
const ROAD_TURN = 1.6;
/** How much further than straight a road will go round for the lie of the land. */
const WANDER = 1.1;

/** What a road is laid over. Streets, squares and what stands on them it only runs through. */
const TRODDEN: ReadonlySet<BattlefieldGroundId> = new Set(['plain', 'sand', 'forest', 'hill', 'mountain', 'peak']);

/** What the ground costs a road over a board, the lie of the land off its seed. */
export function roadRules(board: BattlefieldBoard, seed: number): WayRules {
  const noise = makeValueNoise(seed + 9311);
  return {
    turnCost: ROAD_TURN,
    costOf: (index) => {
      const cost = ROAD_COSTS[board.at(index)];
      if (cost === undefined) return Infinity;
      if (cost < 1) return cost;
      const { x, y } = board.point(index);
      return cost + fbm(noise, x / 5, y / 5, 2) * WANDER;
    },
    spanCostOf: (index) => SPANNED[board.at(index)] ?? Infinity,
  };
}

/**
 * Lays a way over a board: road where it sets foot, but on ground set aside, and a bridge where it is
 * carried over water or sets foot in it.
 */
export function layWay(board: BattlefieldBoard, way: Way): BattlefieldCrossing[] {
  const waded = way.steps.filter((index) => SPANNED[board.at(index)] !== undefined).map((index) => [index]);
  for (const index of way.steps) {
    if (!board.kept[index] && board.isAny(index, TRODDEN)) board.lay(index, 'road');
  }
  return [...way.spans, ...waded].map((span) => {
    for (const index of span) board.lay(index, 'bridge');
    return crossingOver(board, span, 'bridge');
  });
}

/**
 * The same rules for where there is no other way through: a road sets foot in the water as well, turning
 * about over it as a bridge that is not straight, though it goes over as little of it as it can.
 */
export function anyWayRules({ costOf, turnCost }: WayRules, board: BattlefieldBoard): WayRules {
  return {
    turnCost,
    costOf: (index) => (SPANNED[board.at(index)] === undefined ? costOf(index) : OVER_WATER),
  };
}

/** What each cell of a bridge that is not straight costs. */
const OVER_WATER = 100;

/** The crossing a straight run of cells makes. */
export function crossingOver(
  board: BattlefieldBoard,
  span: readonly number[],
  kind: BattlefieldCrossing['kind'],
  along?: 'x' | 'y'
): BattlefieldCrossing {
  const points = span.map((index) => board.point(index));
  const x = Math.min(...points.map((point) => point.x));
  const y = Math.min(...points.map((point) => point.y));
  const w = Math.max(...points.map((point) => point.x)) - x + 1;
  const h = Math.max(...points.map((point) => point.y)) - y + 1;
  return { kind, rect: { x, y, w, h }, along: along ?? (runsAcross(board, points[0], w, h) ? 'x' : 'y') };
}

/** Whether a run of cells goes from west to east, one of a single cell by where the water lies beside it. */
function runsAcross(board: BattlefieldBoard, at: { x: number; y: number }, w: number, h: number): boolean {
  if (w !== h) return w > h;
  const wet = (x: number, y: number) => board.holds(x, y) && SPANNED[board.at(board.index(x, y))] !== undefined;
  return wet(at.x, at.y - 1) || wet(at.x, at.y + 1);
}

/**
 * Joins places up by road: from the cells the first is at out to the nearest of the rest, then from all
 * the roads there are to the next, until every one that can be reached is. Each place is a set of cells
 * any of which will do. Bridges are laid where the roads cross water, and told.
 */
export function layRoads(
  board: BattlefieldBoard,
  places: readonly (readonly number[])[],
  rules: WayRules
): BattlefieldCrossing[] {
  const crossings: BattlefieldCrossing[] = [];
  if (places.length === 0) return crossings;
  const joined = new Set(places[0]);
  let left = places.slice(1).filter((place) => !place.some((index) => joined.has(index)));
  while (left.length > 0) {
    const goals = new Set(left.flat());
    const way = findWay(board, joined, (index) => goals.has(index), rules);
    if (!way) break;
    crossings.push(...layWay(board, way));
    for (const index of [...way.steps, ...way.spans.flat()]) joined.add(index);
    left = left.filter((place) => !place.some((index) => joined.has(index)));
  }
  return crossings;
}

/** The fewest bridges a river is left with. */
const LEAST_BRIDGES = 2;
/** How far apart the bridges of a river stand, as a share of its length. */
const BRIDGES_APART = 0.28;

/**
 * Sees that every river is crossed by two bridges or more, well apart: where the roads left it with
 * fewer, another is laid straight over it where it is narrow, as far from the others as may be, and
 * joined to the roads on either side.
 */
export function bridgeRivers(
  board: BattlefieldBoard,
  rivers: readonly BattlefieldRiver[],
  rules: WayRules
): BattlefieldCrossing[] {
  const crossings: BattlefieldCrossing[] = [];
  for (const river of rivers) {
    for (let tries = bridgesOver(board, river).length; tries < LEAST_BRIDGES; tries++) {
      const span = nextBridge(board, river, rules);
      if (!span) break;
      for (const index of span.cells) board.lay(index, 'bridge');
      crossings.push(crossingOver(board, span.cells, 'bridge'));
      const roads = board.maskOf(...WORN);
      const isRoad = (index: number) => roads[index] === 1;
      const ashore: WayRules = {
        turnCost: rules.turnCost,
        costOf: (index) => (board.at(index) === 'bridge' ? Infinity : rules.costOf(index)),
      };
      for (const end of span.ends) {
        const way = findWay(board, [end], isRoad, ashore) ?? findWay(board, [end], isRoad, rules);
        if (way) crossings.push(...layWay(board, way));
      }
    }
  }
  return crossings;
}

/** What a new bridge is joined up to, on its own side of the water wherever there is any there. */
const WORN = ['road', 'street', 'gate'] as const satisfies readonly BattlefieldGroundId[];

/** The bridges over a river, each the cells of it joined side to side. */
export function bridgesOver(board: BattlefieldBoard, river: BattlefieldRiver): number[][] {
  const mask = new Uint8Array(board.cells);
  for (const index of river.cells) if (board.at(index) === 'bridge') mask[index] = 1;
  return board.stretchesOf(mask);
}

/** The best run of cells to bridge a river by next, with the dry cell at either end of it. */
function nextBridge(
  board: BattlefieldBoard,
  river: BattlefieldRiver,
  rules: WayRules
): { cells: number[]; ends: [number, number] } | null {
  const spots = river.cells.flatMap((index) => [
    ...straightOver(board, index, 1, 0, rules),
    ...straightOver(board, index, 0, 1, rules),
  ]);
  if (spots.length === 0) return null;
  const standing = bridgesOver(board, river).map((bridge) => board.point(bridge[0]));
  const long = Math.max(board.height, 1) * BRIDGES_APART;
  const middle = { x: board.width / 2, y: board.height / 2 };
  const good = ({ cells }: { cells: number[] }) => {
    const { x, y } = board.point(cells[0]);
    const off = Math.min(...standing.map((bridge) => Math.hypot(bridge.x - x, bridge.y - y)), Infinity);
    const lone = off === Infinity ? 0 : Math.min(off, long * 1.6) * 2;
    return lone - cells.length * 1.5 - (Math.hypot(x - middle.x, y - middle.y) / board.width) * 4;
  };
  return spots.reduce((best, spot) => (good(spot) > good(best) ? spot : best));
}

/** The straight run over a river from its first wet cell one way, where there is ground to land on at both ends. */
function straightOver(
  board: BattlefieldBoard,
  start: number,
  dx: number,
  dy: number,
  rules: WayRules
): { cells: number[]; ends: [number, number] }[] {
  const { x, y } = board.point(start);
  if (!board.holds(x - dx, y - dy)) return [];
  const near = board.index(x - dx, y - dy);
  if (!landing(board, near, rules)) return [];
  const cells: number[] = [];
  let nx = x;
  let ny = y;
  while (board.holds(nx, ny) && board.at(board.index(nx, ny)) === 'river') {
    cells.push(board.index(nx, ny));
    nx += dx;
    ny += dy;
  }
  if (cells.length === 0 || !board.holds(nx, ny)) return [];
  const far = board.index(nx, ny);
  return landing(board, far, rules) ? [{ cells, ends: [near, far] }] : [];
}

function landing(board: BattlefieldBoard, index: number, { costOf }: WayRules): boolean {
  return board.at(index) !== 'bridge' && costOf(index) < Infinity;
}
