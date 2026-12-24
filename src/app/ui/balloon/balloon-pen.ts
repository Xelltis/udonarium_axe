import { clamp } from '@axe/core/util/clamp';
import type { BalloonBox, BalloonOutline, BalloonStroke } from '@axe/ui/balloon/balloon-types';

/** A point in px from the middle of a balloon's box, to the right of it and down. */
export type Point = readonly [number, number];

/** A point of a balloon's edge, and the way out from there. */
export interface EdgePoint {
  readonly x: number;
  readonly y: number;
  readonly outX: number;
  readonly outY: number;
}

/** How many letters across a box is before its edge starts to keep closer to it. */
const ROUND_LETTERS = 7.5;
/** How much squarer an edge is drawn for every letter past that. */
const SQUARED_BY_LETTER = 0.42;
/** How many letters in from a corner of the box its tail keeps. */
const TAIL_FROM_CORNER = 1.5;
/** How many points an edge is followed by before it is shared out evenly. */
const EDGE_STEPS = 480;

/** What the drawing of a shape has at hand: the box, its letter, and the strokes drawn so far. */
export class BalloonPen {
  readonly w: number;
  readonly h: number;
  /** The size of a letter, which everything is drawn in. */
  readonly u: number;
  /** Half the height: how far down from the middle the foot of the box is. */
  readonly foot: number;
  /** How far to the right of the middle the tail grows out, kept clear of the corners of the box. */
  readonly tailAt: number;

  private readonly strokes: BalloonStroke[] = [];
  private state: number;
  private side = 0;
  private above = 0;
  private below = 0;

  /**
   * @param ground The colour the body of the balloon is filled with in place of the shape's own, as
   * `#rrggbb`; the shape's own where empty.
   */
  constructor(
    box: BalloonBox,
    seed: number,
    private readonly ground = ''
  ) {
    this.w = box.width;
    this.h = box.height;
    this.u = box.letter;
    this.foot = box.height / 2;
    const most = Math.max(0, box.width / 2 - TAIL_FROM_CORNER * box.letter);
    this.tailAt = clamp(box.tailAt ?? 0, -most, most);
    this.state = seed >>> 0;
  }

  /** How far down from the middle of the box what is drawn so far reaches, in px. */
  get drawnFoot(): number {
    return this.below;
  }

  /** A number from 0 to 1, the next of those the seed gives. */
  roll(): number {
    this.state = (this.state * 1664525 + 1013904223) % 4294967296;
    return this.state / 4294967296;
  }

  /** How square the edge is drawn, from `least` for a few letters up with how much the box holds. */
  squared(least: number): number {
    const letters = Math.min(this.w, this.h * 3) / this.u;
    return least + Math.max(0, (letters - ROUND_LETTERS) * SQUARED_BY_LETTER);
  }

  /** A fresh sheet for the same box and ground, uneven the way a seed has it. */
  reseeded(seed: number): BalloonPen {
    return new BalloonPen({ width: this.w, height: this.h, letter: this.u, tailAt: this.tailAt }, seed, this.ground);
  }

  /**
   * What the body of the balloon, which its words stand on, is filled with: the ground it was given, as
   * see-through as the shape's own fill `own` where that is, or `own` where it was given none.
   */
  body(own: string): string {
    if (!this.ground) return own;
    return own.length === 9 ? `${this.ground}${own.slice(7)}` : this.ground;
  }

  /** Draws a figure, its line `width` letters wide, and counts how far it reaches. */
  draw(path: BalloonPath, fill: string, stroke = 'none', width = 0, dash: readonly number[] = []): void {
    const line = width * this.u;
    this.strokes.push({
      d: path.d,
      fill,
      stroke,
      width: rounded(line),
      dash: dash.map((length) => rounded(length * this.u)).join(' '),
    });
    const { left, top, right, bottom } = path.bounds;
    this.side = Math.max(this.side, -left + line / 2, right + line / 2);
    this.above = Math.max(this.above, -top + line / 2);
    this.below = Math.max(this.below, bottom + line / 2);
  }

  /** Draws a body and the tail that grows out of it as one, with no line between them. */
  drawJoined(body: BalloonPath, tail: BalloonPath, fill: string, stroke: string, width: number): void {
    this.draw(body, fill, stroke, width);
    this.draw(tail, fill, stroke, width);
    this.draw(body, fill);
  }

  /** What was drawn, and how far it reaches out of the box. */
  outline(): BalloonOutline {
    const past = (reach: number, edge: number) => Math.max(0, Math.ceil(reach - edge));
    return {
      strokes: this.strokes,
      reach: {
        side: past(this.side, this.w / 2),
        above: past(this.above, this.h / 2),
        below: past(this.below, this.h / 2),
      },
    };
  }
}

/** The path of a figure as SVG writes it, and the box its points, and those it bends by, lie in. */
export class BalloonPath {
  d = '';
  readonly bounds = { left: 0, top: 0, right: 0, bottom: 0 };

  /** A path whose every point is turned by some degrees about the middle and grown from it. */
  constructor(
    private readonly turned = 0,
    private readonly grown = 1
  ) {}

  move(to: Point): this {
    return this.add(`M${this.at(to)}`);
  }

  line(to: Point): this {
    return this.add(`L${this.at(to)}`);
  }

  bend(by: Point, to: Point): this {
    return this.add(`Q${this.at(by)} ${this.at(to)}`);
  }

  curve(by: Point, and: Point, to: Point): this {
    return this.add(`C${this.at(by)} ${this.at(and)} ${this.at(to)}`);
  }

  /** A part of a circle bulging out on the left hand of the way from the last point to the next. */
  arc(radius: number, to: Point): this {
    return this.add(`A${rounded(radius)} ${rounded(radius)} 0 0 1 ${this.at(to)}`);
  }

  /** Counts a point the path reaches without naming it, as the top of a bulge. */
  reaching(point: Point): this {
    this.at(point);
    return this;
  }

  close(): this {
    return this.add('Z');
  }

  private add(step: string): this {
    this.d += step;
    return this;
  }

  private at([x, y]: Point): string {
    const angle = (this.turned * Math.PI) / 180;
    const across = (x * Math.cos(angle) - y * Math.sin(angle)) * this.grown;
    const down = (x * Math.sin(angle) + y * Math.cos(angle)) * this.grown;
    const { bounds } = this;
    bounds.left = Math.min(bounds.left, across);
    bounds.right = Math.max(bounds.right, across);
    bounds.top = Math.min(bounds.top, down);
    bounds.bottom = Math.max(bounds.bottom, down);
    return `${rounded(across)} ${rounded(down)}`;
  }
}

/** The line an edge follows, as points near enough to be joined straight, with how far round each of them is. */
interface EdgeLine {
  readonly points: readonly Point[];
  readonly lengths: readonly number[];
  /** Half as wide, and half as high, as the edge is. */
  readonly half: Point;
}

function edgeLineOf(width: number, height: number, squared: number): EdgeLine {
  const out = Math.pow(2, 1 / squared);
  const half: Point = [(width / 2) * out, (height / 2) * out];
  const along = (turn: number, size: number) => size * Math.sign(turn) * Math.abs(turn) ** (2 / squared);
  const points: Point[] = [];
  const lengths = [0];
  for (let i = 0; i <= EDGE_STEPS; i++) {
    const angle = Math.PI / 2 + (i / EDGE_STEPS) * Math.PI * 2;
    points.push([along(Math.cos(angle), half[0]), along(Math.sin(angle), half[1])]);
    if (i > 0) lengths.push(lengths[i - 1] + distance(points[i - 1], points[i]));
  }
  return { points, lengths, half };
}

/**
 * An edge all round a box, through its corners, as `count` points the same way apart: an ellipse where it is
 * `squared` by two, and closer to the box the more. It starts under the middle of the box and goes round
 * with the clock.
 */
export function edgeOf(width: number, height: number, squared: number, count: number): EdgePoint[] {
  const { points, lengths, half } = edgeLineOf(width, height, squared);
  const edge: EdgePoint[] = [];
  for (let j = 0, i = 0; j < count; j++) {
    const far = (lengths[EDGE_STEPS] * j) / count;
    while (lengths[i + 1] < far) i++;
    const part = (far - lengths[i]) / (lengths[i + 1] - lengths[i] || 1);
    const x = points[i][0] + (points[i + 1][0] - points[i][0]) * part;
    const y = points[i][1] + (points[i + 1][1] - points[i][1]) * part;
    const slopeX = (Math.sign(x) * Math.abs(x / half[0]) ** (squared - 1)) / half[0];
    const slopeY = (Math.sign(y) * Math.abs(y / half[1]) ** (squared - 1)) / half[1];
    const steep = Math.hypot(slopeX, slopeY) || 1;
    edge.push({ x, y, outX: slopeX / steep, outY: slopeY / steep });
  }
  return edge;
}

/** How many of something `apart` letters apart go round the edge of a box, `least` at the fewest. */
export function aroundBox(pen: BalloonPen, squared: number, apart: number, least: number): number {
  const round = edgeLineOf(pen.w, pen.h, squared).lengths[EDGE_STEPS];
  return Math.max(least, Math.round(round / (apart * pen.u)));
}

export function outOf({ x, y, outX, outY }: EdgePoint, by: number): Point {
  return [x + outX * by, y + outY * by];
}

export function between([ax, ay]: Point, [bx, by]: Point): Point {
  return [(ax + bx) / 2, (ay + by) / 2];
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function rounded(value: number): number {
  return Math.round(value * 10) / 10;
}
