import { OPPOSITE_SIDE, type Side, SIDE_STEPS, SIDES_FAR_FIRST, TURN_TO_FACE } from '@axe/domain/tabletop/cell-steps';
import {
  cellAt,
  DungeonCell,
  type DungeonDoorLeaf,
  type DungeonLayout,
  type DungeonPoint,
  type DungeonRoom,
  DungeonRoomRole,
  type FurnishingId,
  inBounds,
  isOpenCell,
  plainWallOf,
  roomCells,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { FURNISHING_SHAPES } from '@axe/domain/tabletop/dungeon/room-furnishing';

/** What makes a room worth the trouble of opening, the best first. */
const WORTH_OPENING: readonly FurnishingId[] = [
  'treasureChest',
  'sarcophagus',
  'coffin',
  'mineCart',
  'wardrobe',
  'bookshelf',
];

/** How far a lever stands from the door it opens, in steps, where there is room for it so far off. */
const STEPS_OFF = 12;

/** A room that may be locked up: everything else of the place is come to without going through it. */
interface SideRoom {
  readonly room: DungeonRoom;
  readonly leaves: readonly DungeonDoorLeaf[];
}

/** Where a lever may stand, with its back to which wall. */
interface LeverSpot extends DungeonPoint {
  readonly wall: Side;
}

/**
 * Locks one room off the way down, and stands the lever that unlocks it against a wall of another room. What is
 * locked is a room nothing lies beyond, and of those one with something to open in it, so that nobody has to find
 * the lever to go on; nothing else of the place is locked. Where there is no such room, or no wall to stand the
 * lever against, there is neither lock nor lever.
 */
export function lockByLever(layout: DungeonLayout, rng: () => number): void {
  for (const door of [...layout.doors, ...layout.doorLeaves]) door.locked = false;
  layout.keyRoomIndex = -1;
  const walks = new Walks(layout);
  const sideRooms = layout.rooms.flatMap((room) => walks.asSideRoom(room) ?? []);
  const bestFirst = shuffled(sideRooms, rng).sort((a, b) => worthOf(layout, a.room) - worthOf(layout, b.room));
  for (const { leaves } of bestFirst) {
    const spots = walks.leverSpots(leaves);
    const spot = spots[Math.floor(rng() * spots.length)];
    if (!spot) continue;
    const isOn = ({ x, y }: DungeonPoint): boolean =>
      leaves.some((leaf) => x >= leaf.x && y >= leaf.y && x < leaf.x + leaf.w && y < leaf.y + leaf.h);
    for (const leaf of leaves) leaf.locked = true;
    for (const door of layout.doors) if (isOn(door)) door.locked = true;
    const facing = TURN_TO_FACE[OPPOSITE_SIDE[spot.wall]];
    layout.furnishings = [
      ...(layout.furnishings ?? []),
      { piece: 'lever', x: spot.x, y: spot.y, w: 1, h: 1, spin: 0, ...(facing ? { facing } : {}) },
    ];
    return;
  }
}

/** The cells of the doors of a place that are locked. */
export function lockedCells({ doorLeaves, width }: Pick<DungeonLayout, 'doorLeaves' | 'width'>): number[] {
  return doorLeaves.filter(({ locked }) => locked).flatMap((leaf) => cellsOfLeaf(leaf, width));
}

/** How well a room is worth opening, nought for the best; one with nothing to open in it comes last. */
function worthOf(layout: DungeonLayout, room: DungeonRoom): number {
  const inRoom = new Set(roomCells(layout, room));
  const held = new Set(
    (layout.furnishings ?? []).flatMap(({ piece, x, y }) => (inRoom.has(y * layout.width + x) ? [piece] : []))
  );
  const at = WORTH_OPENING.findIndex((piece) => held.has(piece));
  return at < 0 ? WORTH_OPENING.length : at;
}

function cellsOfLeaf({ x, y, w, h }: DungeonDoorLeaf, width: number): number[] {
  return Array.from({ length: w * h }, (_, at) => (y + Math.floor(at / w)) * width + x + (at % w));
}

function shuffled<T>(all: readonly T[], rng: () => number): T[] {
  return all
    .map((one) => ({ one, key: rng() }))
    .sort((a, b) => a.key - b.key)
    .map(({ one }) => one);
}

/** The floor of a place as it is walked from the way in, with its furniture and its dangerous ground in the way. */
class Walks {
  private readonly blocked = new Set<number>();
  private readonly from: number;
  private readonly isWall: (x: number, y: number) => boolean;
  /** Every cell that is come to with every door open, and in how many steps. */
  private readonly open: ReadonlyMap<number, number>;

  constructor(private readonly layout: DungeonLayout) {
    const { entrance, mouth, furnishings = [], width } = layout;
    for (const { piece, x, y, w, h } of furnishings) {
      if (FURNISHING_SHAPES[piece].floor) continue;
      for (let at = 0; at < w * h; at++) this.blocked.add((y + Math.floor(at / w)) * width + x + (at % w));
    }
    layout.cells.forEach((cell, at) => cell === DungeonCell.Hazard && this.blocked.add(at));
    this.isWall = plainWallOf(layout);
    const { x, y } = mouth ?? entrance;
    this.from = y * width + x;
    this.open = this.reach(this.from);
  }

  /** A room with the doors that shut it off and nothing else, or null for one no doors shut off so. */
  asSideRoom(room: DungeonRoom): SideRoom | null {
    const { layout } = this;
    if (room.role === DungeonRoomRole.Entrance || room.role === DungeonRoomRole.Boss) return null;
    const leaves = layout.doorLeaves.filter(({ rooms, hidden }) => rooms.includes(room.index) && !hidden);
    const doors = new Set(leaves.flatMap((leaf) => cellsOfLeaf(leaf, layout.width)));
    if (doors.size < 1) return null;
    const inside = new Set(roomCells(layout, room));
    const left = this.reach(this.from, doors);
    const isShutOff = [...inside].every((cell) => !left.has(cell));
    const isAllThatIs = [...this.open.keys()].every((cell) => left.has(cell) || doors.has(cell) || inside.has(cell));
    return isShutOff && isAllThatIs ? { room, leaves } : null;
  }

  /**
   * Where the lever of some doors may stand: against a wall of a room the party comes to before, in nobody's way,
   * and a walk away from the door, or else as far from it as there is. Against a wall across from whoever looks at
   * the board isometrically wherever there is one, as the near walls hide what stands against them.
   */
  leverSpots(leaves: readonly DungeonDoorLeaf[]): LeverSpot[] {
    const { layout } = this;
    const { width } = layout;
    const doors = leaves.flatMap((leaf) => cellsOfLeaf(leaf, width));
    const left = this.reach(this.from, new Set(doors));
    const stepsOff = this.reach(doors[0]);
    const spots = layout.rooms
      .filter(({ role }) => role !== DungeonRoomRole.Entrance && role !== DungeonRoomRole.Boss)
      .flatMap((room) => roomCells(layout, room))
      .filter((cell) => left.has(cell))
      .flatMap((cell) => this.againstWall(cell) ?? [])
      .map((spot) => ({ spot, steps: stepsOff.get(spot.y * width + spot.x) ?? 0 }));
    const farthest = Math.max(0, ...spots.map(({ steps }) => steps));
    const apart = spots.filter(({ steps }) => steps >= Math.min(STEPS_OFF, farthest)).map(({ spot }) => spot);
    const inSight = apart.filter(({ wall }) => SIDES_FAR_FIRST.indexOf(wall) < 2);
    return inSight.length > 0 ? inSight : apart;
  }

  /** A cell as a place to stand a lever, or null where it is taken, in the way, or by no wall. */
  private againstWall(cell: number): LeverSpot | null {
    const { layout } = this;
    const [x, y] = [cell % layout.width, Math.floor(cell / layout.width)];
    const wall = SIDES_FAR_FIRST.find((side) => this.isWall(x + SIDE_STEPS[side].dx, y + SIDE_STEPS[side].dy));
    if (!wall || this.blocked.has(cell) || cellAt(layout, x, y) !== DungeonCell.Room) return null;
    const about = this.ring(x, y);
    const isEnd = [layout.entrance, layout.exit].some((end) => Math.abs(end.x - x) <= 1 && Math.abs(end.y - y) <= 1);
    if (isEnd || about.some(([col, row]) => WAYS_THROUGH.includes(cellAt(layout, col, row)))) return null;
    return this.isInTheWay(about) ? null : { x, y, wall };
  }

  /** Whether the floor about a cell comes apart once something stands on it, as a way past it would be shut. */
  private isInTheWay(about: readonly (readonly [number, number])[]): boolean {
    const { layout } = this;
    const isFree = about.map(([x, y]) => isOpenCell(cellAt(layout, x, y)) && !this.blocked.has(y * layout.width + x));
    const breaks = isFree.filter((free, at) => free && !isFree[(at + 1) % isFree.length]).length;
    return breaks > 1;
  }

  /** The eight cells about one, in order round it. */
  private ring(x: number, y: number): (readonly [number, number])[] {
    return RING.map(([dx, dy]) => [x + dx, y + dy] as const);
  }

  /** The cells come to from one with some of them shut, each with how many steps away it is. */
  private reach(from: number, shut: ReadonlySet<number> = new Set()): Map<number, number> {
    const { layout } = this;
    const { width } = layout;
    const steps = new Map([[from, 0]]);
    const queue = [from];
    for (const cell of queue) {
      const [x, y] = [cell % width, Math.floor(cell / width)];
      for (const [dx, dy] of RING) {
        const next = (y + dy) * width + x + dx;
        if (!inBounds(layout, x + dx, y + dy) || steps.has(next) || shut.has(next)) continue;
        if (!isOpenCell(cellAt(layout, x + dx, y + dy)) || this.blocked.has(next)) continue;
        steps.set(next, steps.get(cell)! + 1);
        queue.push(next);
      }
    }
    return steps;
  }
}

const RING = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
] as const;

/** What a way through the edge of a room is, which a lever stands clear of. */
const WAYS_THROUGH: readonly number[] = [DungeonCell.Door, DungeonCell.Corridor, DungeonCell.Water, DungeonCell.Hazard];
