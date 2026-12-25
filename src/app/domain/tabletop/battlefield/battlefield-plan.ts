import { seededRandom } from '@axe/core/util/seeded-random';
import { BattlefieldBoard } from '@axe/domain/tabletop/battlefield/battlefield-board';
import { groundRuleOf } from '@axe/domain/tabletop/battlefield/battlefield-climate';
import { type BattlefieldFort, layFort } from '@axe/domain/tabletop/battlefield/battlefield-fort';
import { BATTLEFIELD_GROUND_IDS, type BattlefieldGroundId } from '@axe/domain/tabletop/battlefield/battlefield-ground';
import { layPiers } from '@axe/domain/tabletop/battlefield/battlefield-harbour';
import { layMountains, levelsOf } from '@axe/domain/tabletop/battlefield/battlefield-hills';
import { mountainsOf } from '@axe/domain/tabletop/battlefield/battlefield-mountains';
import { keepOpen } from '@axe/domain/tabletop/battlefield/battlefield-open';
import {
  type BattlefieldRequest,
  isAllTown,
  settleBattlefieldRequest,
  type SettledBattlefieldRequest,
} from '@axe/domain/tabletop/battlefield/battlefield-request';
import { type BattlefieldRiver, layRivers } from '@axe/domain/tabletop/battlefield/battlefield-river';
import {
  type BattlefieldCrossing,
  bridgeRivers,
  layRoads,
  roadRules,
} from '@axe/domain/tabletop/battlefield/battlefield-roads';
import { layLake, layShore } from '@axe/domain/tabletop/battlefield/battlefield-shore';
import {
  BATTLEFIELD_SIDES,
  type BattlefieldZone,
  findZone,
  settleSites,
} from '@axe/domain/tabletop/battlefield/battlefield-sites';
import { type BattlefieldTown, layTown } from '@axe/domain/tabletop/battlefield/battlefield-town';
import { type BattlefieldGrove, grovesOf, layWoods } from '@axe/domain/tabletop/battlefield/battlefield-woods';
import { fieldBoardSize } from '@axe/domain/tabletop/field/field-generator';
import type { MapRect } from '@axe/domain/tabletop/map-blocks';

/** A battlefield laid out: what every cell of it is, and everything that stands on it. */
export interface BattlefieldPlan {
  /** What it was asked for as, with what was left out filled in. */
  readonly request: SettledBattlefieldRequest;
  readonly width: number;
  readonly height: number;
  /** The kind of ground of every cell, row by row, by its place in `BATTLEFIELD_GROUND_IDS`. */
  readonly ground: Uint8Array;
  /**
   * How high every cell stands, in cells over the board; below it for the bed of water, whose surface
   * lies at the board.
   */
  readonly levels: Float64Array;
  /** How high the plain stands, which every slope is taken from. */
  readonly land: number;
  readonly towns: readonly BattlefieldTown[];
  readonly forts: readonly BattlefieldFort[];
  readonly groves: readonly BattlefieldGrove[];
  /** The mountains no piece climbs, each on up to four cells by four; see `mountainsOf` for hexes. */
  readonly peaks: readonly MapRect[];
  readonly crossings: readonly BattlefieldCrossing[];
  readonly rivers: readonly BattlefieldRiver[];
  /** Where the two sides come up, the players' own first. */
  readonly zones: readonly BattlefieldZone[];
}

/** How wide a board is before a road is run off its north or south edge as well, in cells. */
const ROAD_OFF_BOARD = 28;

/**
 * Plans a battlefield from a request: the sea first, then the places the sides come up and the towns
 * between them, a fort, a lake, the rivers and the mountains, the roads that join all of it, and the
 * woods on what is left. Whatever was laid, it is seen to last of all that both sides and every gate
 * are joined over ground a piece walks. The same request always gives the same board.
 */
export function planBattlefield(request: BattlefieldRequest): BattlefieldPlan {
  const asked = settleBattlefieldRequest(request);
  const { width, height } = fieldBoardSize(asked.size, asked.gridType);
  const board = new BattlefieldBoard(width, height, asked.gridType);
  const laid = isAllTown(asked.makeup) ? layTownBoard(board, asked) : layCountry(board, asked);
  return {
    request: asked,
    width,
    height,
    ground: board.ground,
    ...levelsOf(board, asked.relief, asked.makeup.climate),
    ...laid,
    groves: grovesOf(board),
    peaks: mountainsOf(board, asked.seed),
  };
}

type LaidOut = Pick<BattlefieldPlan, 'towns' | 'forts' | 'crossings' | 'rivers' | 'zones'>;

/** A board that is all town: one that fills it, the sides coming up its outermost streets. */
function layTownBoard(board: BattlefieldBoard, { makeup, seed }: SettledBattlefieldRequest): LaidOut {
  const rng = seededRandom(seed + 7919);
  const whole = { x: 0, y: 0, w: board.width, h: board.height };
  const town = layTown(board, whole, { whole: true, squares: makeup.towns, rng });
  const zones = BATTLEFIELD_SIDES.flatMap((side) => findZone(board, side, 0.5) ?? []);
  const places = zones.map((zone) => board.cellsOf(zone.rect));
  const crossings = keepOpen(board, places, roadRules(board, seed));
  return { towns: [town], forts: [], crossings, rivers: [], zones };
}

/** A board of open country, with whatever towns and forts were asked for in it. */
function layCountry(board: BattlefieldBoard, { makeup, seed }: SettledBattlefieldRequest): LaidOut {
  const rng = seededRandom(seed + 7919);
  const sea = makeup.coast === 'none' ? null : layShore(board, makeup.coast, seed, rng);
  const { zones, towns } = settleSites(board, { towns: makeup.towns, sea, harbour: makeup.harbour, rng });
  const fort = makeup.forts > 0 ? layFort(board, rng) : null;
  for (const { rect, gates } of [...towns, ...(fort ? [fort] : [])]) board.keepApproaches(rect, gates);
  if (makeup.lake !== 'none') layLake(board, makeup.lake, seed, rng);
  const rivers = layRivers(board, makeup.river, sea, seed, rng);
  layMountains(board, makeup.mountain, fort?.rect ?? null, seed);

  const crossings: BattlefieldCrossing[] = [];
  if (sea && makeup.harbour && towns.length > 0) crossings.push(...layPiers(board, towns[0], sea, rng));
  const rules = roadRules(board, seed);
  const gates = [...towns, ...(fort ? [fort] : [])].flatMap((place) => place.gates.map((index) => [index]));
  const places = [...zones.map((zone) => board.cellsOf(zone.rect)), ...gates];
  crossings.push(...layRoads(board, places, rules));
  if (towns.length > 0 && board.width >= ROAD_OFF_BOARD) crossings.push(...layRoadOff(board, rules));
  crossings.push(...bridgeRivers(board, rivers, rules));
  layWoods(board, makeup.forest, seed);
  crossings.push(...keepOpen(board, places, rules));
  return { towns, forts: fort ? [fort] : [], crossings, rivers, zones };
}

/** Runs a road from those there are off the north or the south edge of the board, whichever it comes to first. */
function layRoadOff(board: BattlefieldBoard, rules: ReturnType<typeof roadRules>): BattlefieldCrossing[] {
  const roads = Array.from(board.maskOf('road').entries()).flatMap(([index, is]) => (is ? [index] : []));
  const edges = [0, board.height - 1].flatMap((y) => board.cellsOf({ x: 0, y, w: board.width, h: 1 }));
  const open = edges.filter((index) => board.at(index) === 'plain' && !board.kept[index]);
  return roads.length > 0 && open.length > 0 ? layRoads(board, [roads, open], rules) : [];
}

/** What a cell of a battlefield is, and what it is to cross. */
export interface BattlefieldCell {
  readonly ground: BattlefieldGroundId;
  /** How high it stands, in cells over the board. */
  readonly height: number;
  /** What entering it costs over plain footing. */
  readonly extraCost: number;
  /** Whether a piece may enter it at all. */
  readonly passable: boolean;
}

/** What the cell at a column and a row of a battlefield is, or null off the board. */
export function battlefieldCellAt(plan: BattlefieldPlan, x: number, y: number): BattlefieldCell | null {
  if (x < 0 || y < 0 || x >= plan.width || y >= plan.height) return null;
  const index = y * plan.width + x;
  const ground = BATTLEFIELD_GROUND_IDS[plan.ground[index]];
  const { extraCost, barred } = groundRuleOf(ground, plan.request.makeup.climate);
  return { ground, height: plan.levels[index], extraCost, passable: !barred };
}
