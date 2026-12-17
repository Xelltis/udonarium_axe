import { DungeonCell, type DungeonLayout, type DungeonRect } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { type Axis, type MasonryRequest, other, trimmed, TunnelledMasonry } from '@axe/domain/tabletop/dungeon/masonry';

/** How far apart the places rooms are dug in lie, each with its wall before it, and the most of them there are. */
const SLOT = 9;
const MOST_COLUMNS = 5;
const MOST_ROWS = 4;
/** The sides a room may have, the likelier ones said more than once. */
const ROOM_SIDES: readonly number[] = [4, 5, 5, 6, 6, 7, 7];
/** A long hall takes two places side by side: how long it is, how broad, and how its piers stand in it. */
const HALL_LENGTHS: readonly number[] = [13, 17];
const HALL_BREADTH = 8;
const PIER_INSET = 2;
const PIER_PITCH = 4;
/** The least side of a room held up by piers of its own, and how likely one that large is. */
const PIERED_LEAST = 7;
const PIERED_CHANCE = 0.6;
/** How many of the places, to each room, are left to the passages alone, which cross there. */
const CROSSINGS_A_ROOM = 0.22;
const CROSSING_SIDES: readonly number[] = [1, 2, 2, 3];
/**
 * How far in from the edge of its place a crossing lies, which leaves a passage room to bend; and the side
 * a room is shorter than to be kept off the edge too. A long hall that does not fill its places is kept off
 * their edges as well, so that of two rooms side by side some of the one always faces some of the other.
 */
const CROSSING_MARGIN = 2;
const SMALL_SIDE = 5;
/** How wide a passage is cut, the likelier widths said more than once. */
const PASSAGE_WIDTHS: readonly number[] = [1, 2, 2, 3, 3];
/** How likely a passage between two places that need none is dug, and one that could run straight is bent. */
const LOOP_CHANCE = 0.4;
const BENT_CHANCE = 0.45;
/** How likely a passage has a door to it, at one end of it, by whether it is one cell wide or more. */
const NARROW_DOOR_CHANCE = 0.8;
const WIDE_DOOR_CHANCE = 0.5;

/** How the places of a floor are laid out: how many across and down, how many are taken up, and how many long halls there are. */
interface Places {
  readonly columns: number;
  readonly rows: number;
  readonly used: number;
  readonly halls: number;
}

/** The places a floor of so many rooms is laid over, on a board that holds no more than so many across and down. */
function placesFor(roomCount: number, mostColumns = MOST_COLUMNS, mostRows = MOST_ROWS): Places {
  const most = mostColumns * mostRows;
  const halls = Math.min(roomCount < 5 ? 0 : roomCount < 12 ? 1 : 2, Math.max(0, most - roomCount));
  const crossings = Math.max(1, Math.round(roomCount * CROSSINGS_A_ROOM));
  const used = Math.min(most, roomCount + halls + crossings);
  const columns = Math.min(mostColumns, Math.max(Math.ceil(used / mostRows), Math.ceil(Math.sqrt(used * 1.3))));
  const rows = Math.ceil(used / columns);
  return { columns, rows, used: Math.min(used, columns * rows), halls };
}

/** The board a floor of vaults is dug on. */
export function vaultBoardFor(roomCount: number): { width: number; height: number } {
  const { columns, rows } = placesFor(roomCount);
  return { width: columns * SLOT + 1, height: rows * SLOT + 1 };
}

/** A room or a crossing, the places it takes up, and where in them it is dug. */
interface Node {
  readonly slots: readonly number[];
  readonly rect: DungeonRect;
  readonly isCrossing: boolean;
}

/** A passage from one node to another that lies after it along an axis. */
interface Passage {
  readonly from: number;
  readonly to: number;
  readonly axis: Axis;
}

/**
 * Digs the floor of a place of vaults, as the dead are laid in under a hill.
 *
 * The board is ruled into places, and rooms are dug in them, no two alike and none quite in the middle of
 * its place; here and there a long hall with two rows of piers takes up two. Passages of one to three cells
 * run from each to those beside it, straight or with a bend, and some of the places hold no room, only a
 * crossing of passages, so that they wind. A passage goes into a room under a low arch or by a door. Every
 * room can be come to, and there is more than one way round.
 */
export function generateVaults(request: MasonryRequest, rng: () => number): DungeonLayout {
  return new Sexton(request, rng).build();
}

class Sexton extends TunnelledMasonry {
  private readonly nodes: Node[] = [];
  private readonly places: Places;

  constructor(
    private readonly request: MasonryRequest,
    rng: () => number
  ) {
    super(request.width, request.height, request.seed, rng);
    const along = (side: number): number => Math.max(1, Math.floor((side - 1) / SLOT));
    this.places = placesFor(
      request.roomCount,
      Math.min(MOST_COLUMNS, along(request.width)),
      Math.min(MOST_ROWS, along(request.height))
    );
  }

  build(): DungeonLayout {
    this.layNodes();
    const wanted = this.passagesWanted();
    const isDeadEnd = (node: number): boolean =>
      wanted.filter(({ from, to }) => from === node || to === node).length < 2;
    for (const { from, to, axis } of wanted) {
      this.digPassage(this.nodes[from], this.nodes[to], axis, [from, to].findIndex(isDeadEnd));
      this.passages.push([this.nodes[from].rect, this.nodes[to].rect]);
    }
    for (const { rect, isCrossing } of this.nodes) {
      if (isCrossing && this.passages.some((ends) => ends.includes(rect))) this.clear(rect);
    }
    this.settleOpenings();
    return trimmed(this.finished());
  }

  /** Takes up places one beside another until there are enough, and digs a room, a hall or nothing yet in each. */
  private layNodes(): void {
    const { columns, rows, used, halls } = this.places;
    const beside = (slot: number): number[] => {
      const [column, row] = [slot % columns, Math.floor(slot / columns)];
      return [
        ...(column > 0 ? [slot - 1] : []),
        ...(column < columns - 1 ? [slot + 1] : []),
        ...(row > 0 ? [slot - columns] : []),
        ...(row < rows - 1 ? [slot + columns] : []),
      ];
    };
    const taken = [this.roll(rows) * columns + this.roll(columns)];
    while (taken.length < used) {
      const edge = [...new Set(taken.flatMap(beside))].filter((slot) => !taken.includes(slot));
      taken.push(this.pick(edge));
    }
    const free = new Set(taken);
    for (let hall = 0; hall < halls; hall++) {
      const pairs = [...free]
        .sort((one, two) => one - two)
        .flatMap((slot) => [
          ...(slot % columns < columns - 1 && free.has(slot + 1) ? [[slot, slot + 1] as const] : []),
          ...(free.has(slot + columns) ? [[slot, slot + columns] as const] : []),
        ]);
      if (pairs.length < 1) break;
      const [first, second] = this.pick(pairs);
      free.delete(first);
      free.delete(second);
      this.layHall([first, second], first % columns, Math.floor(first / columns), second === first + 1 ? 'x' : 'y');
    }
    const wanted = this.request.roomCount - this.nodes.length;
    const order = this.shuffled([...free].sort((one, two) => one - two));
    const ways = (slot: number): number => beside(slot).filter((next) => taken.includes(next)).length;
    const crossings = new Set(
      [...order.filter((slot) => ways(slot) >= 3), ...order.filter((slot) => ways(slot) < 3)].slice(
        0,
        Math.max(0, order.length - Math.max(wanted, 1))
      )
    );
    for (const slot of order) {
      this.layRoom(slot, slot % columns, Math.floor(slot / columns), crossings.has(slot));
    }
  }

  private layHall(slots: number[], column: number, row: number, axis: Axis): void {
    const length = this.pick(HALL_LENGTHS);
    const spare = SLOT * 2 - 1 - length;
    const along = spare > 0 ? 1 + this.roll(spare - 1) : 0;
    const [x, y] = [1 + column * SLOT, 1 + row * SLOT];
    const rect: DungeonRect =
      axis === 'x' ? { x: x + along, y, w: length, h: HALL_BREADTH } : { x, y: y + along, w: HALL_BREADTH, h: length };
    this.nodes.push({ slots, rect: this.dig(rect), isCrossing: false });
    this.great.add(rect);
    this.raisePiers(rect);
  }

  private layRoom(slot: number, column: number, row: number, isCrossing: boolean): void {
    const [w, h] = isCrossing
      ? [this.pick(CROSSING_SIDES), this.pick(CROSSING_SIDES)]
      : [this.pick(ROOM_SIDES), this.pick(ROOM_SIDES)];
    const margin = isCrossing ? CROSSING_MARGIN : 0;
    const put = (side: number): number => {
      const inset = Math.max(margin, side < SMALL_SIDE ? 1 : 0);
      return inset + this.roll(SLOT - side - 2 * inset);
    };
    const rect: DungeonRect = { x: 1 + column * SLOT + put(w), y: 1 + row * SLOT + put(h), w, h };
    this.nodes.push({ slots: [slot], rect, isCrossing });
    if (isCrossing) return;
    this.dig(rect);
    if (Math.min(w, h) >= PIERED_LEAST && this.rng() < PIERED_CHANCE) this.raisePiers(rect);
  }

  /** Two rows of piers down the longer way of a room, in from its walls. */
  private raisePiers({ x, y, w, h }: DungeonRect): void {
    const places = (length: number): number[] =>
      Array.from({ length: Math.floor((length - 1 - 2 * PIER_INSET) / PIER_PITCH) + 1 }, (_, at) => {
        return PIER_INSET + at * PIER_PITCH;
      });
    const ends = (length: number): number[] => [PIER_INSET, length - 1 - PIER_INSET];
    const [across, down] = w >= h ? [w > h ? places(w) : ends(w), ends(h)] : [ends(w), places(h)];
    const piers = across.flatMap((dx) => down.map((dy) => ({ x: x + dx, y: y + dy })));
    for (const pier of piers) this.raisePier(pier);
    this.halls.push(piers);
  }

  /**
   * The passages to dig: so many that every place is come to, and some more, but none to a crossing nothing
   * else leads to.
   */
  private passagesWanted(): Passage[] {
    const { columns } = this.places;
    const nodeOf = new Map(this.nodes.flatMap(({ slots }, index) => slots.map((slot) => [slot, index] as const)));
    const sides: Passage[] = [];
    for (const [slot, from] of [...nodeOf].sort(([one], [two]) => one - two)) {
      for (const [next, axis] of [
        [slot % columns < columns - 1 ? slot + 1 : -1, 'x'],
        [slot + columns, 'y'],
      ] as const) {
        const to = nodeOf.get(next);
        if (to === undefined || to === from || sides.some((side) => side.from === from && side.to === to)) continue;
        sides.push({ from, to, axis });
      }
    }
    const root = this.nodes.map((_, index) => index);
    const rootOf = (index: number): number => (root[index] === index ? index : rootOf(root[index]));
    const kept: Passage[] = [];
    const spare: Passage[] = [];
    for (const side of this.shuffled(sides)) {
      const [one, two] = [rootOf(side.from), rootOf(side.to)];
      if (one !== two) root[one] = two;
      (one !== two ? kept : spare).push(side);
    }
    kept.push(...spare.filter(() => this.rng() < LOOP_CHANCE));
    for (;;) {
      const idle = this.nodes.findIndex(
        ({ isCrossing }, index) =>
          isCrossing && kept.filter(({ from, to }) => from === index || to === index).length === 1
      );
      if (idle < 0) return kept;
      kept.splice(
        kept.findIndex(({ from, to }) => from === idle || to === idle),
        1
      );
    }
  }

  /**
   * Digs a passage, as wide as its ends leave room for, and opens the walls of the rooms at its ends to it. The
   * end nothing else leads to, if there is one, is told by its place among the two, or -1.
   */
  private digPassage(one: Node, two: Node, axis: Axis, deadEnd: number): void {
    const [start, end] = [reach(one.rect, axis).to, reach(two.rect, axis).from];
    const gap = end - start;
    const before = this.cells.slice();
    const facing = this.facing(one, two, axis);
    const within = ({ from, to }: { from: number; to: number }) => ({
      from: Math.max(from, facing.from),
      to: Math.min(to, facing.to),
    });
    const [near, far] = [within(reach(one.rect, other(axis))), within(reach(two.rect, other(axis)))];
    for (let wide = this.pick(PASSAGE_WIDTHS); wide > 0; wide--) {
      const low = Math.max(near.from, far.from);
      const high = Math.min(near.to, far.to) - wide;
      const isStraight = high >= low;
      const canBend = gap >= wide + 2 && near.to - near.from >= wide && far.to - far.from >= wide;
      if (!isStraight && !canBend) continue;
      if (isStraight && (!canBend || this.rng() >= BENT_CHANCE)) {
        const at = low + this.roll(high - low + 1);
        this.digBand(axis, start, end, at, at + wide);
        this.openMouths([one, two], axis, [start, end - 1], [at, at], wide, before, deadEnd);
        return;
      }
      const at = near.from + this.roll(near.to - near.from - wide + 1);
      const on = far.from + this.roll(far.to - far.from - wide + 1);
      const bend = start + 1 + this.roll(gap - wide - 1);
      this.digBand(axis, start, bend + wide, at, at + wide);
      this.digBand(axis, bend, bend + wide, Math.min(at, on), Math.max(at, on) + wide);
      this.digBand(axis, bend, end, on, on + wide);
      this.openMouths([one, two], axis, [start, end - 1], [at, on], wide, before, deadEnd);
      return;
    }
  }

  /**
   * The cells across the way between two nodes that lie in the row or column of places where the two face each
   * other, so that a passage to a hall of two places keeps to the one beside where it comes from.
   */
  private facing(one: Node, two: Node, axis: Axis): { from: number; to: number } {
    const { columns } = this.places;
    const step = axis === 'x' ? 1 : columns;
    const slot = one.slots.find((each) => two.slots.includes(each + step)) ?? one.slots[0];
    const line = axis === 'x' ? Math.floor(slot / columns) : slot % columns;
    return { from: 1 + line * SLOT, to: (line + 1) * SLOT };
  }

  private clear({ x, y, w, h }: DungeonRect): void {
    this.digBand('x', x, x + w, y, y + h);
  }

  private digBand(axis: Axis, from: number, to: number, low: number, high: number): void {
    for (let along = from; along < to; along++) {
      for (let across = low; across < high; across++) {
        const cell = this.at(...placed(axis, along, across));
        if (this.cells[cell] === DungeonCell.Rock) this.cells[cell] = DungeonCell.Corridor;
      }
    }
  }

  /**
   * Puts an arch over the mouth of a passage at each room it comes to, or at one of the two a wall with a door
   * in it. A mouth that runs into one opened before is only made the wider. A room nothing lies beyond always
   * has its door, so that it can be shut up.
   */
  private openMouths(
    ends: readonly [Node, Node],
    axis: Axis,
    lines: readonly [number, number],
    lows: readonly [number, number],
    wide: number,
    before: Uint8Array,
    deadEnd: number
  ): void {
    const isNew = (line: number, low: number): boolean =>
      Array.from({ length: wide }, (_, across) => this.at(...placed(axis, line, low + across))).every(
        (cell) => before[cell] === DungeonCell.Rock
      );
    const opened = ends
      .map(({ isCrossing }, index) => ({ isCrossing, index, line: lines[index], low: lows[index] }))
      .filter(({ isCrossing, line, low }) => !isCrossing && isNew(line, low));
    const mouths = opened.filter(({ line }, index) => index === 0 || opened[0].line !== line);
    const hasDoor = this.rng() < (wide > 1 ? WIDE_DOOR_CHANCE : NARROW_DOOR_CHANCE);
    const shutLine = opened.find(({ index }) => index === deadEnd)?.line;
    const shut = mouths.findIndex(({ line }) => line === shutLine);
    const doored = shut >= 0 ? shut : hasDoor ? this.roll(mouths.length) : -1;
    mouths.forEach(({ line, low }, index) => {
      const [x, y] = placed(axis, line, low);
      if (index !== doored) {
        this.open('arch', { x, y }, other(axis), wide);
        return;
      }
      const door = this.roll(wide);
      for (let across = 0; across < wide; across++) {
        if (across !== door) this.cells[this.at(...placed(axis, line, low + across))] = DungeonCell.Rock;
      }
      const [doorX, doorY] = placed(axis, line, low + door);
      this.open('door', { x: doorX, y: doorY }, other(axis), 1);
    });
  }
}

/** Where a cell lies on the board, told by how far along an axis it is and how far across it. */
function placed(axis: Axis, along: number, across: number): [number, number] {
  return axis === 'x' ? [along, across] : [across, along];
}

/** The lines a thing begins and ends at along an axis, the second the first past it. */
function reach({ x, y, w, h }: DungeonRect, axis: Axis): { from: number; to: number } {
  return axis === 'x' ? { from: x, to: x + w } : { from: y, to: y + h };
}
