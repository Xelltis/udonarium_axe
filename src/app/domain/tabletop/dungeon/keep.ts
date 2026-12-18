import { ORTHOGONAL_STEPS } from '@axe/domain/tabletop/cell-steps';
import {
  DungeonCell,
  type DungeonLayout,
  type DungeonPoint,
  type DungeonRect,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { type Axis, cellsIn, Masonry, type MasonryRequest, other, trimmed } from '@axe/domain/tabletop/dungeon/masonry';

/** The hall at the heart of a keep, its two sides, and how far its piers stand in from its walls. */
const HEART = { w: 13, h: 9 };
const PIER_INSET = 2;
/** The sides a room may have, the likelier ones said more than once, and of those one set on the middle line. */
const ROOM_SIDES: readonly number[] = [5, 5, 7, 7, 7, 9, 9];
const MIDDLE_SIDES: readonly number[] = [5, 5, 9];
/**
 * The least side of a room that has its corners cut off or is held up by piers, of one that has them cut deep,
 * and how likely each is.
 */
const GREAT_LEAST = 7;
const DEEP_CUT_LEAST = 9;
const CUT_CHANCE = 0.45;
const PIERED_CHANCE = 0.5;
/** How likely a wall is opened under an arch and not by a door, where it is long enough for one. */
const ARCH_CHANCE = 0.45;
/** Of how many places tried at random for more rooms the snuggest is taken, and how often more are tried where none fits. */
const SNUG_TRIES = 60;
const LATE_ROUNDS = 10;
/** How likely two rooms a long walk apart that share a wall are given a door, with those that mirror them. */
const LOOP_CHANCE = 0.4;

/**
 * The least board a keep is dug on: the hall at its heart with a room of the least side on the line through it
 * either way, each with its wall and one of rock beyond it.
 */
const LEAST_BOARD = { width: HEART.w + 2 * (ROOM_SIDES[0] + 2), height: HEART.h + 2 * (ROOM_SIDES[0] + 2) };

/** The board a keep of so many rooms is dug on. */
export function keepBoardFor(roomCount: number): { width: number; height: number } {
  return {
    width: keepSide(Math.max(LEAST_BOARD.width, Math.round(21 + roomCount * 1.75)), LEAST_BOARD.width),
    height: keepSide(Math.max(LEAST_BOARD.height, Math.round(15 + roomCount * 1.3)), LEAST_BOARD.height),
  };
}

/**
 * The side of the board a keep is dug on, for a board of this side asked for: no longer than that and no shorter
 * than the least, such that the hall at the heart of the board has its walls on the even lines, as all walls stand.
 */
function keepSide(asked: number, least: number): number {
  return Math.max(least, asked - ((((asked - 3) % 4) + 4) % 4));
}

/**
 * Digs the floor of a keep, which is the same to the left as to the right of its middle and to the north as
 * to the south of it.
 *
 * A hall held up by piers lies at its heart. Rooms lie on the two lines through it, and others bud off them
 * in fours, each the mirror of the rest, until there are about as many as asked for; a few large ones have
 * their corners cut off. They share their walls and open straight into one another, under arches or by
 * doors, and where one is opened so are those that mirror it. Only what time has done to the place, the
 * walls fallen in and the piers broken off, is not the same on both sides.
 */
export function generateKeep(request: MasonryRequest, rng: () => number): DungeonLayout {
  return new Castellan(request, rng).build();
}

class Castellan extends Masonry {
  /** Every room with those that mirror it. */
  private readonly groups: DungeonRect[][] = [];

  constructor(
    private readonly request: MasonryRequest,
    rng: () => number
  ) {
    super(keepSide(request.width, LEAST_BOARD.width), keepSide(request.height, LEAST_BOARD.height), request.seed, rng);
  }

  build(): DungeonLayout {
    this.raiseHeart();
    for (const axis of this.shuffled(['x', 'y'] as const)) this.raiseWing(axis);
    this.budInFours();
    this.openMirroredLoops();
    this.cutCorners();
    return trimmed(this.finished());
  }

  /** A thing on the board with all that mirror it, each once, itself the first. */
  private mirrored<T extends DungeonRect>(thing: T): T[] {
    const { x, y, w, h } = thing;
    const [right, foot] = [this.width - x - w, this.height - y - h];
    const places = [
      [x, y],
      [right, y],
      [x, foot],
      [right, foot],
    ];
    const apart = places.filter(([px, py], index) => places.findIndex(([ox, oy]) => ox === px && oy === py) === index);
    return apart.map(([px, py]) => ({ ...thing, x: px, y: py }));
  }

  private raiseHeart(): void {
    const heart = {
      x: (this.width - HEART.w) / 2,
      y: (this.height - HEART.h) / 2,
      ...HEART,
    };
    this.great.add(this.dig(heart));
    this.groups.push([heart]);
    const piers = [PIER_INSET, HEART.w - 1 - PIER_INSET].flatMap((dx) =>
      [PIER_INSET, HEART.h - 1 - PIER_INSET].map((dy) => ({ x: heart.x + dx + (dx < 5 ? 1 : -1), y: heart.y + dy }))
    );
    for (const pier of piers) this.raisePier(pier);
    this.halls.push(piers);
  }

  /**
   * Fills in the corners of the hall at the heart and of some of the large rooms, and of all that mirror
   * them, unless a way opens there.
   */
  private cutCorners(): void {
    const ways = new Set(
      this.openings.flatMap(cellsIn).flatMap(({ x, y }) => ORTHOGONAL_STEPS.map(([dx, dy]) => this.at(x + dx, y + dy)))
    );
    for (const group of this.groups) {
      const least = Math.min(group[0].w, group[0].h);
      if (!this.great.has(group[0]) && (least < GREAT_LEAST || this.rng() >= CUT_CHANCE)) continue;
      const by = least >= DEEP_CUT_LEAST ? 2 : 1;
      const corners = group.flatMap((room) => cornersOf(room, by));
      if (corners.some(({ x, y }) => ways.has(this.at(x, y)))) continue;
      for (const { x, y } of corners) this.cells[this.at(x, y)] = DungeonCell.Rock;
    }
  }

  /** The two rooms either side of the hall at the heart, on the line through it, each entered from it under an arch. */
  private raiseWing(axis: Axis): void {
    const [heart] = this.rooms;
    for (const broad of this.shuffled(MIDDLE_SIDES)) {
      const deep = this.pick(ROOM_SIDES);
      const room: DungeonRect =
        axis === 'x'
          ? { x: heart.x - 1 - deep, y: (this.height - broad) / 2, w: deep, h: broad }
          : { x: (this.width - broad) / 2, y: heart.y - 1 - deep, w: broad, h: deep };
      if (!this.digMirrored(room)) continue;
      this.openMirrored(heart, room, axis, 1);
      return;
    }
  }

  /** Digs a room and all that mirror it, with their corners and their piers alike, or answers false where they do not all fit. */
  private digMirrored(room: DungeonRect): boolean {
    const all = this.mirrored(room);
    if (!all.every((one) => this.fits(one)) || all.some((one, index) => all.slice(index + 1).some(touching(one)))) {
      return false;
    }
    const least = Math.min(room.w, room.h);
    const isPiered = least >= GREAT_LEAST && this.rng() < PIERED_CHANCE;
    this.groups.push(all);
    for (const one of all) {
      this.dig(one);
      if (!isPiered) continue;
      const piers = [PIER_INSET, one.w - 1 - PIER_INSET].flatMap((dx) =>
        [PIER_INSET, one.h - 1 - PIER_INSET].map((dy) => ({ x: one.x + dx, y: one.y + dy }))
      );
      for (const pier of piers) this.raisePier(pier);
      this.halls.push(piers);
    }
    return true;
  }

  /** Buds rooms with all that mirror them where most of their walls are shared, until there are enough or none fits. */
  private budInFours(): void {
    for (let round = 0; round < LATE_ROUNDS && this.rooms.length < this.request.roomCount; round++) {
      let best: { parent: DungeonRect; room: DungeonRect; axis: Axis } | null = null;
      let snuggest = 0;
      for (let attempt = 0; attempt < SNUG_TRIES; attempt++) {
        const parent = this.pick(this.rooms);
        const axis: Axis = this.rng() < 0.5 ? 'x' : 'y';
        const room = this.roomAside(parent, axis, this.rng() < 0.5);
        if (!this.fits(room)) continue;
        const all = this.mirrored(room);
        if (this.rooms.length + all.length > this.request.roomCount + 1) continue;
        if (all.some((one, index) => all.slice(index + 1).some(touching(one)))) continue;
        const snug = this.sharedShare(room);
        if (snug <= snuggest) continue;
        best = { parent, room, axis };
        snuggest = snug;
      }
      if (!best || !this.digMirrored(best.room)) continue;
      round = -1;
      this.openMirrored(best.parent, best.room, best.axis, ARCH_CHANCE);
    }
  }

  private roomAside(parent: DungeonRect, axis: Axis, before: boolean): DungeonRect {
    const [w, h] = [this.pick(ROOM_SIDES), this.pick(ROOM_SIDES)];
    const least = 3 - (axis === 'x' ? h : w);
    const side = axis === 'x' ? parent.h : parent.w;
    const off = least + 2 * this.roll((side - 3 - least) / 2 + 1);
    return axis === 'x'
      ? { x: before ? parent.x - 1 - w : parent.x + parent.w + 1, y: parent.y + off, w, h }
      : { x: parent.x + off, y: before ? parent.y - 1 - h : parent.y + parent.h + 1, w, h };
  }

  /**
   * Opens the wall between a room and one beside it, under an arch as likely as told where there is the wall
   * for one, and the walls that mirror it.
   */
  private openMirrored(parent: DungeonRect, room: DungeonRect, axis: Axis, archChance: number): void {
    const along = other(axis);
    const wall = axis === 'x' ? Math.max(parent.x, room.x) - 1 : Math.max(parent.y, room.y) - 1;
    const [from, to] = [
      Math.max(along === 'y' ? parent.y : parent.x, along === 'y' ? room.y : room.x),
      Math.min(
        along === 'y' ? parent.y + parent.h : parent.x + parent.w,
        along === 'y' ? room.y + room.h : room.x + room.w
      ),
    ];
    const at = (place: number): DungeonPoint => (along === 'y' ? { x: wall, y: place } : { x: place, y: wall });
    const isWay = (place: number): boolean => {
      const { x, y } = at(place);
      return axis === 'x'
        ? this.isFloor(x - 1, y) && this.isFloor(x + 1, y)
        : this.isFloor(x, y - 1) && this.isFloor(x, y + 1);
    };
    const doors: number[] = [];
    const arches: number[] = [];
    for (let place = from; place < to; place++) {
      if (!isWay(place)) continue;
      if (place % 2 === 1) doors.push(place);
      const spans = [0, 1, 2].every((step) => place + step < to && isWay(place + step));
      if (spans && place % 2 === 0 && place > from && place + 3 < to) arches.push(place);
    }
    if (arches.length > 0 && this.rng() < archChance) {
      const middle = arches.reduce((near, place) => (offMiddle(place) < offMiddle(near) ? place : near));
      const start = at(archChance >= 1 ? middle : this.pick(arches));
      this.openAll('arch', start, along, 3);
    } else if (doors.length > 0) {
      this.openAll('door', at(this.pick(doors)), along, 1);
    }
    function offMiddle(place: number): number {
      return Math.abs(place + 1 - (from + to - 1) / 2);
    }
  }

  private openAll(kind: 'door' | 'arch', from: DungeonPoint, along: Axis, length: number): void {
    const opening = { ...from, w: along === 'x' ? length : 1, h: along === 'y' ? length : 1 };
    for (const { x, y } of this.mirrored(opening)) this.open(kind, { x, y }, along, length);
  }

  /** Hangs a door, with those that mirror it, here and there where two rooms a long walk apart share a wall. */
  private openMirroredLoops(): void {
    const map = this.roomMap();
    const tried = new Set<string>();
    for (const { rooms, along, cells } of this.sharedWalls(map)) {
      const [one, two] = rooms;
      const steps = this.stepsBetween(map);
      const doors = cells.filter((cell) => (along === 'x' ? cell.x : cell.y) % 2 === 1);
      const key = this.mirrored({
        ...cells[0],
        w: along === 'x' ? cells.length : 1,
        h: along === 'y' ? cells.length : 1,
      })
        .map(({ x, y }) => `${x},${y}`)
        .sort()[0];
      if (steps[one][two] < 2 || doors.length < 1 || tried.has(key)) continue;
      tried.add(key);
      if (this.rng() < LOOP_CHANCE) this.openAll('door', this.pick(doors), along, 1);
    }
  }
}

/** Whether a room lies so near another that they would not have a wall between them. */
function touching(one: DungeonRect): (two: DungeonRect) => boolean {
  return (two) => one.x <= two.x + two.w && two.x <= one.x + one.w && one.y <= two.y + two.h && two.y <= one.y + one.h;
}

/** The cells at the corners of a room, so many along each of its sides. */
function cornersOf({ x, y, w, h }: DungeonRect, by: number): DungeonPoint[] {
  return cellsIn({ x, y, w, h }).filter(
    (cell) => Math.min(cell.x - x, x + w - 1 - cell.x) + Math.min(cell.y - y, y + h - 1 - cell.y) < by
  );
}
