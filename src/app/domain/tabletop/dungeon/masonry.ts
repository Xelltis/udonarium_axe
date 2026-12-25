import { ORTHOGONAL_STEPS, SQUARE_STEPS_WITH_CORNERS } from '@axe/domain/tabletop/cell-steps';
import {
  type DungeonArch,
  DungeonCell,
  type DungeonDoor,
  type DungeonLayout,
  type DungeonPoint,
  type DungeonRect,
  type DungeonRoom,
  DungeonRoomRole,
  type DungeonStone,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import type { GridType } from '@axe/domain/tabletop/grid-type';

/**
 * The ways the rooms of a floor of masonry are laid: halls opening straight into one another, vaults with
 * passages between them, chambers dug out of the rock with tunnels between them, a keep laid out the same
 * on both sides of its middle, or a round tower parted into rooms from wall to wall.
 */
export const MASONRY_PLANS = ['halls', 'vaults', 'caverns', 'keep', 'tower'] as const;
export type MasonryPlan = (typeof MASONRY_PLANS)[number];

/** What a floor of masonry is asked for: the board, how many rooms, and the seed it is to be written down with. */
export interface MasonryRequest {
  /** The most board there is to dig, of which no more is kept than the place takes up. */
  width: number;
  height: number;
  roomCount: number;
  seed: number;
  /** What shape the cells are, for a place whose own shape is measured on the table. Left out, squares. */
  gridType?: GridType;
}

/** The least floor the party is let into. */
const ENTRANCE_LEAST_CELLS = 15;
/** How likely two rooms sharing a wall and no way are given one, where they are a long walk apart, and where they are not. */
const LOOP_FAR_CHANCE = 0.35;
const LOOP_NEAR_CHANCE = 0.08;
/** How many rooms there are to each wall fallen in, and the fewest there are of them on a floor. */
const ROOMS_A_RUIN = 4;
const LEAST_RUINS = 2;
/** How many rooms there are to each wall opened to be seen through, and how likely it is barred with iron. */
const ROOMS_A_WINDOW = 5;
const BARRED_CHANCE = 0.3;
/** The shortest wall that is opened at all, and the shortest with wall left at either end of what is opened in it. */
const SHORT_WALL = 2;
const WHOLE_WALL = 3;
/** How likely a second of the piers of a hall has broken off, beside the one that always has. */
const SECOND_STUMP_CHANCE = 0.4;

export type Axis = 'x' | 'y';

/** A way through a wall: one cell of it for a door, or a run of them for an arch. */
export interface Opening extends DungeonRect {
  kind: 'door' | 'arch';
  /** The way the wall it goes through runs. */
  along: Axis;
}

/** A stretch of wall with a room on either side of it all the way along. */
export interface SharedWall {
  rooms: [number, number];
  /** The way the wall runs. */
  along: Axis;
  cells: DungeonPoint[];
}

export function odd(value: number): number {
  return value % 2 === 0 ? value - 1 : value;
}

export function other(axis: Axis): Axis {
  return axis === 'x' ? 'y' : 'x';
}

/**
 * A floor being dug out of stone, whatever way its rooms are laid: what it is dug with, the ways opened
 * through its walls, and what it comes to once it is dug.
 *
 * Its walls are a cell thick. Once all is dug some of them have fallen in or are opened to be seen through,
 * some of the piers that hold it up have broken off, and the party comes in by the room farthest from the
 * first one dug, so that the way to the heart of the place leads through it.
 */
export abstract class Masonry {
  protected readonly cells: Uint8Array;
  /** Every room of it, the one the party is kept farthest from first. */
  protected readonly rooms: DungeonRect[] = [];
  /** The rooms nobody comes in by, which hold the place up. */
  protected readonly great = new Set<DungeonRect>();
  protected readonly openings: Opening[] = [];
  protected readonly piers: DungeonPoint[] = [];
  /** The piers each hall is held up by. */
  protected readonly halls: DungeonPoint[][] = [];
  protected readonly grates: DungeonPoint[] = [];

  protected constructor(
    protected readonly width: number,
    protected readonly height: number,
    private readonly seed: number,
    protected readonly rng: () => number
  ) {
    this.cells = new Uint8Array(width * height);
  }

  protected roll(limit: number): number {
    return Math.floor(this.rng() * limit);
  }

  protected pick<T>(choices: readonly T[]): T {
    return choices[this.roll(choices.length)];
  }

  protected shuffled<T>(things: readonly T[]): T[] {
    const order = [...things];
    for (let last = order.length - 1; last > 0; last--) {
      const other = this.roll(last + 1);
      [order[last], order[other]] = [order[other], order[last]];
    }
    return order;
  }

  protected at(x: number, y: number): number {
    return y * this.width + x;
  }

  protected isFloor(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height && this.cells[this.at(x, y)] === DungeonCell.Room;
  }

  protected dig(room: DungeonRect): DungeonRect {
    for (let y = room.y; y < room.y + room.h; y++) {
      for (let x = room.x; x < room.x + room.w; x++) this.cells[this.at(x, y)] = DungeonCell.Room;
    }
    this.rooms.push(room);
    return room;
  }

  /** Whether a room may be dug there: on the board inside its outer wall, its own walls cut through nothing. */
  protected fits(room: DungeonRect): boolean {
    if (room.x < 1 || room.y < 1 || room.x + room.w > this.width - 1 || room.y + room.h > this.height - 1) return false;
    for (let y = room.y - 1; y <= room.y + room.h; y++) {
      for (let x = room.x - 1; x <= room.x + room.w; x++) {
        if (this.cells[this.at(x, y)] !== DungeonCell.Rock) return false;
      }
    }
    return true;
  }

  /** How much of the wall round a room not dug yet would be shared with the rooms there are, from 0 to 1. */
  protected sharedShare(room: DungeonRect): number {
    let shared = 0;
    for (let x = room.x; x < room.x + room.w; x++) {
      if (this.isFloor(x, room.y - 2)) shared++;
      if (this.isFloor(x, room.y + room.h + 1)) shared++;
    }
    for (let y = room.y; y < room.y + room.h; y++) {
      if (this.isFloor(room.x - 2, y)) shared++;
      if (this.isFloor(room.x + room.w + 1, y)) shared++;
    }
    return shared / (2 * (room.w + room.h));
  }

  /**
   * Opens a way through a wall: a run of cells from a point, along the wall.
   *
   * The cells of an arch are floor two rooms share and no room's own, so they are dug as a passage is.
   */
  protected open(kind: Opening['kind'], from: DungeonPoint, along: Axis, length: number): void {
    const opening: Opening = {
      kind,
      along,
      x: from.x,
      y: from.y,
      w: along === 'x' ? length : 1,
      h: along === 'y' ? length : 1,
    };
    this.openings.push(opening);
    for (const cell of cellsIn(opening)) {
      this.cells[this.at(cell.x, cell.y)] = kind === 'door' ? DungeonCell.Door : DungeonCell.Corridor;
    }
  }

  protected raisePier(cell: DungeonPoint): void {
    this.piers.push(cell);
    this.cells[this.at(cell.x, cell.y)] = DungeonCell.Rock;
  }

  /** A run of wall opened from end to end as a row of arches, a pier between each and the next. */
  protected openArcade(from: DungeonPoint, along: Axis, length: number): void {
    let at = 0;
    for (const span of archesAcross(length)) {
      if (at > 0) {
        this.raisePier(shifted(from, along, at));
        at++;
      }
      this.open('arch', shifted(from, along, at), along, span);
      at += span;
    }
  }

  /**
   * The piers that have broken off: one of those in every great hall, and now and then another. The one
   * in the corner nearest whoever looks at the board isometrically stands, as the walls beside it would
   * hide it broken.
   */
  protected brokenPiers(): Set<DungeonPoint> {
    return new Set(
      this.halls.flatMap((piers) => {
        const nearest = piers.reduce((near, pier) => (pier.x + pier.y > near.x + near.y ? pier : near));
        const seen = this.shuffled(piers.filter((pier) => pier !== nearest));
        return seen.slice(0, this.rng() < SECOND_STUMP_CHANCE ? 2 : 1);
      })
    );
  }

  /**
   * Leaves off the arches and the doors that no longer have stone to stand against at both their ends, as
   * where a passage was dug past one of them. The way itself stays open.
   */
  protected settleOpenings(): void {
    const isStone = ({ x, y }: DungeonPoint): boolean => this.cells[this.at(x, y)] === DungeonCell.Rock;
    const stands = (opening: Opening): boolean =>
      isStone(shifted(opening, opening.along, -1)) &&
      isStone(shifted(opening, opening.along, Math.max(opening.w, opening.h)));
    for (const opening of this.openings.filter((one) => !stands(one))) {
      this.openings.splice(this.openings.indexOf(opening), 1);
      for (const { x, y } of cellsIn(opening)) this.cells[this.at(x, y)] = DungeonCell.Corridor;
    }
  }

  /** Which room each cell is the floor of, or -1. */
  protected roomMap(): Int16Array {
    const map = new Int16Array(this.cells.length).fill(-1);
    this.rooms.forEach((room, index) => {
      for (const cell of cellsIn(room)) if (this.isFloor(cell.x, cell.y)) map[this.at(cell.x, cell.y)] = index;
    });
    return map;
  }

  /** The rooms a way through a wall opens into, one on either side of it. */
  protected roomsOf(opening: DungeonRect, map: Int16Array): number[] {
    const found = new Set<number>();
    for (const { x, y } of cellsIn(opening)) {
      for (const [dx, dy] of ORTHOGONAL_STEPS) {
        const room = this.isFloor(x + dx, y + dy) ? map[this.at(x + dx, y + dy)] : -1;
        if (room >= 0) found.add(room);
      }
    }
    return [...found].sort((one, two) => one - two);
  }

  /** Which room's floor a cell is, or -1 for stone, a way through, and off the board. */
  protected groundAt(map: Int16Array, x: number, y: number): number {
    return this.isFloor(x, y) ? map[this.at(x, y)] : -1;
  }

  /** The stretches of unbroken wall with one room all the way along one side and another along the other. */
  protected sharedWalls(map: Int16Array): SharedWall[] {
    const walls: SharedWall[] = [];
    for (const along of ['x', 'y'] as const) {
      const lines = along === 'x' ? this.height : this.width;
      const length = along === 'x' ? this.width : this.height;
      for (let line = 1; line < lines - 1; line++) {
        let run: SharedWall | null = null;
        for (let at = 0; at < length; at++) {
          const cell = along === 'x' ? { x: at, y: line } : { x: line, y: at };
          const [dx, dy] = along === 'x' ? [0, 1] : [1, 0];
          const solid = this.cells[this.at(cell.x, cell.y)] === DungeonCell.Rock;
          const one = this.groundAt(map, cell.x - dx, cell.y - dy);
          const two = this.groundAt(map, cell.x + dx, cell.y + dy);
          if (!solid || one < 0 || two < 0 || one === two) {
            run = null;
            continue;
          }
          if (run && run.rooms[0] === one && run.rooms[1] === two) run.cells.push(cell);
          else walls.push((run = { rooms: [one, two], along, cells: [cell] }));
        }
      }
    }
    return walls;
  }

  /** The rooms that open into one another, each two of them once. */
  protected joins(map: Int16Array): [number, number][] {
    const joined: [number, number][] = [];
    for (const opening of this.openings) {
      const [one, two] = this.roomsOf(opening, map);
      if (two === undefined || joined.some(([first, second]) => first === one && second === two)) continue;
      joined.push([one, two]);
    }
    return joined;
  }

  /** How many ways through lie between each room and every other, by the ways opened so far. */
  protected stepsBetween(map: Int16Array): number[][] {
    const beside = this.rooms.map(() => new Set<number>());
    for (const [one, two] of this.joins(map)) {
      beside[one].add(two);
      beside[two].add(one);
    }
    return this.rooms.map((_, from) => {
      const steps = new Array<number>(this.rooms.length).fill(-1);
      steps[from] = 0;
      const queue = [from];
      for (const room of queue) {
        for (const next of beside[room]) {
          if (steps[next] >= 0) continue;
          steps[next] = steps[room] + 1;
          queue.push(next);
        }
      }
      return steps;
    });
  }

  /** Hangs a door here and there where two rooms share a wall and no way, oftener where they are a long walk apart. */
  protected openLoops(): void {
    const map = this.roomMap();
    const steps = this.stepsBetween(map);
    const joined = new Set<string>();
    for (const wall of this.sharedWalls(map)) {
      const [one, two] = wall.rooms;
      const apart = steps[one][two];
      const key = `${Math.min(one, two)}:${Math.max(one, two)}`;
      if (apart < 2 || joined.has(key)) continue;
      const doors = wall.cells.filter((cell) => (wall.along === 'x' ? cell.x : cell.y) % 2 === 1);
      if (doors.length < 1 || this.rng() >= (apart > 2 ? LOOP_FAR_CHANCE : LOOP_NEAR_CHANCE)) continue;
      joined.add(key);
      this.open('door', this.pick(doors), wall.along, 1);
    }
  }

  /**
   * The walls between two rooms that have fallen in, or are opened to be seen through but not walked
   * through, so many of each to so many rooms that hardly a floor is without them. Those long enough to
   * have wall left at either end come first, and of those the ones between rooms a longer walk apart, as
   * they show a place there is yet a way to be found to; no wall has two.
   */
  protected openWalls(map: Int16Array): DungeonStone[] {
    const steps = this.stepsBetween(map);
    const worked = new Set([...this.grates, ...this.piers].map(({ x, y }) => this.at(x, y)));
    const worth = ({ rooms: [one, two], cells }: SharedWall) =>
      (cells.length >= WHOLE_WALL ? 2 : 0) + ((steps[one]?.[two] ?? 0) >= 2 ? 1 : 0);
    const walls = this.shuffled(
      this.sharedWalls(map).filter(
        ({ cells }) => cells.length >= SHORT_WALL && !cells.some(({ x, y }) => worked.has(this.at(x, y)))
      )
    ).sort((one, other) => worth(other) - worth(one));
    const ruins = Math.max(LEAST_RUINS, Math.round(this.rooms.length / ROOMS_A_RUIN));
    const windows = Math.max(1, Math.round(this.rooms.length / ROOMS_A_WINDOW));
    const wanted = Array.from({ length: Math.max(ruins, windows) }, (_, index) => [
      ...(index < ruins ? (['ruin'] as const) : []),
      ...(index < windows ? (['window'] as const) : []),
    ]).flat();
    return wanted.slice(0, walls.length).flatMap((kind, index) => {
      const { cells } = walls[index];
      const look = kind === 'window' && this.rng() < BARRED_CHANCE ? 'grate' : kind;
      const left = cells.length >= WHOLE_WALL ? 1 : 0;
      const wide = Math.max(1, Math.min(cells.length - 2, look === 'ruin' ? 1 : 1 + this.roll(3)));
      const from = left + this.roll(cells.length - 2 * left - wide + 1);
      return cells.slice(from, from + wide).map((cell) => ({ ...cell, look }));
    });
  }

  /**
   * The room the party comes into: of those a party has room to stand in, the furthest walk from the
   * first great hall, so that the way to the heart of the place leads through it.
   */
  protected entranceRoom(map: Int16Array): number {
    const steps = this.stepsBetween(map)[0];
    let best = 0;
    this.rooms.forEach((room, index) => {
      if (this.great.has(room) || room.w * room.h < ENTRANCE_LEAST_CELLS) return;
      if (best === 0 || steps[index] > steps[best]) best = index;
    });
    return best;
  }

  protected finished(): DungeonLayout {
    const entrance = this.entranceRoom(this.roomMap());
    this.rooms.unshift(...this.rooms.splice(entrance, 1));
    const map = this.roomMap();
    const windows = this.openWalls(map);
    const broken = this.brokenPiers();
    const doors: DungeonDoor[] = [];
    const arches: DungeonArch[] = [];
    for (const opening of this.openings) {
      const rooms = this.roomsOf(opening, map);
      if (opening.kind === 'arch') arches.push({ x: opening.x, y: opening.y, w: opening.w, h: opening.h });
      else doors.push({ x: opening.x, y: opening.y, rooms, locked: false });
    }
    const opened = new Set(this.openings.flatMap((opening) => cellsIn(opening).map(({ x, y }) => this.at(x, y))));
    const stones: DungeonStone[] = [
      ...this.piers.map((cell) => ({ ...cell, look: broken.has(cell) ? ('stump' as const) : ('pier' as const) })),
      ...this.grates
        .filter(({ x, y }) => !opened.has(this.at(x, y)))
        .map((cell) => ({ ...cell, look: 'grate' as const })),
      ...windows,
    ];
    const rooms: DungeonRoom[] = this.rooms.map((room, index) => ({ ...room, index, role: DungeonRoomRole.Chamber }));
    const middle = { x: rooms[0].x + Math.floor(rooms[0].w / 2), y: rooms[0].y + Math.floor(rooms[0].h / 2) };
    return {
      width: this.width,
      height: this.height,
      cells: this.cells,
      rooms,
      doors: doors.sort((one, two) => this.at(one.x, one.y) - this.at(two.x, two.y)),
      doorLeaves: [],
      links: this.joins(map),
      entrance: middle,
      exit: middle,
      mouth: null,
      keyRoomIndex: -1,
      arches,
      stones,
      seed: this.seed,
    };
  }
}

/**
 * A floor of rooms with passages between them, each passage one from a room to another or to a place where
 * passages cross, which is no room. A passage is ground of its own beside a wall, as a room is, so that the
 * walls between the two may fall in or be opened too.
 */
export abstract class TunnelledMasonry extends Masonry {
  protected readonly passages: (readonly [DungeonRect, DungeonRect])[] = [];

  protected override groundAt(map: Int16Array, x: number, y: number): number {
    const inside = x >= 0 && y >= 0 && x < this.width && y < this.height;
    if (inside && this.cells[this.at(x, y)] === DungeonCell.Corridor) return this.rooms.length;
    return super.groundAt(map, x, y);
  }

  /** The rooms a passage leads from one to the other of, by way of any crossings between. */
  protected override joins(): [number, number][] {
    const beside = (place: DungeonRect): DungeonRect[] =>
      this.passages.flatMap(([one, two]) => (one === place ? [two] : two === place ? [one] : []));
    return this.rooms.flatMap((room, index) => {
      const seen = new Set([room]);
      const queue = beside(room);
      const found: [number, number][] = [];
      for (const place of queue) {
        if (seen.has(place)) continue;
        seen.add(place);
        const next = this.rooms.indexOf(place);
        if (next < 0) queue.push(...beside(place));
        else if (next > index) found.push([index, next]);
      }
      return found;
    });
  }
}

/**
 * A floor with the rock past its outer walls cut away, a wall left about all that is dug. It is cut to even
 * lines, so on a board of hexes no cell of it lies differently for it.
 */
export function trimmed(layout: DungeonLayout): DungeonLayout {
  const dug = { left: layout.width, top: layout.height, right: 0, bottom: 0 };
  layout.cells.forEach((cell, at) => {
    if (cell === DungeonCell.Rock) return;
    const [x, y] = [at % layout.width, Math.floor(at / layout.width)];
    dug.left = Math.min(dug.left, x);
    dug.top = Math.min(dug.top, y);
    dug.right = Math.max(dug.right, x);
    dug.bottom = Math.max(dug.bottom, y);
  });
  const left = Math.max(0, dug.left - 1) & ~1;
  const top = Math.max(0, dug.top - 1) & ~1;
  const width = Math.min(layout.width, dug.right + 2) - left;
  const height = Math.min(layout.height, dug.bottom + 2) - top;
  const cells = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const from = (y + top) * layout.width + left;
    cells.set(layout.cells.subarray(from, from + width), y * width);
  }
  const moved = <T extends DungeonPoint>(at: T): T => ({ ...at, x: at.x - left, y: at.y - top });
  return {
    ...layout,
    width,
    height,
    cells,
    rooms: layout.rooms.map(moved),
    doors: layout.doors.map(moved),
    arches: layout.arches?.map(moved),
    stones: layout.stones?.map(moved),
    entrance: moved(layout.entrance),
    exit: moved(layout.exit),
  };
}

export function cellsIn(rect: DungeonRect): DungeonPoint[] {
  const cells: DungeonPoint[] = [];
  for (let dy = 0; dy < rect.h; dy++) {
    for (let dx = 0; dx < rect.w; dx++) cells.push({ x: rect.x + dx, y: rect.y + dy });
  }
  return cells;
}

export function shifted(from: DungeonPoint, along: Axis, by: number): DungeonPoint {
  return along === 'x' ? { x: from.x + by, y: from.y } : { x: from.x, y: from.y + by };
}

/** How a run of wall is opened as a row of arches: how many cells each spans, a cell of pier between each and the next. */
export function archesAcross(length: number): number[] {
  if (length <= 3) return [length];
  const count = Math.ceil((length + 1) / 4);
  const spans = new Array<number>(count).fill(Math.floor((length - (count - 1)) / count));
  let left = length - (count - 1) - spans.reduce((sum, span) => sum + span, 0);
  for (let at = Math.floor(count / 2); left > 0; at = (at + 1) % count, left--) spans[at]++;
  return spans;
}

/**
 * The stone no part of the place touches, each cell as 1: rock with no open ground beside it, nor at its
 * corners. A place whose walls are drawn no thicker than they stand is built without it, with nothing
 * past its walls.
 */
export function buriedRock(layout: Pick<DungeonLayout, 'width' | 'height' | 'cells'>): Uint8Array {
  const { width, height, cells } = layout;
  const buried = new Uint8Array(cells.length);
  for (let index = 0; index < cells.length; index++) {
    if (cells[index] !== DungeonCell.Rock) continue;
    const x = index % width;
    const y = Math.floor(index / width);
    const touched = SQUARE_STEPS_WITH_CORNERS.some(([dx, dy]) => {
      const nx = x + dx;
      const ny = y + dy;
      return nx >= 0 && ny >= 0 && nx < width && ny < height && cells[ny * width + nx] !== DungeonCell.Rock;
    });
    if (!touched) buried[index] = 1;
  }
  return buried;
}
