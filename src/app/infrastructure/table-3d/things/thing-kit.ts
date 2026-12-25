import { BufferAttribute, BufferGeometry, Color, ShapeUtils, Vector2 } from 'three/webgpu';

/*
 * What the things effects throw are put together from: plates with sharpened edges, blades with a
 * ridge down them, rods, turned bodies, rings and boxes, each painted a colour and a finish. A thing lies
 * along x, from its butt to its tip, a length of one from end to end, its flat side looking along z,
 * and is turned about where nothing is.
 */

/** A place in the thing: along it, across it and off its flat side. */
export type Place = readonly [x: number, y: number, z: number];
/** A place in the plane of the thing's flat side. */
export type Flat = readonly [x: number, y: number];

/** What a part is painted: its colour, how much it shines as metal, and how much it takes the colour of the effect. */
export interface Paint {
  readonly color: string;
  readonly metal?: number;
  readonly tinted?: number;
}

export const STEEL: Paint = { color: '#aeb8c4', metal: 1 };
export const EDGE: Paint = { color: '#eef4fb', metal: 1 };
export const IRON: Paint = { color: '#535b66', metal: 0.8 };
export const GOLD: Paint = { color: '#d9a441', metal: 1 };
export const WOOD: Paint = { color: '#8b5a31' };
export const DARK_WOOD: Paint = { color: '#5d3a20' };
export const LEATHER: Paint = { color: '#4a2d20' };
export const ROPE: Paint = { color: '#cdb487' };
/** What takes the colour of the effect: cloth, enamel, glass. */
export const DYED: Paint = { color: '#ffffff', tinted: 1 };
export const ENAMEL: Paint = { color: '#ffffff', tinted: 1, metal: 0.6 };

/** Gathers the parts of a thing, a triangle at a time. */
export class ThingKit {
  private readonly points: number[] = [];
  private readonly normals: number[] = [];
  private readonly paints: number[] = [];
  private readonly finishes: number[] = [];
  private readonly shade = new Color();

  /** A face through three places or more in a row round it, flat, each corner with a way of its own to look where it is given. */
  face(corners: readonly Place[], paint: Paint, looks?: readonly Place[]): this {
    const flat = facing(corners);
    this.shade.setStyle(paint.color);
    for (let next = 1; next < corners.length - 1; next++) {
      for (const at of [0, next, next + 1]) {
        this.points.push(...corners[at]);
        this.normals.push(...(looks?.[at] ?? flat));
        this.paints.push(this.shade.r, this.shade.g, this.shade.b);
        this.finishes.push(paint.metal ?? 0, paint.tinted ?? 0);
      }
    }
    return this;
  }

  /**
   * A plate cut to an outline, `thick` at its middle, its edge ground down on both sides over `ground`
   * in from it to nothing, or left square with none. An outline goes round either way.
   */
  plate(outline: readonly Flat[], thick: number, ground: number, paint: Paint, edge: Paint = paint): this {
    const round = area(outline) < 0 ? [...outline].reverse() : outline;
    const half = thick / 2;
    const inner = ground > 0 ? inset(round, ground) : round;
    const cut = ShapeUtils.triangulateShape(
      inner.map(([x, y]) => new Vector2(x, y)),
      []
    );
    for (const [a, b, c] of cut) {
      const up = [a, b, c].map((at): Place => [inner[at][0], inner[at][1], half]);
      this.face(up, paint).face(
        [...up].reverse().map(([x, y]): Place => [x, y, -half]),
        paint
      );
    }
    round.forEach(([x, y], at) => {
      const next = (at + 1) % round.length;
      const [nx, ny] = round[next];
      const [ix, iy] = inner[at];
      const [jx, jy] = inner[next];
      if (ground > 0) {
        this.face(
          [
            [ix, iy, half],
            [x, y, 0],
            [nx, ny, 0],
            [jx, jy, half],
          ],
          edge
        );
        this.face(
          [
            [ix, iy, -half],
            [jx, jy, -half],
            [nx, ny, 0],
            [x, y, 0],
          ],
          edge
        );
      } else {
        this.face(
          [
            [x, y, half],
            [x, y, -half],
            [nx, ny, -half],
            [nx, ny, half],
          ],
          edge
        );
      }
    });
    return this;
  }

  /**
   * A blade with a ridge down its middle, by how wide to either side and how thick it is at places along
   * it; a side may be left narrower than the other, for a blade of one edge.
   */
  blade(
    stations: readonly { x: number; wide: number; thick: number; y?: number; other?: number }[],
    paint: Paint,
    edge = paint
  ): this {
    for (let at = 0; at < stations.length - 1; at++) {
      const [from, to] = [stations[at], stations[at + 1]];
      const mid = (one: typeof from) => one.y ?? 0;
      for (const side of [1, -1]) {
        const wideOf = (one: typeof from) => mid(one) + side * (side > 0 ? one.wide : (one.other ?? one.wide));
        for (const up of [1, -1]) {
          const corners: Place[] = [
            [from.x, mid(from), (up * from.thick) / 2],
            [from.x, wideOf(from), 0],
            [to.x, wideOf(to), 0],
            [to.x, mid(to), (up * to.thick) / 2],
          ];
          this.face(side * up > 0 ? [...corners].reverse() : corners, side > 0 ? edge : paint);
        }
      }
    }
    return this;
  }

  /** A body turned about a line from one place, given as how far along the line and how far out from it: a rod, a bottle, a ball. */
  turned(
    from: Place,
    along: Place,
    profile: readonly Flat[],
    sides: number,
    paint: Paint | ((at: number) => Paint)
  ): this {
    const axis = unit(along);
    const across = unit(cross(axis, Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]));
    const lift = cross(across, axis);
    const placed = (far: number, out: number, turn: number): Place => {
      const [c, s] = [Math.cos(turn) * out, Math.sin(turn) * out];
      return [0, 1, 2].map((n) => from[n] + axis[n] * far + across[n] * c + lift[n] * s) as unknown as Place;
    };
    for (let at = 0; at < profile.length - 1; at++) {
      const [[x0, r0], [x1, r1]] = [profile[at], profile[at + 1]];
      const slope = Math.atan2(r0 - r1, x1 - x0);
      const looks = (turn: number): Place =>
        [0, 1, 2].map(
          (n) => axis[n] * Math.sin(slope) + (across[n] * Math.cos(turn) + lift[n] * Math.sin(turn)) * Math.cos(slope)
        ) as unknown as Place;
      for (let side = 0; side < sides; side++) {
        const [a, b] = [(side / sides) * Math.PI * 2, ((side + 1) / sides) * Math.PI * 2];
        const corners = [placed(x0, r0, a), placed(x1, r1, a), placed(x1, r1, b), placed(x0, r0, b)];
        this.face(corners, typeof paint === 'function' ? paint(at) : paint, [looks(a), looks(a), looks(b), looks(b)]);
      }
    }
    return this;
  }

  /** A rod from one place to another, as thick at each end as given, its ends closed. */
  rod(from: Place, to: Place, r0: number, r1: number, sides: number, paint: Paint): this {
    const along: Place = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const long = Math.hypot(...along);
    return this.turned(
      from,
      along,
      [
        [0, 0],
        [0, r0],
        [long, r1],
        [long, 0],
      ],
      sides,
      paint
    );
  }

  /** A ball about a place, squashed along a line by `squash`. */
  ball(middle: Place, radius: number, sides: number, paint: Paint, along: Place = [1, 0, 0], squash = 1): this {
    const rings = Math.max(4, Math.round(sides / 2));
    const profile = Array.from({ length: rings + 1 }, (_unused, at): Flat => {
      const turn = (at / rings) * Math.PI;
      return [-Math.cos(turn) * radius * squash, Math.sin(turn) * radius];
    });
    return this.turned(middle, along, profile, sides, paint);
  }

  /** A ring about a place, round a line: how far out its middle runs and how thick it is. */
  ring(middle: Place, about: Place, radius: number, thick: number, sides: number, paint: Paint, long = 0): this {
    const axis = unit(about);
    const across = unit(cross(axis, Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const lift = cross(axis, across);
    const spots = 6;
    const placed = (turn: number, round: number): { at: Place; looks: Place } => {
      const out = [0, 1, 2].map((n) => across[n] * Math.cos(turn) + lift[n] * Math.sin(turn));
      const looks = out.map((one, n) => one * Math.cos(round) + axis[n] * Math.sin(round)) as unknown as Place;
      const drawn = lift.map((one) => one * Math.sign(Math.sin(turn)) * long);
      const at = out.map((one, n) => middle[n] + one * radius + drawn[n] + looks[n] * thick) as unknown as Place;
      return { at, looks };
    };
    for (let side = 0; side < sides; side++) {
      for (let spot = 0; spot < spots; spot++) {
        const [a, b] = [side, side + 1].map((n) => (n / sides) * Math.PI * 2);
        const [c, d] = [spot, spot + 1].map((n) => (n / spots) * Math.PI * 2);
        const corners = [placed(a, c), placed(b, c), placed(b, d), placed(a, d)];
        this.face(
          corners.map((one) => one.at),
          paint,
          corners.map((one) => one.looks)
        );
      }
    }
    return this;
  }

  /** A box about a place, its corners cut off by `cut`. */
  box([x, y, z]: Place, [wide, deep, tall]: Place, cut: number, paint: Paint, edge: Paint = paint): this {
    const outline: Flat[] = [
      [x - wide / 2 + cut, y - deep / 2],
      [x + wide / 2 - cut, y - deep / 2],
      [x + wide / 2, y - deep / 2 + cut],
      [x + wide / 2, y + deep / 2 - cut],
      [x + wide / 2 - cut, y + deep / 2],
      [x - wide / 2 + cut, y + deep / 2],
      [x - wide / 2, y + deep / 2 - cut],
      [x - wide / 2, y - deep / 2 + cut],
    ];
    const inner = inset(outline, cut);
    const half = tall / 2;
    const shoulder = half - cut;
    for (const up of [1, -1]) {
      const lid = inner.map(([px, py]): Place => [px, py, z + up * half]);
      this.face(up > 0 ? lid : [...lid].reverse(), paint);
      outline.forEach(([px, py], at) => {
        const next = (at + 1) % outline.length;
        const [nx, ny] = outline[next];
        const corners: Place[] = [
          [inner[at][0], inner[at][1], z + up * half],
          [px, py, z + up * shoulder],
          [nx, ny, z + up * shoulder],
          [inner[next][0], inner[next][1], z + up * half],
        ];
        this.face(up > 0 ? corners : [...corners].reverse(), edge);
      });
    }
    outline.forEach(([px, py], at) => {
      const [nx, ny] = outline[(at + 1) % outline.length];
      this.face(
        [
          [px, py, z + shoulder],
          [px, py, z - shoulder],
          [nx, ny, z - shoulder],
          [nx, ny, z + shoulder],
        ],
        paint
      );
    });
    return this;
  }

  /** The thing as a shape the scene draws: where each corner is, the way it looks, its colour and its finish. */
  made(): BufferGeometry {
    const shape = new BufferGeometry();
    shape.setAttribute('position', new BufferAttribute(new Float32Array(this.points), 3));
    shape.setAttribute('normal', new BufferAttribute(new Float32Array(this.normals), 3));
    shape.setAttribute('paint', new BufferAttribute(new Float32Array(this.paints), 3));
    shape.setAttribute('finish', new BufferAttribute(new Float32Array(this.finishes), 2));
    shape.setAttribute('swell', new BufferAttribute(this.swelling(), 3));
    return shape;
  }

  /** The way each corner is let out for the outline round the thing: the way all the faces that meet there look together. */
  private swelling(): Float32Array {
    const meeting = new Map<string, [number, number, number]>();
    const keyOf = (at: number) => [0, 1, 2].map((n) => Math.round(this.points[at + n] * 2000)).join();
    for (let at = 0; at < this.points.length; at += 3) {
      const key = keyOf(at);
      const sum = meeting.get(key) ?? [0, 0, 0];
      for (const n of [0, 1, 2]) sum[n] += this.normals[at + n];
      meeting.set(key, sum);
    }
    const swell = new Float32Array(this.points.length);
    for (let at = 0; at < this.points.length; at += 3) swell.set(unit(meeting.get(keyOf(at))!), at);
    return swell;
  }
}

function cross(a: Place, b: Place): Place {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function unit([x, y, z]: Place): Place {
  const long = Math.hypot(x, y, z) || 1;
  return [x / long, y / long, z / long];
}

/** The way a face looks, by the corners round it: taken over all of them, as two may fall on one place. */
function facing(corners: readonly Place[]): Place {
  const sum = [0, 0, 0];
  corners.forEach((corner, at) => {
    const next = corners[(at + 1) % corners.length];
    cross(corner, next).forEach((one, n) => (sum[n] += one));
  });
  return unit(sum as unknown as Place);
}

function area(outline: readonly Flat[]): number {
  return outline.reduce((sum, [x, y], at) => {
    const [nx, ny] = outline[(at + 1) % outline.length];
    return sum + (x * ny - nx * y) / 2;
  }, 0);
}

/** An outline drawn in from its edge by `by`, each corner along the middle of its two sides. */
function inset(outline: readonly Flat[], by: number): Flat[] {
  return outline.map(([x, y], at) => {
    const [px, py] = outline[(at + outline.length - 1) % outline.length];
    const [nx, ny] = outline[(at + 1) % outline.length];
    const inward = ([ax, ay]: Flat, [bx, by2]: Flat): Flat => {
      const long = Math.hypot(bx - ax, by2 - ay) || 1;
      return [-(by2 - ay) / long, (bx - ax) / long];
    };
    const [ax, ay] = inward([px, py], [x, y]);
    const [bx, by2] = inward([x, y], [nx, ny]);
    const lean = Math.max(0.35, 1 + ax * bx + ay * by2);
    return [x + ((ax + bx) / lean) * by, y + ((ay + by2) / lean) * by];
  });
}
