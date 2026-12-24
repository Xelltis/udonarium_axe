import type { FlatPoint } from '@axe/domain/tabletop/solid/range-footprint';
import { edgeKey, sharedEdgeKeys } from '@axe/domain/tabletop/solid/solid-wire';
import type { Vec3 } from '@axe/domain/tabletop/surface-space';

/** What a wall of magic is made of, which says how it is drawn. */
export const SPELL_STUFFS = [
  'flame',
  'ice',
  'stone',
  'thorns',
  'blades',
  'force',
  'wind',
  'prism',
  'gate',
  'water',
] as const;
export type SpellStuff = (typeof SPELL_STUFFS)[number];

/**
 * How a wall of magic stands on the table: a sheet run through points one after another, each at the ground it
 * stands on, so thick, and round again to where it began where it is `closed`; a block over a shape of the board; or
 * a dome from a circle up to a point over the middle of it, over the edges given of its outside, or, where that
 * `isWhole`, a globe as high as it is, the half of it below its middle with the half above.
 */
export type SpellWallShape =
  | { readonly is: 'sheet'; readonly points: readonly Vec3[]; readonly thickPx: number; readonly closed: boolean }
  | { readonly is: 'block'; readonly parts: readonly (readonly FlatPoint[])[]; readonly footPx: number }
  | {
      readonly is: 'dome';
      readonly middle: Vec3;
      readonly radiusPx: number;
      readonly edges: readonly (readonly [FlatPoint, FlatPoint])[];
      readonly isWhole?: true;
    };

type DomeShape = Extract<SpellWallShape, { is: 'dome' }>;

/** A wall of magic standing on the table, as the scene draws it. */
export interface TableWorldSpellWall {
  readonly id: string;
  readonly stuff: SpellStuff;
  readonly shape: SpellWallShape;
  /** How high it stands over where it is. */
  readonly highPx: number;
  /** The colours it is in bands of, from the ground up, as CSS colours; one band of its own colour where not told. */
  readonly bands?: readonly string[];
  /** Whether it is drawn faintly, being where one would stand and not one that does. */
  readonly faint: boolean;
}

/**
 * The triangles of a wall of magic, each corner told by where it is and by how far along the wall and up it that is,
 * in table pixels (`runs`), how far up of its whole height (`rises`), how far along of its whole length (`across`),
 * whether it is of the top of it (`caps`), and the band it is in (`bands`).
 */
export interface SpellWallTriangles {
  readonly points: number[];
  readonly runs: number[];
  readonly rises: number[];
  readonly across: number[];
  readonly caps: number[];
  readonly bands: number[];
}

/** How many strips a dome is made of from its foot to its top, and how wide one goes round it, in radians. */
const DOME_STRIPS = 6;
const DOME_ARC = Math.PI / 18;

/** The furthest out a corner of a sheet is drawn, as many times half its thickness, however sharply it turns. */
const MITRE_MOST = 2;

/**
 * A corner of a triangle: where it is, where on the face it is of, along and up it, how far along of all of the wall, and
 * how far up of it.
 */
type Corner = readonly [Vec3, along: number, up: number, across: number, rise: number];

/** The triangles a wall of magic is drawn with. */
export function spellWallTriangles(wall: TableWorldSpellWall): SpellWallTriangles {
  const { shape } = wall;
  const made = new Made(Math.max(1, wall.highPx), Math.max(1, wall.bands?.length ?? 1));
  if (shape.is === 'sheet') sheetInto(made, shape.points, shape.thickPx / 2, shape.closed);
  else if (shape.is === 'block') blockInto(made, shape.parts, shape.footPx);
  else domeInto(made, shape);
  return made.triangles;
}

/** The triangles of one wall as they are made, its upright faces in a strip for each of its bands. */
class Made {
  readonly triangles: SpellWallTriangles = { points: [], runs: [], rises: [], across: [], caps: [], bands: [] };

  constructor(
    readonly high: number,
    private readonly bands: number
  ) {}

  /** A face standing up between two points of the ground, as high as the wall. */
  upright(a: Vec3, b: Vec3, along: readonly [number, number], length: number): void {
    for (let band = 0; band < this.bands; band++) {
      const [low, top] = [(band / this.bands) * this.high, ((band + 1) / this.bands) * this.high];
      const corner = (at: Vec3, run: number, up: number): Corner => [
        { ...at, z: at.z + up },
        run,
        up,
        run / length,
        up / this.high,
      ];
      const [from, to] = along;
      this.quad([corner(a, from, low), corner(b, to, low), corner(b, to, top), corner(a, from, top)], band, 0);
    }
  }

  /** The top over some points of the ground, as a fan round the first of them, each told where on it that is. */
  top(corners: readonly Vec3[], on: (at: Vec3, nth: number) => readonly [number, number, number]): void {
    const laid = corners.map((at, nth): Corner => [{ ...at, z: at.z + this.high }, ...on(at, nth), 1]);
    for (let i = 1; i + 1 < laid.length; i++) this.face([laid[0], laid[i], laid[i + 1]], this.bands - 1, 1);
  }

  quad([a, b, c, d]: readonly [Corner, Corner, Corner, Corner], band: number, cap: 0 | 1): void {
    this.face([a, b, c], band, cap);
    this.face([a, c, d], band, cap);
  }

  /** The band a point so far up is in. */
  bandAt(share: number): number {
    return Math.min(this.bands - 1, Math.max(0, Math.floor(share * this.bands)));
  }

  private face(corners: readonly Corner[], band: number, cap: 0 | 1): void {
    const { points, runs, rises, across, caps, bands } = this.triangles;
    for (const [at, along, up, share, rise] of corners) {
      points.push(at.x, at.y, at.z);
      runs.push(along, up);
      rises.push(rise);
      across.push(share);
      caps.push(cap);
      bands.push(band);
    }
  }
}

/**
 * A sheet through points, thick to either side of the line through them, its ends closed where it does not go round.
 */
function sheetInto(made: Made, points: readonly Vec3[], half: number, closed: boolean): void {
  const count = points.length;
  if (count < 2) return;
  const nextOf = (at: number): Vec3 | undefined => points[closed ? (at + 1) % count : at + 1];
  const outOf = (a: Vec3, b: Vec3): FlatPoint => {
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.y - a.y) / length, y: (a.x - b.x) / length };
  };
  const sides = points.map((at, nth) => {
    const before = points[nth - 1] ?? (closed ? points[count - 1] : undefined);
    const after = nextOf(nth);
    const one = before ? outOf(before, at) : outOf(at, after as Vec3);
    const other = after ? outOf(at, after) : one;
    const sum = { x: one.x + other.x, y: one.y + other.y };
    const length = Math.hypot(sum.x, sum.y) || 1;
    const out = { x: sum.x / length, y: sum.y / length };
    const reach = half * Math.min(MITRE_MOST, 1 / Math.max(0.01, out.x * one.x + out.y * one.y));
    return [
      { x: at.x + out.x * reach, y: at.y + out.y * reach, z: at.z },
      { x: at.x - out.x * reach, y: at.y - out.y * reach, z: at.z },
    ] as const;
  });
  const legs = points.flatMap((at, nth) => {
    const next = nextOf(nth);
    return next ? [Math.hypot(next.x - at.x, next.y - at.y)] : [];
  });
  const length = legs.reduce((sum, one) => sum + one, 0) || 1;
  let along = 0;
  legs.forEach((leg, nth) => {
    const [[a, b], [c, d]] = [sides[nth], sides[(nth + 1) % count]];
    const run = [along, along + leg] as const;
    made.upright(a, c, run, length);
    made.upright(b, d, run, length);
    made.top([a, c, d, b], (_, corner) => {
      const at = corner === 0 || corner === 3 ? run[0] : run[1];
      return [at, made.high + (corner > 1 ? half * 2 : 0), at / length];
    });
    along += leg;
  });
  if (closed) return;
  for (const [[a, b], at] of [
    [sides[0], 0],
    [sides[count - 1], length],
  ] as const) {
    made.upright(a, b, [at, at + half * 2], length);
  }
}

/** A block over some shapes of the board, with nothing between those of them that lie against each other. */
function blockInto(made: Made, parts: readonly (readonly FlatPoint[])[], foot: number): void {
  const shared = sharedEdgeKeys(parts);
  for (const corners of parts) {
    const on = ({ x, y }: FlatPoint): Vec3 => ({ x, y, z: foot });
    made.top(corners.map(on), ({ x, y }) => [x, y, 0.5]);
    corners.forEach((a, nth) => {
      const b = corners[(nth + 1) % corners.length];
      if (shared.has(edgeKey(a, b))) return;
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const start = (a.x * (b.x - a.x) + a.y * (b.y - a.y)) / length;
      made.upright(on(a), on(b), [start, start + length], length);
    });
  }
}

/**
 * A dome over the edges of the outside of a shape, each drawn out onto the circle about its middle, and, for a globe, the
 * like of it hung from there. What it is made of is laid over it from its top outward, as flat ground is, for none of it
 * to be drawn together there.
 */
function domeInto(made: Made, { middle, radiusPx: radius, edges, isWhole }: DomeShape): void {
  const { x, y } = middle;
  const high = isWhole ? made.high / 2 : made.high;
  const z = isWhole ? middle.z + high : middle.z;
  const turnOf = (at: FlatPoint): number => Math.atan2(at.y - y, at.x - x);
  const onHalf = (turn: number, strip: number, way: 1 | -1): Corner => {
    const up = (strip / DOME_STRIPS) * (Math.PI / 2);
    const out = Math.cos(up) * radius;
    const rise = Math.sin(up) * high * way;
    const at = { x: x + Math.cos(turn) * out, y: y + Math.sin(turn) * out, z: z + rise };
    const off = (1 - strip / DOME_STRIPS) * (Math.PI / 2) * radius;
    return [at, x + Math.cos(turn) * off, y + Math.sin(turn) * off, 0.5, (z + rise - middle.z) / made.high];
  };
  const on = (turn: number, strip: number): Corner => onHalf(turn, strip, 1);
  const under = (turn: number, strip: number): Corner => onHalf(turn, strip, -1);
  for (const [a, b] of edges) {
    const from = turnOf(a);
    const over = Math.atan2(Math.sin(turnOf(b) - from), Math.cos(turnOf(b) - from));
    const steps = Math.max(1, Math.ceil(Math.abs(over) / DOME_ARC));
    for (let step = 0; step < steps; step++) {
      const [left, right] = [from + (over * step) / steps, from + (over * (step + 1)) / steps];
      for (let strip = 0; strip < DOME_STRIPS; strip++) {
        const band = made.bandAt(Math.sin(((strip + 0.5) / DOME_STRIPS) * (Math.PI / 2)));
        made.quad([on(left, strip), on(right, strip), on(right, strip + 1), on(left, strip + 1)], band, 0);
        if (!isWhole) continue;
        made.quad([under(left, strip + 1), under(right, strip + 1), under(right, strip), under(left, strip)], band, 0);
      }
    }
  }
}

/**
 * The edges of the outside of a shape made of cells that look away from a middle, for a dome over them: none of those
 * that look in at it, nor of those along a gap in it.
 */
export function outerEdgesOf(
  parts: readonly (readonly FlatPoint[])[],
  middle: FlatPoint
): (readonly [FlatPoint, FlatPoint])[] {
  const shared = sharedEdgeKeys(parts);
  return parts.flatMap((corners) => {
    const centre = {
      x: corners.reduce((sum, one) => sum + one.x, 0) / corners.length,
      y: corners.reduce((sum, one) => sum + one.y, 0) / corners.length,
    };
    return corners.flatMap((a, nth) => {
      const b = corners[(nth + 1) % corners.length];
      if (shared.has(edgeKey(a, b))) return [];
      const half = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const out = { x: half.x - centre.x, y: half.y - centre.y };
      const away = { x: half.x - middle.x, y: half.y - middle.y };
      const share = (out.x * away.x + out.y * away.y) / (Math.hypot(out.x, out.y) * Math.hypot(away.x, away.y) || 1);
      return share > LOOKS_AWAY ? [[a, b] as const] : [];
    });
  });
}

/**
 * How far an edge has to look away from the middle of a dome to be of the outside of it, as the cosine of the angle.
 */
const LOOKS_AWAY = 0.35;
