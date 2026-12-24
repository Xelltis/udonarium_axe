import type { BattlefieldBoard } from '@axe/domain/tabletop/battlefield/battlefield-board';
import type { MapRect } from '@axe/domain/tabletop/map-blocks';

/** What a piece of a fort is: a stretch of its wall, a tower at a corner of it, or the keep inside. */
export type BattlefieldRampartKind = 'wall' | 'tower' | 'keep';

export interface BattlefieldRampart {
  readonly kind: BattlefieldRampartKind;
  readonly rect: MapRect;
  /** The cells it takes up, by index. */
  readonly cells: readonly number[];
}

/** A fort of stone: a wall round a court with towers at its corners, a keep in it, and a gate or two. */
export interface BattlefieldFort {
  readonly rect: MapRect;
  readonly ramparts: readonly BattlefieldRampart[];
  /** The cells of its gates, by index. */
  readonly gates: readonly number[];
}

/** How large a fort is drawn, in cells, from the least to the most. */
const FORT = { least: { w: 7, h: 6 }, most: { w: 11, h: 9 } };
/** The most of the board a fort takes either way. */
const FORT_SHARE = { w: 0.36, h: 0.56 };
/** How wide a gate is, in cells. */
const GATE_WIDTH = 2;
/** How often a fort has a gate on its far side as well as the one the players come up to. */
const SECOND_GATE = 0.65;
/** The longest run of wall laid as one piece on squares, in cells. */
const WALL_RUN = 4;
/** About where on the board a fort stands, as shares of it: past the middle, so the players come up to it. */
const FORT_STAND = { x: 0.6, y: 0.5 };

/**
 * Lays a fort on the plain about the middle of the board, a cell clear of everything else there. Its
 * gate looks west, to where the players come from; another may look east. Null where it finds no room.
 */
export function layFort(board: BattlefieldBoard, rng: () => number): BattlefieldFort | null {
  const most = {
    w: Math.max(FORT.least.w, Math.min(FORT.most.w, Math.floor(board.width * FORT_SHARE.w))),
    h: Math.max(FORT.least.h, Math.min(FORT.most.h, Math.floor(board.height * FORT_SHARE.h))),
  };
  const drawn = Math.floor(rng() * 3);
  for (const clearing of FORT_CLEARINGS) {
    for (let less = drawn; less <= FORT.most.w; less++) {
      const size = { w: Math.max(FORT.least.w, most.w - less), h: Math.max(FORT.least.h, most.h - less) };
      const rect = fortSite(board, size, clearing);
      if (rect) return raiseFort(board, rect, rng);
      if (size.w === FORT.least.w && size.h === FORT.least.h) break;
    }
  }
  return null;
}

/** How much open ground is left round a fort, in cells: less only where there is no room for more. */
const FORT_CLEARINGS = [3, 2, 1];

/**
 * The place for a fort of a size nearest where one stands, so much ground clear round it, or null
 * where there is none.
 */
function fortSite(board: BattlefieldBoard, { w, h }: { w: number; h: number }, clearing: number): MapRect | null {
  let best: MapRect | null = null;
  let least = Infinity;
  for (let y = 1; y + h < board.height; y++) {
    for (let x = 1; x + w < board.width; x++) {
      const off = Math.hypot(x + w / 2 - board.width * FORT_STAND.x, y + h / 2 - board.height * FORT_STAND.y);
      if (off >= least) continue;
      const round = board.cellsOf({
        x: x - clearing,
        y: y - clearing,
        w: w + clearing * 2,
        h: h + clearing * 2,
      });
      if (!round.every((index) => board.at(index) === 'plain' && !board.kept[index])) continue;
      least = off;
      best = { x, y, w, h };
    }
  }
  return best;
}

function raiseFort(board: BattlefieldBoard, rect: MapRect, rng: () => number): BattlefieldFort {
  const { x, y, w, h } = rect;
  const east = x + w - 1;
  const south = y + h - 1;
  const gateRow = y + Math.floor((h - GATE_WIDTH) / 2);
  const gateColumns = rng() < SECOND_GATE ? [x, east] : [x];
  const gates = gateColumns.flatMap((column) => board.cellsOf({ x: column, y: gateRow, w: 1, h: GATE_WIDTH }));
  const ramparts: BattlefieldRampart[] = [];
  const put = (kind: BattlefieldRampartKind, at: MapRect, cells: readonly number[] = board.cellsOf(at)) =>
    ramparts.push({ kind, rect: at, cells });
  for (const [cx, cy] of [
    [x, y],
    [east, y],
    [x, south],
    [east, south],
  ]) {
    put('tower', { x: cx, y: cy, w: 1, h: 1 });
  }
  const run = board.isHex ? 1 : WALL_RUN;
  for (const row of [y, south]) {
    for (let at = x + 1; at < east; at += run) put('wall', { x: at, y: row, w: Math.min(run, east - at), h: 1 });
  }
  for (const column of [x, east]) {
    const open = gateColumns.includes(column);
    const stretches = open ? [y + 1, gateRow, gateRow + GATE_WIDTH, south] : [y + 1, south];
    for (let part = 0; part < stretches.length; part += 2) {
      for (let at = stretches[part]; at < stretches[part + 1]; at += run) {
        put('wall', { x: column, y: at, w: 1, h: Math.min(run, stretches[part + 1] - at) });
      }
    }
  }
  const keep = keepOf(board, rect);
  put('keep', keep.rect, keep.cells);
  board.layRect(rect, 'court');
  for (const index of gates) board.lay(index, 'gate');
  for (const rampart of ramparts) for (const index of rampart.cells) board.lay(index, 'rampart');
  return { rect, ramparts, gates };
}

/** The keep in the middle of a court, with a cell or more to walk by on every side of it. */
function keepOf(board: BattlefieldBoard, { x, y, w, h }: MapRect): { rect: MapRect; cells: number[] } {
  const court = Math.min(w, h) - 2;
  const size = court >= 5 ? 3 : board.isHex ? 1 : 2;
  const rect = { x: x + Math.floor((w - size) / 2), y: y + Math.floor((h - size) / 2), w: size, h: size };
  if (!board.isHex || size === 1) return { rect, cells: board.cellsOf(rect) };
  const middle = board.index(rect.x + 1, rect.y + 1);
  return { rect, cells: [middle, ...board.aroundOf(middle)] };
}
