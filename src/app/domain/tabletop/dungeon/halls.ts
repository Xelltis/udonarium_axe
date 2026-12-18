import {
  DungeonCell,
  type DungeonLayout,
  type DungeonPoint,
  type DungeonRect,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import {
  type Axis,
  Masonry,
  type MasonryRequest,
  odd,
  other,
  shifted,
  trimmed,
} from '@axe/domain/tabletop/dungeon/masonry';

/** The board a place of halls is dug on, for the fewest rooms it is asked for and for each one more. */
const BOARD = { width: 21, height: 15, widerBy: 1.4, tallerBy: 1.1 };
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

/** The board a floor of halls is dug on. */
export function hallBoardFor(roomCount: number): { width: number; height: number } {
  return {
    width: Math.round(BOARD.width + roomCount * BOARD.widerBy),
    height: Math.round(BOARD.height + roomCount * BOARD.tallerBy),
  };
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
export function generateHalls(request: MasonryRequest, rng: () => number): DungeonLayout {
  return new Mason(request, rng).build();
}

class Mason extends Masonry {
  constructor(
    private readonly request: MasonryRequest,
    rng: () => number
  ) {
    super(Math.max(HALL_SIDE + 2, odd(request.width)), Math.max(HALL_SIDE + 2, odd(request.height)), request.seed, rng);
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
}
