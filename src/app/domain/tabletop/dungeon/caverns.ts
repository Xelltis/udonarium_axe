import { extraLinks, spanningTree } from '@axe/domain/tabletop/dungeon/dungeon-graph';
import {
  DungeonCell,
  type DungeonLayout,
  type DungeonPoint,
  type DungeonRect,
  roomCenter,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import {
  type Axis,
  cellsIn,
  type MasonryRequest,
  other,
  shifted,
  trimmed,
  TunnelledMasonry,
} from '@axe/domain/tabletop/dungeon/masonry';

/** The sides the chambers are dug with, the largest lot first, and which share of them each lot is. */
const CHAMBER_LOTS: readonly { share: number; w: readonly [number, number]; h: readonly [number, number] }[] = [
  { share: 0.3, w: [9, 12], h: [7, 9] },
  { share: 0.45, w: [6, 9], h: [5, 8] },
  { share: 0.25, w: [5, 6], h: [4, 6] },
];
/** The least a chamber is across either way. */
const LEAST_SIDE = 3;
/** How many places are tried for a chamber with rock to spare round it, and how many more with a wall's. */
const ROOMY_TRIES = 60;
const CLOSE_TRIES = 400;
/** How rough the rim of a chamber is, as a share of its breadth. */
const RAGGED = 0.22;
const TUNNEL_WIDTHS: readonly number[] = [2, 2, 3];
/** How often a tunnel keeps on the way it has the farther to go. */
const STEADY_CHANCE = 0.68;
/** How many chambers there are to each tunnel more than it takes to come to them all. */
const CHAMBERS_A_LOOP = 4;
/** How likely a spur of rock is broken away, and a pillar left standing by itself stays. */
const SPUR_CHANCE = 0.75;
const PILLAR_CHANCE = 0.5;
/** How many chambers there are to each palisade, how long one is at most, and how far it keeps from the next. */
const CHAMBERS_A_PALISADE = 2;
const PALISADE_LONGEST = 5;
const PALISADES_APART = 4;

/** The board so many caverns are dug on at their full size. */
export function cavernBoardFor(roomCount: number): { width: number; height: number } {
  return { width: Math.round(20 + roomCount * 1.9), height: Math.round(15 + roomCount * 1.4) };
}

/**
 * Digs the floor of caverns.
 *
 * Chambers with ragged rims, a few great ones among them, are joined by tunnels two or three cells wide that
 * wander from one to the next. Here and there somebody has shut a tunnel off where it comes to a chamber with
 * a palisade, seen through but passed only by the door in it.
 */
export function generateCaverns(request: MasonryRequest, rng: () => number): DungeonLayout {
  return new Miner(request, rng).build();
}

class Miner extends TunnelledMasonry {
  constructor(
    private readonly request: MasonryRequest,
    rng: () => number
  ) {
    super(request.width, request.height, request.seed, rng);
  }

  build(): DungeonLayout {
    this.digChambers();
    this.digTunnels();
    this.breakSpurs();
    this.takeInMouths();
    this.raisePalisades();
    return trimmed(this.finished());
  }

  private between([least, most]: readonly [number, number]): number {
    return least + this.roll(most - least + 1);
  }

  /**
   * Digs the chambers asked for, the great ones first. On a board smaller than so many chambers are dug on,
   * they are all smaller by as much.
   */
  private digChambers(): void {
    const { roomCount } = this.request;
    const full = cavernBoardFor(roomCount);
    const scale = Math.min(1, Math.sqrt((this.width * this.height) / (full.width * full.height)));
    const sides = ([least, most]: readonly [number, number]): [number, number] => [
      Math.max(LEAST_SIDE, Math.round(least * scale)),
      Math.max(LEAST_SIDE, Math.round(most * scale)),
    ];
    for (const lot of CHAMBER_LOTS) {
      const [w, h] = [sides(lot.w), sides(lot.h)];
      const wanted = Math.min(roomCount - this.rooms.length, Math.max(1, Math.round(roomCount * lot.share)));
      for (let count = 0; count < wanted; count++) {
        for (let attempt = 0; attempt < ROOMY_TRIES + CLOSE_TRIES; attempt++) {
          const tight = attempt / (ROOMY_TRIES + CLOSE_TRIES);
          const size = {
            w: Math.max(LEAST_SIDE, w[0] - (tight > 0.8 ? 2 : 0), this.between(w) - Math.floor(tight * 3)),
            h: Math.max(LEAST_SIDE, h[0] - (tight > 0.8 ? 1 : 0), this.between(h) - Math.floor(tight * 3)),
          };
          const room = {
            x: 1 + this.roll(this.width - size.w - 1),
            y: 1 + this.roll(this.height - size.h - 1),
            ...size,
          };
          const spared = { x: room.x - 1, y: room.y - 1, w: room.w + 2, h: room.h + 2 };
          if (!this.fits(room) || (attempt < ROOMY_TRIES && !this.isAllRock(spared))) continue;
          this.digChamber(room);
          break;
        }
      }
    }
  }

  private isAllRock(rect: DungeonRect): boolean {
    return cellsIn(rect).every(
      ({ x, y }) =>
        x < 0 || y < 0 || x >= this.width || y >= this.height || this.cells[this.at(x, y)] === DungeonCell.Rock
    );
  }

  /** Digs a chamber in the box it is given, rounded, its rim no two places alike, and as large as it came out. */
  private digChamber(box: DungeonRect): void {
    const waves = [2, 3, 5].map((turns, index) => ({ turns, from: this.rng() * 2 * Math.PI, size: 1 / (index + 1.5) }));
    const [middleX, middleY] = [box.x + (box.w - 1) / 2, box.y + (box.h - 1) / 2];
    const dug = cellsIn(box).filter(({ x, y }) => {
      const [dx, dy] = [(x - middleX) / (box.w / 2), (y - middleY) / (box.h / 2)];
      const round = Math.atan2(dy, dx);
      const ragged = waves.reduce((sum, { turns, from, size }) => sum + Math.sin(round * turns + from) * size, 0);
      return Math.abs(dx) ** 2.6 + Math.abs(dy) ** 2.6 < 1 + ragged * RAGGED;
    });
    const [left, top] = [Math.min(...dug.map(({ x }) => x)), Math.min(...dug.map(({ y }) => y))];
    for (const { x, y } of dug) this.cells[this.at(x, y)] = DungeonCell.Room;
    this.rooms.push({
      x: left,
      y: top,
      w: Math.max(...dug.map(({ x }) => x)) + 1 - left,
      h: Math.max(...dug.map(({ y }) => y)) + 1 - top,
    });
  }

  private digTunnels(): void {
    const centres = this.rooms.map(roomCenter);
    const tree = spanningTree(centres);
    const links = [...tree, ...extraLinks(centres, tree, Math.ceil(this.rooms.length / CHAMBERS_A_LOOP))];
    for (const [from, to] of links) {
      this.digTunnel(centres[from], centres[to]);
      this.passages.push([this.rooms[from], this.rooms[to]]);
    }
  }

  private digTunnel(from: DungeonPoint, to: DungeonPoint): void {
    const wide = this.pick(TUNNEL_WIDTHS);
    const at = { ...from };
    this.clear(at, wide);
    while (at.x !== to.x || at.y !== to.y) {
      const [dx, dy] = [to.x - at.x, to.y - at.y];
      const longer: Axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      const axis = dx === 0 ? 'y' : dy === 0 ? 'x' : this.rng() < STEADY_CHANCE ? longer : other(longer);
      at[axis] += Math.sign(axis === 'x' ? dx : dy);
      this.clear(at, wide);
    }
  }

  private clear({ x, y }: DungeonPoint, wide: number): void {
    for (const cell of cellsIn({ x, y, w: wide, h: wide })) {
      if (cell.x < 1 || cell.y < 1 || cell.x > this.width - 2 || cell.y > this.height - 2) continue;
      const at = this.at(cell.x, cell.y);
      if (this.cells[at] === DungeonCell.Rock) this.cells[at] = DungeonCell.Corridor;
    }
  }

  private isOpen(x: number, y: number): boolean {
    return this.cells[this.at(x, y)] !== DungeonCell.Rock;
  }

  /** Breaks away most of the rock that sticks out into the open, and leaves some that stands clear of all else as pillars. */
  private breakSpurs(): void {
    for (let y = 1; y < this.height - 1; y++) {
      for (let x = 1; x < this.width - 1; x++) {
        if (this.isOpen(x, y)) continue;
        const open = [this.isOpen(x - 1, y), this.isOpen(x + 1, y), this.isOpen(x, y - 1), this.isOpen(x, y + 1)];
        const sides = open.filter(Boolean).length;
        if (sides === 4 && this.rng() < PILLAR_CHANCE) {
          this.raisePier({ x, y });
        } else if (sides === 4 || (sides === 3 && this.rng() < SPUR_CHANCE)) {
          this.cells[this.at(x, y)] = DungeonCell.Corridor;
        }
      }
    }
    if (this.piers.length > 0) this.halls.push([...this.piers]);
  }

  /** Counts what the tunnels dug inside the bounds of a chamber as its floor. */
  private takeInMouths(): void {
    for (const { x, y } of this.rooms.flatMap(cellsIn)) {
      if (this.cells[this.at(x, y)] === DungeonCell.Corridor) this.cells[this.at(x, y)] = DungeonCell.Room;
    }
  }

  /** Shuts some of the tunnels off where they come to a chamber, rock to rock, with a door in the palisade. */
  private raisePalisades(): void {
    const wanted = Math.ceil(this.rooms.length / CHAMBERS_A_PALISADE);
    const raised: DungeonPoint[] = [];
    for (const { from, along, length } of this.shuffled(this.narrows())) {
      if (raised.length >= wanted) return;
      if (raised.some(({ x, y }) => Math.abs(x - from.x) + Math.abs(y - from.y) < PALISADES_APART + length)) continue;
      const door = length > 2 ? 1 + this.roll(length - 2) : this.roll(length);
      for (let at = 0; at < length; at++) {
        if (at === door) continue;
        const cell = shifted(from, along, at);
        this.cells[this.at(cell.x, cell.y)] = DungeonCell.Rock;
        this.grates.push(cell);
      }
      this.open('door', shifted(from, along, door), along, 1);
      raised.push(from);
    }
  }

  /** The places a tunnel comes to a chamber between rock on either side, and runs on all the breadth of it. */
  private narrows(): { from: DungeonPoint; along: Axis; length: number }[] {
    const found: { from: DungeonPoint; along: Axis; length: number }[] = [];
    const kindAt = (cell: DungeonPoint): number => this.cells[this.at(cell.x, cell.y)];
    for (const along of ['x', 'y'] as const) {
      const ahead = other(along);
      for (let y = 1; y < this.height - 1; y++) {
        for (let x = 1; x < this.width - 1; x++) {
          const from = { x, y };
          if (kindAt(from) !== DungeonCell.Corridor || kindAt(shifted(from, along, -1)) !== DungeonCell.Rock) continue;
          let length = 1;
          while (kindAt(shifted(from, along, length)) === DungeonCell.Corridor) length++;
          if (length > PALISADE_LONGEST || kindAt(shifted(from, along, length)) !== DungeonCell.Rock) continue;
          const cells = Array.from({ length }, (_, at) => shifted(from, along, at));
          const sides = [-1, 1].map((by) => cells.map((cell) => kindAt(shifted(cell, ahead, by))));
          if (sides.some((side) => side.includes(DungeonCell.Rock))) continue;
          if (sides.some((side) => side.every((kind) => kind === DungeonCell.Room)))
            found.push({ from, along, length });
        }
      }
    }
    return found;
  }
}
