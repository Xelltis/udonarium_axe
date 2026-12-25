import { ORTHOGONAL_STEPS } from '@axe/domain/tabletop/cell-steps';
import {
  DungeonCell,
  type DungeonLayout,
  type DungeonPoint,
  type DungeonRect,
  type DungeonStone,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { cellsIn, Masonry, type MasonryRequest, type SharedWall, trimmed } from '@axe/domain/tabletop/dungeon/masonry';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { cellCentre } from '@axe/domain/tabletop/map-grid';

/** How much floor a room comes to, about, and how much more ground a tower takes than its floor, for its walls. */
const ROOM_CELLS = 34;
const WALLS_TAKE = 1.34;
/** The least side of the board a tower is raised on, and the longest. */
const LEAST_SIDE = 15;
const LONGEST_SIDE = 37;
/** How much longer that is on hexes, whose rows or columns lie closer together than their cells are wide. */
const HEX_LONGER = 1.1;
/** The fewest rooms a tower has a hall at its heart with, and how far across that hall is, by how many rooms there are. */
const HEART_FROM = 6;
const HEARTS: readonly { readonly rooms: number; readonly side: number }[] = [
  { rooms: 14, side: 11 },
  { rooms: 8, side: 9 },
  { rooms: 0, side: 7 },
];
/** The least floor a room is left with, and the least side it may have, as it is parted from another. */
const LEAST_FLOOR = 13;
const LEAST_SIDE_OF_ROOM = 3;
/** The side a room is better for having, how much longer than broad it may be, and what falling short of either costs a parting. */
const ROOMY_SIDE = 5;
const NARROW_COSTS = 0.5;
const NEAR_SQUARE = 1.5;
const DRAWN_OUT_COSTS = 0.3;
/** How far off the even the parting of two rooms may fall, as a share of their floor. */
const UNEVEN = 0.2;
/** How likely two rooms a long walk apart that share a wall are given a door, and a wall long enough is opened under an arch. */
const LOOP_CHANCE = 0.3;
const ARCH_CHANCE = 0.3;
const ARCH_WIDE = 3;
/** The shortest straight run of outer wall that has a window in it. */
const WINDOW_RUN = 3;

/** The side of the hall at the heart of a tower of so many rooms, or nothing for one too small for it. */
function heartSideFor(roomCount: number): number {
  if (roomCount < HEART_FROM) return 0;
  return HEARTS.find(({ rooms }) => roomCount >= rooms)!.side;
}

/** The board a tower of so many rooms is raised on: as much ground as its rooms and the walls between them take. */
export function towerBoardFor(roomCount: number, isHex = false): { width: number; height: number } {
  const heart = heartSideFor(roomCount);
  const floor = (roomCount - (heart > 0 ? 1 : 0)) * ROOM_CELLS + heart * heart * 0.85;
  const across = 2 * Math.sqrt((floor * WALLS_TAKE) / Math.PI) + 2;
  const side = towerSide(Math.round(across * (isHex ? HEX_LONGER : 1)), heart);
  return { width: side, height: side };
}

/** A side as near as may be to the one asked for that has the walls of the hall at the heart on even lines, as all walls stand. */
function towerSide(asked: number, heart: number): number {
  const wants = heart % 4 === 1 ? 3 : 1;
  const held = Math.min(LONGEST_SIDE, Math.max(LEAST_SIDE, asked));
  return heart === 0 ? held | 1 : held - ((((held - wants) % 4) + 4) % 4);
}

/**
 * Raises a floor of a round tower, all of which is rooms: they part the round between them with a wall a
 * cell thick from one to the next, and open straight into one another, so that no ground is lost to passages
 * or to rock.
 *
 * A round hall lies at its heart, with the rest in a ring about it, or in two where there are many; a tower
 * of few rooms has none and is parted right across. The rooms along the outer wall are cut off by its curve,
 * which has a window wherever it runs straight.
 */
export function generateTower(request: MasonryRequest, rng: () => number): DungeonLayout {
  return new TowerWright(request, rng).build();
}

/** Every way a room may be parted in two by a wall a cell thick on an even line, as all walls stand, across it either way. */
function partingsOf(room: DungeonRect): [DungeonRect, DungeonRect][] {
  const { x, y, w, h } = room;
  const partings: [DungeonRect, DungeonRect][] = [];
  for (let line = x + LEAST_SIDE_OF_ROOM; line < x + w - LEAST_SIDE_OF_ROOM; line++) {
    if (line % 2 === 0)
      partings.push([
        { ...room, w: line - x },
        { ...room, x: line + 1, w: x + w - line - 1 },
      ]);
  }
  for (let line = y + LEAST_SIDE_OF_ROOM; line < y + h - LEAST_SIDE_OF_ROOM; line++) {
    if (line % 2 === 0)
      partings.push([
        { ...room, h: line - y },
        { ...room, y: line + 1, h: y + h - line - 1 },
      ]);
  }
  return partings;
}

class TowerWright extends Masonry {
  private readonly heart: number;
  private readonly gridType: GridType;
  private readonly middle: DungeonPoint;
  private readonly radius: number;

  constructor(
    private readonly request: MasonryRequest,
    rng: () => number
  ) {
    const heart = heartSideFor(request.roomCount);
    const side = towerSide(Math.min(request.width, request.height), heart);
    super(side, side, request.seed, rng);
    this.heart = heart;
    this.gridType = request.gridType ?? GridType.SQUARE;
    const last = this.centreOf({ x: side - 1, y: side - 1 });
    const first = this.centreOf({ x: 0, y: 0 });
    this.middle = { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 };
    this.radius = Math.min(last.x - first.x, last.y - first.y) / 2 - 0.45;
  }

  build(): DungeonLayout {
    const whole = { x: 1, y: 1, w: this.width - 2, h: this.height - 2 };
    if (this.heart > 0) {
      const at = (this.width - this.heart) / 2;
      const hall = { x: at, y: at, w: this.heart, h: this.heart };
      this.raise(hall, this.heart / 2 + 0.15);
      this.great.add(hall);
      for (const room of this.parted(this.ringAbout(hall), this.request.roomCount - 1)) this.raise(room);
    } else {
      const rooms = this.parted([whole], this.request.roomCount);
      const largest = rooms.reduce((most, room) => (this.floorOf(room) > this.floorOf(most) ? room : most));
      for (const room of [largest, ...rooms.filter((each) => each !== largest)]) this.raise(room);
      if (rooms.length > 1) this.great.add(largest);
    }
    this.joinAll();
    return trimmed(this.finished());
  }

  private centreOf(cell: DungeonPoint): DungeonPoint {
    return cellCentre(cell, { type: this.gridType, sizePx: 1 });
  }

  /** Whether a cell lies within so far of the middle of the tower: within its outer wall unless told otherwise. */
  private isWithin(cell: DungeonPoint, reach = this.radius): boolean {
    const { x, y } = this.centreOf(cell);
    return Math.hypot(x - this.middle.x, y - this.middle.y) <= reach;
  }

  /** How much floor a room has within the tower. */
  private floorOf(room: DungeonRect): number {
    return cellsIn(room).filter((cell) => this.isWithin(cell)).length;
  }

  /** Digs what of a room lies within the tower, or within so far of its middle. */
  private raise(room: DungeonRect, reach = this.radius): void {
    this.rooms.push(room);
    for (const cell of cellsIn(room)) {
      if (this.isWithin(cell, Math.min(reach, this.radius))) this.cells[this.at(cell.x, cell.y)] = DungeonCell.Room;
    }
  }

  /** The ground about a hall in four stretches, each past the end of the one before, going round one way or the other. */
  private ringAbout({ x, y, w, h }: DungeonRect): DungeonRect[] {
    const [far, foot] = [this.width - 2, this.height - 2];
    const [right, low] = [x + w, y + h];
    const ring: DungeonRect[] = [
      { x: 1, y: 1, w: right - 1, h: y - 2 },
      { x: right + 1, y: 1, w: far - right, h: low - 1 },
      { x, y: low + 1, w: far - x + 1, h: foot - low },
      { x: 1, y, w: x - 2, h: foot - y + 1 },
    ];
    if (this.rng() < 0.5) return ring;
    return ring.map((room) => ({ ...room, x: this.width - room.x - room.w }));
  }

  /** Parts stretches of ground, the largest first, until there are so many or none can be parted any more. */
  private parted(ground: readonly DungeonRect[], count: number): DungeonRect[] {
    const rooms = [...ground];
    const whole = new Set<DungeonRect>();
    while (rooms.length < count) {
      const next = rooms
        .filter((room) => !whole.has(room))
        .reduce<DungeonRect | null>(
          (most, room) => (!most || this.floorOf(room) > this.floorOf(most) ? room : most),
          null
        );
      if (!next) break;
      const halves = this.halvesOf(next);
      if (halves) rooms.splice(rooms.indexOf(next), 1, ...halves);
      else whole.add(next);
    }
    return rooms;
  }

  /**
   * A room parted in two, about where the seed says and as near square as leaves both rooms to be in; null where
   * it cannot be parted without leaving one of them too small.
   */
  private halvesOf(room: DungeonRect): [DungeonRect, DungeonRect] | null {
    const aim = 0.5 + (this.rng() - 0.5) * 2 * UNEVEN;
    let best: { halves: [DungeonRect, DungeonRect]; cost: number } | null = null;
    for (const halves of partingsOf(room)) {
      const [one, two] = halves.map((half) => this.shapeOf(half));
      if (Math.min(one.floor, two.floor) < LEAST_FLOOR || Math.min(one.short, two.short) < LEAST_SIDE_OF_ROOM) continue;
      const uneven = Math.abs(one.floor / (one.floor + two.floor) - aim);
      const drawnOut = [one, two].reduce((sum, { short, long }) => sum + Math.max(0, long / short - NEAR_SQUARE), 0);
      const narrow = Math.min(one.short, two.short) < ROOMY_SIDE ? NARROW_COSTS : 0;
      const cost = uneven + drawnOut * DRAWN_OUT_COSTS + narrow;
      if (!best || cost < best.cost) best = { halves, cost };
    }
    return best?.halves ?? null;
  }

  /** How much floor a room has within the tower, and how far it reaches there its shorter way and its longer. */
  private shapeOf(room: DungeonRect): { floor: number; short: number; long: number } {
    const inside = cellsIn(room).filter((cell) => this.isWithin(cell));
    if (inside.length === 0) return { floor: 0, short: 0, long: 0 };
    const span = (values: number[]) => Math.max(...values) - Math.min(...values) + 1;
    const [across, down] = [span(inside.map(({ x }) => x)), span(inside.map(({ y }) => y))];
    return { floor: inside.length, short: Math.min(across, down), long: Math.max(across, down) };
  }

  /**
   * Opens a way from every room to the rest: a room not come to yet from one that is, chosen by the seed, until
   * all of them are, then a door here and there between two a long walk apart.
   */
  private joinAll(): void {
    const map = this.roomMap();
    const walls = this.shuffled(this.sharedWalls(map).filter((wall) => this.doorsIn(wall).length > 0));
    const met = new Set([0]);
    for (;;) {
      const wall = walls.find(({ rooms: [one, two] }) => met.has(one) !== met.has(two));
      if (!wall) break;
      for (const room of wall.rooms) met.add(room);
      this.openWay(wall);
      walls.push(...walls.splice(0, walls.indexOf(wall) + 1));
    }
    const steps = this.stepsBetween(map);
    const joined = new Set<string>();
    for (const wall of walls) {
      const [one, two] = wall.rooms;
      const key = `${Math.min(one, two)}:${Math.max(one, two)}`;
      if (steps[one][two] < 2 || joined.has(key) || this.rng() >= LOOP_CHANCE) continue;
      joined.add(key);
      this.open('door', this.pick(this.doorsIn(wall)), wall.along, 1);
    }
  }

  private doorsIn({ along, cells }: SharedWall): DungeonPoint[] {
    return cells.filter((cell) => (along === 'x' ? cell.x : cell.y) % 2 === 1);
  }

  /** Opens a wall by a door, or under an arch now and then where it runs long enough for wall to be left either side. */
  private openWay(wall: SharedWall): void {
    const { along, cells } = wall;
    const arches = cells.filter(
      (cell, at) => (along === 'x' ? cell.x : cell.y) % 2 === 0 && at > 0 && at + ARCH_WIDE < cells.length
    );
    if (arches.length > 0 && this.rng() < ARCH_CHANCE) this.open('arch', this.pick(arches), along, ARCH_WIDE);
    else this.open('door', this.pick(this.doorsIn(wall)), along, 1);
  }

  /** The windows of a tower that stands whole: none of its walls fallen in, and one wherever its outer wall runs straight. */
  protected override openWalls(): DungeonStone[] {
    const windows: DungeonStone[] = [];
    for (const [dx, dy] of ORTHOGONAL_STEPS) {
      const along: DungeonPoint = { x: Math.abs(dy), y: Math.abs(dx) };
      const isOuter = (x: number, y: number): boolean =>
        x >= 0 &&
        y >= 0 &&
        x < this.width &&
        y < this.height &&
        this.cells[this.at(x, y)] === DungeonCell.Rock &&
        this.isFloor(x - dx, y - dy) &&
        !this.isWithin({ x: x + dx, y: y + dy });
      for (let line = 0; line < this.width; line++) {
        let run = 0;
        for (let at = 0; at <= this.width; at++) {
          const [x, y] = dx === 0 ? [at, line] : [line, at];
          if (isOuter(x, y)) {
            run++;
            continue;
          }
          if (run >= WINDOW_RUN) {
            const back = Math.ceil(run / 2);
            windows.push({ x: x - along.x * back, y: y - along.y * back, look: 'window' });
          }
          run = 0;
        }
      }
    }
    return windows;
  }
}
