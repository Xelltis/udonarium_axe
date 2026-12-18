import { ORTHOGONAL_STEPS, SQUARE_STEPS_WITH_CORNERS } from '@axe/domain/tabletop/cell-steps';
import {
  DungeonCell,
  type DungeonLayout,
  type DungeonPoint,
  DungeonRoomRole,
  roomCells,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';

/** How many rivers run through a place of so many rooms, and how wide each is. */
const ROOMS_A_RIVER = 8;
const RIVER_WIDTHS: readonly number[] = [2, 2, 3];
/** How likely a river turns aside at a step, either way. */
const SWAY_CHANCE = 0.45;
/** The least room a pool is let into, how likely one is, and how far it keeps from the walls. */
const POOL_LEAST_CELLS = 38;
const POOL_CHANCE = 0.55;
const POOL_MARGIN = 2;
/** The most of a room that is let under. */
const MOST_OF_ROOM = 0.45;
/** The fewest cells of lava that lie together, and of floor that are left beside it. */
const LEAST_LAVA = 3;
const LEAST_FLOOR = 4;
/** How far the lava keeps from the stairs and the mouth of the place, in cells. */
const STAIRS_CLEAR = 2;

/**
 * Lets the lava into a cavern: rivers that run from one side of the place to the other, seen where they cross
 * a chamber, and pools in some of the large chambers they miss.
 *
 * Nobody walks through it, so wherever it parts the floor a bridge two cells wide is laid over it, a way
 * across that nothing is set down on, and every part of the place is come to dry. It keeps out of the room
 * the party comes into, of the tunnels, of the ground before every way into a room and of the ground about
 * the stairs, so it is let in once they stand where they are going to.
 */
export function pourLava(layout: DungeonLayout, rng: () => number): void {
  const spared = sparedCells(layout);
  const isLet = (cell: number): boolean => layout.cells[cell] === DungeonCell.Room && !spared.has(cell);
  const lava = new Set<number>();
  const rivers = Math.max(1, Math.round(layout.rooms.length / ROOMS_A_RIVER));
  for (let river = 0; river < rivers; river++) {
    for (const cell of riverCells(layout, river % 2 === 0, rng)) if (isLet(cell)) lava.add(cell);
  }
  for (const room of layout.rooms) {
    const cells = roomCells(layout, room);
    if (cells.some((cell) => lava.has(cell)) || cells.length < POOL_LEAST_CELLS || rng() >= POOL_CHANCE) continue;
    const [broad, deep] = [room.w / 2 - POOL_MARGIN, room.h / 2 - POOL_MARGIN];
    if (broad < 1 || deep < 1) continue;
    const [middleX, middleY] = [room.x + (room.w - 1) / 2, room.y + (room.h - 1) / 2];
    const turn = rng() * Math.PI;
    for (const cell of cells) {
      const [dx, dy] = [((cell % layout.width) - middleX) / broad, (Math.floor(cell / layout.width) - middleY) / deep];
      const rim = 1 + 0.35 * Math.sin(Math.atan2(dy, dx) * 2 + turn);
      if (dx * dx + dy * dy <= rim && isLet(cell)) lava.add(cell);
    }
  }
  const isFloor = (cell: number): boolean => layout.cells[cell] !== DungeonCell.Rock && !lava.has(cell);
  for (const floor of lotsOf(layout, isFloor)) {
    if (floor.length < LEAST_FLOOR && floor.every(isLet)) for (const cell of floor) lava.add(cell);
  }
  for (const room of layout.rooms) {
    const cells = roomCells(layout, room);
    const under = cells.filter((cell) => lava.has(cell));
    if (under.length > cells.length * MOST_OF_ROOM) for (const cell of under) lava.delete(cell);
  }
  for (const pool of lotsOf(layout, (cell) => lava.has(cell))) {
    if (pool.length < LEAST_LAVA) for (const cell of pool) lava.delete(cell);
  }
  for (const cell of lava) layout.cells[cell] = DungeonCell.Hazard;
  const bridges = new Uint8Array(layout.cells.length);
  while (bridgeOver(layout, bridges));
  if (bridges.includes(1)) layout.bridges = bridges;
}

/**
 * The room the party comes into, the ground before every way into a room and the ground about the stairs,
 * which the lava is kept out of.
 */
function sparedCells(layout: DungeonLayout): Set<number> {
  const { rooms, width, entrance, exit, mouth } = layout;
  const spared = new Set(
    rooms.filter(({ role }) => role === DungeonRoomRole.Entrance).flatMap((room) => roomCells(layout, room))
  );
  layout.cells.forEach((kind, cell) => {
    if (kind !== DungeonCell.Corridor && kind !== DungeonCell.Door) return;
    for (const next of besideOf(layout, cell, SQUARE_STEPS_WITH_CORNERS)) spared.add(next);
  });
  for (const { x, y } of [entrance, exit, mouth].filter((end): end is DungeonPoint => !!end)) {
    for (let dy = -STAIRS_CLEAR; dy <= STAIRS_CLEAR; dy++) {
      for (let dx = -STAIRS_CLEAR; dx <= STAIRS_CLEAR; dx++) spared.add((y + dy) * width + x + dx);
    }
  }
  return spared;
}

/** The course of a river from one side of the board to the one across from it, swaying as it goes. */
function riverCells(layout: DungeonLayout, isAcross: boolean, rng: () => number): number[] {
  const [length, breadth] = isAcross ? [layout.width, layout.height] : [layout.height, layout.width];
  const wide = RIVER_WIDTHS[Math.floor(rng() * RIVER_WIDTHS.length)];
  const cells: number[] = [];
  let aside = Math.floor(breadth * (0.25 + rng() * 0.5));
  for (let along = 0; along < length; along++) {
    const before = aside;
    if (rng() < SWAY_CHANCE) aside += rng() < 0.5 ? -1 : 1;
    aside = Math.max(1, Math.min(breadth - 1 - wide, aside));
    for (let across = Math.min(before, aside); across < Math.max(before, aside) + wide; across++) {
      cells.push(isAcross ? across * layout.width + along : along * layout.width + across);
    }
  }
  return cells;
}

/** The cells of a kind gathered into lots that touch, the largest first. */
function lotsOf(layout: DungeonLayout, isOne: (cell: number) => boolean): number[][] {
  const seen = new Set<number>();
  const lots: number[][] = [];
  for (let start = 0; start < layout.cells.length; start++) {
    if (seen.has(start) || !isOne(start)) continue;
    seen.add(start);
    const lot = [start];
    for (const cell of lot) {
      for (const next of besideOf(layout, cell, ORTHOGONAL_STEPS)) {
        if (seen.has(next) || !isOne(next)) continue;
        seen.add(next);
        lot.push(next);
      }
    }
    lots.push(lot);
  }
  return lots.sort((one, two) => two.length - one.length);
}

function besideOf(
  { width, height }: DungeonLayout,
  cell: number,
  steps: readonly (readonly [number, number])[]
): number[] {
  const [x, y] = [cell % width, Math.floor(cell / width)];
  return steps
    .map(([dx, dy]) => [x + dx, y + dy])
    .filter(([nx, ny]) => nx >= 0 && ny >= 0 && nx < width && ny < height)
    .map(([nx, ny]) => ny * width + nx);
}

/**
 * Lays a bridge by the shortest way over the lava from the largest part of the floor to another, and answers
 * whether there was one to lay. It is laid two cells wide all the way, its ends and its turns as well, where
 * the rock beside it leaves room for that, so that whatever is two cells broad gets over it too.
 */
function bridgeOver(layout: DungeonLayout, bridges: Uint8Array): boolean {
  const isDry = (cell: number): boolean =>
    layout.cells[cell] !== DungeonCell.Rock && layout.cells[cell] !== DungeonCell.Hazard;
  const [mainland, ...rest] = lotsOf(layout, isDry);
  if (rest.length < 1) return false;
  const from = new Map<number, number>(mainland.map((cell) => [cell, -1]));
  for (const cell of from.keys()) {
    for (const next of besideOf(layout, cell, ORTHOGONAL_STEPS)) {
      if (from.has(next) || layout.cells[next] === DungeonCell.Rock) continue;
      from.set(next, cell);
      if (!isDry(next)) continue;
      const path = [next];
      for (let at = cell; at >= 0; at = from.get(at)!) path.push(at);
      for (const at of path) lay(layout, bridges, [at]);
      for (const at of path) lay(layout, bridges, squareBy(layout, at));
      return true;
    }
  }
  return false;
}

/** The cells of the square of four about a cell that has least lava in it, of those clear of rock; none where all of them meet rock. */
function squareBy({ cells, width }: DungeonLayout, at: number): number[] {
  const squares = [0, -1, -width, -width - 1]
    .map((corner) => [0, 1, width, width + 1].map((step) => at + corner + step))
    .filter((square) => square.every((cell) => cells[cell] !== undefined && cells[cell] !== DungeonCell.Rock));
  const lavaIn = (square: number[]): number => square.filter((cell) => cells[cell] === DungeonCell.Hazard).length;
  return squares.sort((one, two) => lavaIn(one) - lavaIn(two))[0] ?? [];
}

/** Lays the cells of a bridge over what lava there is of them. */
function lay(layout: DungeonLayout, bridges: Uint8Array, cells: readonly number[]): void {
  for (const at of cells) {
    if (layout.cells[at] !== DungeonCell.Hazard) continue;
    layout.cells[at] = DungeonCell.Corridor;
    bridges[at] = 1;
  }
}
