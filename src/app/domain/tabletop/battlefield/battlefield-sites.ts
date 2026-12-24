import type { BattlefieldBoard } from '@axe/domain/tabletop/battlefield/battlefield-board';
import type { BattlefieldGroundId } from '@axe/domain/tabletop/battlefield/battlefield-ground';
import { type BattlefieldTown, layTown, LEAST_TOWN } from '@axe/domain/tabletop/battlefield/battlefield-town';
import { type Side, SIDE_STEPS } from '@axe/domain/tabletop/cell-steps';
import type { MapRect, MapSize } from '@axe/domain/tabletop/map-blocks';

/** The two sides a battle is fought between: the players' own, which come up from the west, and those against them. */
export const BATTLEFIELD_SIDES = ['ally', 'enemy'] as const;

export type BattlefieldSide = (typeof BATTLEFIELD_SIDES)[number];

/** Where a side comes up: a rectangle of open ground at its end of the board, every cell of it to stand on. */
export interface BattlefieldZone {
  readonly side: BattlefieldSide;
  readonly rect: MapRect;
}

/** The shapes a zone may take, the one asked for first: eight cells to twelve, deep rather than wide. */
const ZONE_SHAPES: readonly { w: number; h: number }[] = [
  { w: 3, h: 4 },
  { w: 2, h: 6 },
  { w: 2, h: 5 },
  { w: 3, h: 3 },
  { w: 2, h: 4 },
  { w: 4, h: 3 },
  { w: 4, h: 2 },
];

/** What a side may come up on. */
const OPEN_GROUND: ReadonlySet<BattlefieldGroundId> = new Set(['plain', 'sand', 'street', 'road']);

/** How much a zone off the row aimed at weighs beside one off the edge of the board, and one of a later shape. */
const OFF_ROW = 0.4;
const LATER_SHAPE = 0.9;

/**
 * Finds a side's zone nearest its edge of the board and the row aimed at, `row` a share of the way down.
 * Null where no shape of one lies on open ground in its half of the board.
 */
export function findZone(board: BattlefieldBoard, side: BattlefieldSide, row: number): BattlefieldZone | null {
  const shut = new ShutCells(board, (index) => !board.isAny(index, OPEN_GROUND) || board.kept[index] === 1);
  let best: MapRect | null = null;
  let least = Infinity;
  ZONE_SHAPES.forEach(({ w, h }, shape) => {
    for (let off = 0; off + w <= Math.floor(board.width / 2); off++) {
      const x = side === 'ally' ? off : board.width - w - off;
      for (let y = 0; y + h <= board.height; y++) {
        const wrong = off + Math.abs(y + h / 2 - board.height * row) * OFF_ROW + shape * LATER_SHAPE;
        if (wrong >= least || shut.any({ x, y, w, h })) continue;
        least = wrong;
        best = { x, y, w, h };
      }
    }
  });
  return best ? { side, rect: best } : null;
}

/** The cells of a board something may not be put on, added up so that a rectangle is asked about at once. */
class ShutCells {
  private readonly sums: Int32Array;
  private readonly stride: number;

  constructor(board: BattlefieldBoard, isShut: (index: number) => boolean) {
    this.stride = board.width + 1;
    this.sums = new Int32Array(this.stride * (board.height + 1));
    for (let y = 0; y < board.height; y++) {
      for (let x = 0; x < board.width; x++) {
        this.sums[(y + 1) * this.stride + x + 1] =
          (isShut(board.index(x, y)) ? 1 : 0) +
          this.sums[y * this.stride + x + 1] +
          this.sums[(y + 1) * this.stride + x] -
          this.sums[y * this.stride + x];
      }
    }
  }

  any({ x, y, w, h }: MapRect): boolean {
    const at = (column: number, row: number) => this.sums[row * this.stride + column];
    return at(x + w, y + h) - at(x, y + h) - at(x + w, y) + at(x, y) > 0;
  }
}

/**
 * The rows the two sides may be aimed at, in the order they are tried: the middle first, then to make
 * room for a town.
 */
const ZONE_ROWS: readonly (readonly [number, number])[] = [
  [0.5, 0.5],
  [0.3, 0.7],
  [0.7, 0.3],
  [0.15, 0.15],
  [0.85, 0.85],
  [0.15, 0.85],
  [0.85, 0.15],
];

/** How far off the edges of the board a town stands, in cells: at them only where it finds no room off them. */
const TOWN_EDGES = [1, 0];

/** What is put on a board before the country is laid round it. */
export interface SettledSites {
  readonly zones: readonly BattlefieldZone[];
  readonly towns: readonly BattlefieldTown[];
}

/**
 * Puts the zones of both sides and the towns on a board that has only its sea. The zones stand across
 * from each other in the middle rows, and are moved up or down only where the towns asked for find no
 * room beside them. A town by the sea stands on its sand.
 */
export function settleSites(
  board: BattlefieldBoard,
  asked: { towns: number; sea: Side | null; harbour: boolean; rng: () => number }
): SettledSites {
  const { towns, sea, harbour, rng } = asked;
  let best: { zones: BattlefieldZone[]; sites: MapRect[] } | null = null;
  const tries = TOWN_EDGES.flatMap((edge) => ZONE_ROWS.map((rows) => ({ edge, rows })));
  for (const { edge, rows } of tries) {
    board.kept.fill(0);
    const zones: BattlefieldZone[] = [];
    BATTLEFIELD_SIDES.forEach((side, at) => {
      const zone = findZone(board, side, rows[at]);
      if (!zone) return;
      zones.push(zone);
      for (const index of board.cellsOf(zone.rect)) board.kept[index] = 1;
    });
    const sites: MapRect[] = [];
    while (sites.length < towns) {
      const site = findTownSite(board, sites, { towns, edge, sea: harbour && sites.length === 0 ? sea : null, rng });
      if (!site) break;
      sites.push(site);
    }
    if (!best || zones.length + sites.length > best.zones.length + best.sites.length) best = { zones, sites };
    if (zones.length === BATTLEFIELD_SIDES.length && sites.length === towns) break;
  }
  const { zones, sites } = best ?? { zones: [], sites: [] };
  board.kept.fill(0);
  for (const zone of zones) for (const index of board.cellsOf(zone.rect)) board.kept[index] = 1;
  return { zones, towns: sites.map((rect) => layTown(board, rect, { whole: false, squares: 1, rng })) };
}

/** The largest a town grows, in cells, and as a share of the board where it is the only one or one of two. */
const MOST_TOWN = { w: 15, h: 12 };
const TOWN_SHARE = { alone: { w: 0.5, h: 0.62 }, oneOfTwo: { w: 0.4, h: 0.56 } };

/**
 * How many places a town is tried at, the best of them being taken: a few for the first, so that it
 * falls here and there.
 */
const SITE_TRIES = { first: 3, next: 24 };

/**
 * Finds the ground for a town, as large as it fits from the size drawn for it down to the least a town
 * may be: clear of the zones, the water and the other towns, and far from the others. One given the side
 * the sea lies on is put as near the water there as it can stand. Null where not even the least fits.
 */
function findTownSite(
  board: BattlefieldBoard,
  others: readonly MapRect[],
  { towns, edge, sea, rng }: { towns: number; edge: number; sea: Side | null; rng: () => number }
): MapRect | null {
  const least = board.isHex ? LEAST_TOWN.hexes : LEAST_TOWN.squares;
  const share = towns > 1 ? TOWN_SHARE.oneOfTwo : TOWN_SHARE.alone;
  const most = {
    width: Math.max(least.w, Math.min(MOST_TOWN.w, Math.floor(board.width * share.w))),
    height: Math.max(least.h, Math.min(MOST_TOWN.h, Math.floor(board.height * share.h))),
  };
  const drawn = (lowest: number, highest: number) => highest - Math.floor(rng() * Math.min(3, highest - lowest + 1));
  const size = { width: drawn(least.w, most.width), height: drawn(least.h, most.height) };
  const clear = new Set<BattlefieldGroundId>(sea ? ['plain', 'sand'] : ['plain']);
  const shut = new ShutCells(
    board,
    (index) =>
      !board.isAny(index, clear) || board.kept[index] === 1 || others.some((town) => isBeside(board, index, town))
  );
  while (true) {
    const site = bestSite(board, size, shut, { others, edge, sea, rng });
    if (site) return site;
    if (size.width <= least.w && size.height <= least.h) return null;
    if (size.width > least.w && (size.height <= least.h || size.width - least.w >= size.height - least.h)) size.width--;
    else size.height--;
  }
}

/** How much ground is left between two towns, in cells. */
const BETWEEN_TOWNS = 2;

function isBeside(board: BattlefieldBoard, index: number, town: MapRect): boolean {
  const { x, y } = board.point(index);
  return (
    x >= town.x - BETWEEN_TOWNS &&
    y >= town.y - BETWEEN_TOWNS &&
    x < town.x + town.w + BETWEEN_TOWNS &&
    y < town.y + town.h + BETWEEN_TOWNS
  );
}

function bestSite(
  board: BattlefieldBoard,
  { width: w, height: h }: MapSize,
  shut: ShutCells,
  { others, edge, sea, rng }: { others: readonly MapRect[]; edge: number; sea: Side | null; rng: () => number }
): MapRect | null {
  const sites: MapRect[] = [];
  for (let y = edge; y + h <= board.height - edge; y++) {
    for (let x = edge; x + w <= board.width - edge; x++) {
      const site = { x, y, w, h };
      if (!shut.any(site)) sites.push(site);
    }
  }
  if (sites.length === 0) return null;
  const tries = others.length > 0 ? SITE_TRIES.next : SITE_TRIES.first;
  const tried = sea ? sites : Array.from({ length: tries }, () => sites[Math.floor(rng() * sites.length)]);
  const good = (site: MapRect) => {
    if (sea) return -offWater(board, site, sea);
    if (others.length > 0) return Math.min(...others.map((town) => Math.hypot(town.x - site.x, town.y - site.y)));
    return -Math.hypot((site.x + w / 2) / board.width - 0.5, (site.y + h / 2) / board.height - 0.5);
  };
  let best = tried[0];
  let most = good(best);
  for (const site of tried) {
    const value = good(site);
    if (value <= most) continue;
    best = site;
    most = value;
  }
  return best;
}

/** The cell just outside a rectangle on one of its sides, `at` cells along that side from its west or north end. */
export function cellOutside(rect: MapRect, side: Side, at: number): { x: number; y: number } {
  const { dx, dy } = SIDE_STEPS[side];
  if (dx !== 0) return { x: dx < 0 ? rect.x - 1 : rect.x + rect.w, y: rect.y + at };
  return { x: rect.x + at, y: dy < 0 ? rect.y - 1 : rect.y + rect.h };
}

/** How far a town lies off the water on the side the sea is, in cells, taken over its whole side. */
function offWater(board: BattlefieldBoard, site: MapRect, sea: Side): number {
  const along = sea === 'n' || sea === 's' ? site.w : site.h;
  const { dx, dy } = SIDE_STEPS[sea];
  let total = 0;
  for (let at = 0; at < along; at++) {
    let { x, y } = cellOutside(site, sea, at);
    while (board.holds(x, y) && !board.isAny(board.index(x, y), WATER)) {
      total++;
      x += dx;
      y += dy;
    }
  }
  return total / along;
}

const WATER: ReadonlySet<BattlefieldGroundId> = new Set(['shallows', 'river', 'lake', 'sea']);
