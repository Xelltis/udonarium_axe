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

/** What a floor of halls is asked for: the board, how many rooms, and the seed it is to be written down with. */
export interface HallsRequest {
  /** The most board there is to dig, of which no more is kept than the place takes up. */
  width: number;
  height: number;
  roomCount: number;
  seed: number;
}

/** How long a side of a great hall is, and where its piers stand in from its walls. */
const HALL_SIDE = 9;
const HALL_PIER_INSET = 2;
/** How wide the nave between two great halls is, and the longest one is made. */
const NAVE_WIDTH = 5;
const NAVE_LONGEST = 11;
/** The sides a room may have, the likelier ones said more than once. */
const ROOM_SIDES: readonly number[] = [3, 5, 5, 5, 7, 7, 7, 9];
/** The least floor a room is dug with. */
const ROOM_LEAST_CELLS = 15;
/** The shortest side that is parted in two, leaving three cells either side of the wall between. */
const PARTED_LEAST = 7;
/** How much of what is asked for is budded in pairs, and how much is there before the large ones are parted. */
const PAIRED_SHARE = 0.5;
const BUDDED_SHARE = 0.8;
/** How many times a room is tried at each side before that side is given up. */
const BUD_TRIES = 6;
/** Of how many places tried at random for one more room the snuggest is taken, and how many more are tried where none fits. */
const SNUG_TRIES = 40;
const LATE_ROUNDS = 12;

const BUD_ARCH_CHANCE = 0.3;
const PART_ARCADE_CHANCE = 0.25;
const PART_GRATE_CHANCE = 0.25;
const PART_OPEN_CHANCE = 1 / 6;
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
/** How likely a second of the piers of a great hall has broken off, beside the one that always has. */
const SECOND_STUMP_CHANCE = 0.4;

type Axis = 'x' | 'y';

/** A way through a wall two rooms share: one cell of it for a door, or a run of them for an arch. */
interface Opening extends DungeonRect {
  kind: 'door' | 'arch';
}

/** A stretch of wall with a room on either side of it all the way along. */
interface SharedWall {
  rooms: [number, number];
  /** The way the wall runs. */
  along: Axis;
  cells: DungeonPoint[];
}

function odd(value: number): number {
  return value % 2 === 0 ? value - 1 : value;
}

function other(axis: Axis): Axis {
  return axis === 'x' ? 'y' : 'x';
}

/**
 * Digs the floor of a place of halls, as a cathedral has under it.
 *
 * One to three great halls stand in a line, each held up by four piers and joined to the next by a nave
 * entered under arches, and rooms bud off their sides, and off the sides of those, in pairs facing each
 * other across them as often as not. A room shares the wall it buds through, so a wall is never more
 * than a cell thick and a door in it opens from one room straight into another; there are no passages.
 * The larger rooms are parted by a wall, a row of arches or iron grates, each side of the parting a room
 * of its own, and a few doors are hung where two rooms far apart on foot share a wall, so that there is
 * more than one way round.
 *
 * Everything is laid on a lattice: the walls stand on the even lines of the board and the rooms between
 * them have odd sides, so that a wall meets another wall, and never a doorway, at its ends.
 */
export function generateHalls(request: HallsRequest, rng: () => number): DungeonLayout {
  return new Mason(request, rng).build();
}

class Mason {
  private readonly width: number;
  private readonly height: number;
  private readonly cells: Uint8Array;
  private readonly rooms: DungeonRect[] = [];
  /** The rooms the great halls and the naves are, which are never parted. */
  private readonly great = new Set<DungeonRect>();
  private readonly openings: Opening[] = [];
  private readonly piers: DungeonPoint[] = [];
  /** The piers each great hall is held up by. */
  private readonly halls: DungeonPoint[][] = [];
  private readonly grates: DungeonPoint[] = [];

  constructor(
    private readonly request: HallsRequest,
    private readonly rng: () => number
  ) {
    this.width = Math.max(HALL_SIDE + 2, odd(request.width));
    this.height = Math.max(HALL_SIDE + 2, odd(request.height));
    this.cells = new Uint8Array(this.width * this.height);
  }

  /** The whole floor dug, on a board no larger than it needs. */
  build(): DungeonLayout {
    const wanted = this.request.roomCount;
    const queue = this.raiseHalls();
    const paired = Math.max(this.rooms.length + 1, Math.ceil(wanted * PAIRED_SHARE));
    for (let at = 0; at < queue.length && this.rooms.length < paired; at++) {
      queue.push(...this.budBothSides(queue[at].room, queue[at].axis, paired));
    }
    this.budAnywhere(Math.ceil(wanted * BUDDED_SHARE));
    this.partRooms(wanted);
    this.budAnywhere(wanted);
    this.openLoops();
    return trimmed(this.finished());
  }

  private roll(limit: number): number {
    return Math.floor(this.rng() * limit);
  }

  private pick<T>(choices: readonly T[]): T {
    return choices[this.roll(choices.length)];
  }

  private shuffled<T>(things: readonly T[]): T[] {
    const order = [...things];
    for (let last = order.length - 1; last > 0; last--) {
      const other = this.roll(last + 1);
      [order[last], order[other]] = [order[other], order[last]];
    }
    return order;
  }

  private at(x: number, y: number): number {
    return y * this.width + x;
  }

  private isFloor(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height && this.cells[this.at(x, y)] === DungeonCell.Room;
  }

  private dig(room: DungeonRect): DungeonRect {
    for (let y = room.y; y < room.y + room.h; y++) {
      for (let x = room.x; x < room.x + room.w; x++) this.cells[this.at(x, y)] = DungeonCell.Room;
    }
    this.rooms.push(room);
    return room;
  }

  /** Whether a room may be dug there: on the board inside its outer wall, its own walls cut through nothing. */
  private fits(room: DungeonRect): boolean {
    if (room.x < 1 || room.y < 1 || room.x + room.w > this.width - 1 || room.y + room.h > this.height - 1) return false;
    for (let y = room.y - 1; y <= room.y + room.h; y++) {
      for (let x = room.x - 1; x <= room.x + room.w; x++) {
        if (this.cells[this.at(x, y)] !== DungeonCell.Rock) return false;
      }
    }
    return true;
  }

  /**
   * Opens a way through a wall: a run of cells from a point, along the wall.
   *
   * The cells of an arch are floor two rooms share and no room's own, so they are dug as a passage is.
   */
  private open(kind: Opening['kind'], from: DungeonPoint, along: Axis, length: number): void {
    const opening: Opening = {
      kind,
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

  /**
   * The great halls in a line down the middle of the board, and the naves between them, each with the
   * way it is budded first: across the line.
   */
  private raiseHalls(): { room: DungeonRect; axis: Axis }[] {
    const axis: Axis = this.height >= 3 * HALL_SIDE && this.rng() < 0.35 ? 'y' : 'x';
    const long = axis === 'x' ? this.width : this.height;
    const across = axis === 'x' ? this.height : this.width;
    const most = Math.max(1, Math.floor((long - 2 + 5) / (HALL_SIDE + 5)));
    const count = Math.min(most, this.request.roomCount < 5 ? 1 : this.request.roomCount < 12 ? 2 : 2 + this.roll(2));
    const spare = long - 2 - count * HALL_SIDE;
    const longest = count > 1 ? Math.min(NAVE_LONGEST, odd(Math.floor(spare / (count - 1)) - 2)) : 0;
    const nave = count > 1 ? 3 + 2 * this.roll((longest - 3) / 2 + 1) : 0;
    const taken = count * HALL_SIDE + (count - 1) * (nave + 2);
    const start = 1 + 2 * this.roll(Math.floor((long - 2 - taken) / 2) + 1);
    const middle = odd(Math.floor((across - HALL_SIDE) / 2));
    const sway = Math.floor(Math.min(middle - 1, 4) / 2);
    const side = middle + 2 * (this.roll(2 * sway + 1) - sway);

    const made: { room: DungeonRect; axis: Axis }[] = [];
    const put = (from: number, length: number, aside: number, wide: number): DungeonRect => {
      const room = axis === 'x' ? { x: from, y: aside, w: length, h: wide } : { x: aside, y: from, w: wide, h: length };
      this.dig(room);
      this.great.add(room);
      made.push({ room, axis: other(axis) });
      return room;
    };
    for (let index = 0; index < count; index++) {
      const from = start + index * (HALL_SIDE + nave + 2);
      if (index > 0) {
        const inset = side + (HALL_SIDE - NAVE_WIDTH) / 2;
        put(from - nave - 1, nave, inset, NAVE_WIDTH);
        for (const wall of [from - nave - 2, from - 1]) {
          this.openArcade(axis === 'x' ? { x: wall, y: inset } : { x: inset, y: wall }, other(axis), NAVE_WIDTH);
        }
      }
      this.raisePiers(put(from, HALL_SIDE, side, HALL_SIDE));
    }
    return made;
  }

  private raisePiers(hall: DungeonRect): void {
    const [left, right] = [hall.x + HALL_PIER_INSET, hall.x + hall.w - 1 - HALL_PIER_INSET];
    const [top, foot] = [hall.y + HALL_PIER_INSET, hall.y + hall.h - 1 - HALL_PIER_INSET];
    const piers = [left, right].flatMap((x) => [top, foot].map((y) => ({ x, y })));
    for (const pier of piers) this.raisePier(pier);
    this.halls.push(piers);
  }

  /**
   * The piers that have broken off: one of those in every great hall, and now and then another. The one
   * in the corner nearest whoever looks at the board isometrically stands, as the walls beside it would
   * hide it broken.
   */
  private brokenPiers(): Set<DungeonPoint> {
    return new Set(
      this.halls.flatMap((piers) => {
        const nearest = piers.reduce((near, pier) => (pier.x + pier.y > near.x + near.y ? pier : near));
        const seen = this.shuffled(piers.filter((pier) => pier !== nearest));
        return seen.slice(0, this.rng() < SECOND_STUMP_CHANCE ? 2 : 1);
      })
    );
  }

  private raisePier(cell: DungeonPoint): void {
    this.piers.push(cell);
    this.cells[this.at(cell.x, cell.y)] = DungeonCell.Rock;
  }

  /** A run of wall opened from end to end as a row of arches, a pier between each and the next. */
  private openArcade(from: DungeonPoint, along: Axis, length: number): void {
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
   * Buds a room off each of two facing sides of a room, the two alike as often as not, and answers those
   * dug with the way each is to be budded next: across, mostly.
   */
  private budBothSides(parent: DungeonRect, axis: Axis, wanted: number): { room: DungeonRect; axis: Axis }[] {
    const made: { room: DungeonRect; axis: Axis }[] = [];
    let twin: { room: DungeonRect; off: number } | null = null;
    for (const before of [true, false]) {
      if (this.rooms.length >= wanted) break;
      const alike: { w: number; h: number; off: number } | null =
        twin && this.rng() < 0.6 ? { w: twin.room.w, h: twin.room.h, off: twin.off } : null;
      const room = this.budAside(parent, axis, before, BUD_TRIES, alike);
      if (!room) continue;
      twin = { room, off: axis === 'x' ? room.y - parent.y : room.x - parent.x };
      made.push({ room, axis: this.rng() < 0.8 ? other(axis) : axis });
    }
    return made;
  }

  /**
   * Digs a room against one side of another and opens a way between them, or answers null where none of
   * the sizes tried fits.
   */
  private budAside(
    parent: DungeonRect,
    axis: Axis,
    before: boolean,
    tries: number,
    alike: { w: number; h: number; off: number } | null
  ): DungeonRect | null {
    for (let attempt = 0; attempt < tries; attempt++) {
      const room = this.roomAside(parent, axis, before, attempt === 0 ? alike : null);
      if (!room) continue;
      this.dig(room);
      this.openBetween(parent, room, axis, before);
      return room;
    }
    return null;
  }

  /** A room that would fit against one side of another, sharing at least three cells of wall with it, or null. */
  private roomAside(
    parent: DungeonRect,
    axis: Axis,
    before: boolean,
    alike: { w: number; h: number; off: number } | null = null
  ): DungeonRect | null {
    const w = alike?.w ?? this.pick(ROOM_SIDES);
    const h = alike?.h ?? this.pick(ROOM_SIDES);
    if (w * h < ROOM_LEAST_CELLS) return null;
    const side = axis === 'x' ? parent.h : parent.w;
    const least = 3 - (axis === 'x' ? h : w);
    const off = alike?.off ?? least + 2 * this.roll((side - 3 - least) / 2 + 1);
    const room: DungeonRect =
      axis === 'x'
        ? { x: before ? parent.x - 1 - w : parent.x + parent.w + 1, y: parent.y + off, w, h }
        : { x: parent.x + off, y: before ? parent.y - 1 - h : parent.y + parent.h + 1, w, h };
    return this.fits(room) ? room : null;
  }

  /** Opens a door or, where there is the wall for it, a wide arch in the wall a room was budded through. */
  private openBetween(parent: DungeonRect, room: DungeonRect, axis: Axis, before: boolean): void {
    const along = other(axis);
    const from = along === 'y' ? Math.max(parent.y, room.y) : Math.max(parent.x, room.x);
    const to =
      along === 'y' ? Math.min(parent.y + parent.h, room.y + room.h) : Math.min(parent.x + parent.w, room.x + room.w);
    const shared = to - from;
    const wall =
      axis === 'x' ? (before ? parent.x - 1 : parent.x + parent.w) : before ? parent.y - 1 : parent.y + parent.h;
    const at = (place: number): DungeonPoint => (axis === 'x' ? { x: wall, y: place } : { x: place, y: wall });
    if (shared >= 5 && this.rng() < BUD_ARCH_CHANCE) {
      this.open('arch', at(from + 1 + 2 * this.roll((shared - 5) / 2 + 1)), along, 3);
      return;
    }
    this.open('door', at(from + 2 * this.roll((shared - 1) / 2 + 1)), along, 1);
  }

  /**
   * Buds rooms off whichever side will take one until there are as many as asked for, or none will. Each
   * goes, of many places tried, where most of its wall is shared with rooms there already, so that the
   * place fills in round its halls and does not straggle.
   */
  private budAnywhere(wanted: number): void {
    for (let round = 0; round < LATE_ROUNDS && this.rooms.length < wanted; round++) {
      let best: { parent: DungeonRect; room: DungeonRect; axis: Axis; before: boolean } | null = null;
      let snuggest = 0;
      for (let attempt = 0; attempt < SNUG_TRIES; attempt++) {
        const parent = this.pick(this.rooms);
        const axis: Axis = this.rng() < 0.5 ? 'x' : 'y';
        const before = this.rng() < 0.5;
        const room = this.roomAside(parent, axis, before);
        const snug = room ? this.sharedShare(room) : 0;
        if (!room || snug <= snuggest) continue;
        best = { parent, room, axis, before };
        snuggest = snug;
      }
      if (!best) continue;
      round = -1;
      this.dig(best.room);
      this.openBetween(best.parent, best.room, best.axis, best.before);
    }
  }

  /** How much of the wall round a room not dug yet would be shared with the rooms there are, from 0 to 1. */
  private sharedShare(room: DungeonRect): number {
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

  /** Parts the larger rooms in two, largest first, until there are as many rooms as asked for. */
  private partRooms(wanted: number): void {
    const large = this.rooms.filter((room) => !this.great.has(room) && Math.max(room.w, room.h) >= PARTED_LEAST);
    large.sort((one, two) => two.w * two.h - one.w * one.h);
    for (const room of large) {
      if (this.rooms.length >= wanted) return;
      this.part(room);
    }
  }

  /**
   * Parts a room by a wall across its longer way, on one of the even lines with three cells or more left
   * either side, and not where the wall would end in an arch. The wall is stone with a door in it, or a
   * way left open under an arch, or iron grates with a door, or a row of arches from end to end.
   */
  private part(room: DungeonRect): void {
    const along: Axis = room.w >= room.h ? 'y' : 'x';
    const length = along === 'y' ? room.h : room.w;
    const breadth = along === 'y' ? room.w : room.h;
    const from = (cut: number): DungeonPoint =>
      along === 'y' ? { x: room.x + cut, y: room.y } : { x: room.x, y: room.y + cut };
    const lines: number[] = [];
    for (let cut = 3; cut <= breadth - 4; cut += 2) {
      const ends = [shifted(from(cut), along, -1), shifted(from(cut), along, length)];
      if (ends.every((end) => this.cells[this.at(end.x, end.y)] === DungeonCell.Rock)) lines.push(cut);
    }
    if (lines.length < 1) return;
    const cut = this.pick(lines);
    const start = from(cut);
    for (let at = 0; at < length; at++) {
      const cell = shifted(start, along, at);
      this.cells[this.at(cell.x, cell.y)] = DungeonCell.Rock;
    }
    const kind = this.rng();
    if (kind < PART_ARCADE_CHANCE) {
      this.openArcade(start, along, length);
    } else {
      if (kind < PART_ARCADE_CHANCE + PART_GRATE_CHANCE) {
        for (let at = 0; at < length; at++) this.grates.push(shifted(start, along, at));
      }
      if (length >= 5 && this.rng() < PART_OPEN_CHANCE) {
        this.open('arch', shifted(start, along, 1 + 2 * this.roll((length - 5) / 2 + 1)), along, 3);
      } else {
        this.open('door', shifted(start, along, 2 * this.roll((length - 1) / 2 + 1)), along, 1);
      }
    }
    const beyond =
      along === 'y'
        ? { x: room.x + cut + 1, y: room.y, w: breadth - cut - 1, h: length }
        : { x: room.x, y: room.y + cut + 1, w: length, h: breadth - cut - 1 };
    if (along === 'y') room.w = cut;
    else room.h = cut;
    this.rooms.push(beyond);
  }

  /** Which room each cell is the floor of, or -1. */
  private roomMap(): Int16Array {
    const map = new Int16Array(this.cells.length).fill(-1);
    this.rooms.forEach((room, index) => {
      for (const cell of cellsIn(room)) if (this.isFloor(cell.x, cell.y)) map[this.at(cell.x, cell.y)] = index;
    });
    return map;
  }

  /** The rooms a way through a wall opens into, one on either side of it. */
  private roomsOf(opening: DungeonRect, map: Int16Array): number[] {
    const found = new Set<number>();
    for (const { x, y } of cellsIn(opening)) {
      for (const [dx, dy] of ORTHOGONAL_STEPS) {
        const room = this.isFloor(x + dx, y + dy) ? map[this.at(x + dx, y + dy)] : -1;
        if (room >= 0) found.add(room);
      }
    }
    return [...found].sort((one, two) => one - two);
  }

  /** The stretches of unbroken wall with one room all the way along one side and another along the other. */
  private sharedWalls(map: Int16Array): SharedWall[] {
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
          const one = this.isFloor(cell.x - dx, cell.y - dy) ? map[this.at(cell.x - dx, cell.y - dy)] : -1;
          const two = this.isFloor(cell.x + dx, cell.y + dy) ? map[this.at(cell.x + dx, cell.y + dy)] : -1;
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

  /** How many ways through lie between each room and every other, by the ways opened so far. */
  private stepsBetween(map: Int16Array): number[][] {
    const beside = this.rooms.map(() => new Set<number>());
    for (const opening of this.openings) {
      const [one, two] = this.roomsOf(opening, map);
      if (two === undefined) continue;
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
  private openLoops(): void {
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
  private openWalls(map: Int16Array): DungeonStone[] {
    const steps = this.stepsBetween(map);
    const worked = new Set([...this.grates, ...this.piers].map(({ x, y }) => this.at(x, y)));
    const worth = ({ rooms: [one, two], cells }: SharedWall) =>
      (cells.length >= WHOLE_WALL ? 2 : 0) + (steps[one][two] >= 2 ? 1 : 0);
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
  private entranceRoom(map: Int16Array): number {
    const steps = this.stepsBetween(map)[0];
    let best = 0;
    this.rooms.forEach((room, index) => {
      if (this.great.has(room) || room.w * room.h < ROOM_LEAST_CELLS) return;
      if (best === 0 || steps[index] > steps[best]) best = index;
    });
    return best;
  }

  private finished(): DungeonLayout {
    const entrance = this.entranceRoom(this.roomMap());
    this.rooms.unshift(...this.rooms.splice(entrance, 1));
    const map = this.roomMap();
    const windows = this.openWalls(map);
    const broken = this.brokenPiers();
    const doors: DungeonDoor[] = [];
    const arches: DungeonArch[] = [];
    const links: [number, number][] = [];
    for (const opening of this.openings) {
      const rooms = this.roomsOf(opening, map);
      if (rooms.length === 2 && !links.some(([one, two]) => one === rooms[0] && two === rooms[1])) {
        links.push([rooms[0], rooms[1]]);
      }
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
      links,
      entrance: middle,
      exit: middle,
      mouth: null,
      keyRoomIndex: -1,
      arches,
      stones,
      seed: this.request.seed,
    };
  }
}

/**
 * A floor with the rock past its outer walls cut away. It is cut to the even lines its walls stand on,
 * so on a board of hexes no cell of it lies differently for it.
 */
function trimmed(layout: DungeonLayout): DungeonLayout {
  const left = Math.min(...layout.rooms.map((room) => room.x)) - 1;
  const top = Math.min(...layout.rooms.map((room) => room.y)) - 1;
  const width = Math.max(...layout.rooms.map((room) => room.x + room.w)) + 1 - left;
  const height = Math.max(...layout.rooms.map((room) => room.y + room.h)) + 1 - top;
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

function cellsIn(rect: DungeonRect): DungeonPoint[] {
  const cells: DungeonPoint[] = [];
  for (let dy = 0; dy < rect.h; dy++) {
    for (let dx = 0; dx < rect.w; dx++) cells.push({ x: rect.x + dx, y: rect.y + dy });
  }
  return cells;
}

function shifted(from: DungeonPoint, along: Axis, by: number): DungeonPoint {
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
