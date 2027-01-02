import { HandFollowing } from '@axe/domain/tabletop/camera/hand-following';

/** A place a piece stands at on a face: its corner, and how high off the face it is, in table pixels. */
export interface GlidePlace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** A stretch of the way still to go, with how long it takes from where the one before it ends, in milliseconds. */
interface Leg {
  readonly to: GlidePlace;
  readonly ms: number;
}

/**
 * How long a piece that stood still takes over a cell, in milliseconds: as long as it rests on one, walking, and a
 * little more.
 */
const CELL_MS = 120;
/** A piece told of again after longer than this has stood still, in milliseconds, rather than walked slowly. */
const STOOD_MS = 450;
/** How long a stretch takes at the least and at the most, in milliseconds. */
const LEAST_MS = 16;
const MOST_MS = 320;
/** How far behind where it has come to a piece is shown at the most, in milliseconds: it hurries on from there. */
const BEHIND_MS = 240;

/**
 * How a piece is shown to go on from where it stood to where it has been moved, a cell at a time: along the very way it was
 * moved by, at the pace it is moved at, and softly at either end and round a corner. Nothing but what is shown goes by this;
 * the piece itself stands where it was moved to from the first.
 */
export class PieceGlide {
  private readonly legs: Leg[] = [];
  private readonly level = new HandFollowing();
  private readonly height = new HandFollowing();
  private head: GlidePlace;
  private shown: GlidePlace;
  private toldAt = -Infinity;

  /** Starts where the piece stands, on a table whose cells are so many pixels wide. */
  constructor(
    from: GlidePlace,
    private readonly cellPx: number
  ) {
    this.head = this.shown = from;
  }

  /** Where it is shown now. */
  get at(): GlidePlace {
    return this.shown;
  }

  /** Whether it is shown where the piece stands. */
  get isThere(): boolean {
    return this.legs.length < 1 && this.level.isAtRest && this.height.isAtRest;
  }

  /** Has it go on to where the piece has been moved at a moment, in milliseconds, after wherever it was still to go. */
  goTo(to: GlidePlace, nowMs: number): void {
    const from = this.legs.at(-1)?.to ?? this.head;
    const since = nowMs - this.toldAt;
    const byWay = (CELL_MS * Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z)) / Math.max(1, this.cellPx);
    this.legs.push({ to, ms: Math.min(MOST_MS, Math.max(LEAST_MS, since > STOOD_MS ? byWay : since)) });
    this.toldAt = nowMs;
  }

  /** Brings it on by so many milliseconds. */
  goOn(ms: number): void {
    const before = this.head;
    const left = this.legs.reduce((sum, leg) => sum + leg.ms, 0);
    this.walk(ms * Math.max(1, left / BEHIND_MS));
    this.level.heard({ across: this.head.x - before.x, down: this.head.y - before.y });
    this.height.heard({ across: this.head.z - before.z, down: 0 });
    const { across, down } = this.level.goOn(ms);
    const { across: up } = this.height.goOn(ms);
    this.shown = { x: this.shown.x + across, y: this.shown.y + down, z: this.shown.z + up };
    if (this.isThere) this.shown = this.head;
  }

  /** Brings the head of it on along the way, evenly over each stretch. */
  private walk(ms: number): void {
    let left = ms;
    while (left > 0 && this.legs.length > 0) {
      const [{ to, ms: takes }] = this.legs;
      if (takes <= left) {
        this.head = to;
        this.legs.shift();
        left -= takes;
        continue;
      }
      const share = left / takes;
      const along = (a: number, b: number) => a + (b - a) * share;
      this.head = { x: along(this.head.x, to.x), y: along(this.head.y, to.y), z: along(this.head.z, to.z) };
      this.legs[0] = { to, ms: takes - left };
      left = 0;
    }
  }
}
