export interface Point {
  x: number;
  y: number;
}

export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * A segment that stands between a bottom and a top.
 *
 * Left out, `heightPx` reaches high enough to stop anything: the edge of the table, and
 * anything whose height nobody has said. Left out, `basePx` stands on the floor.
 */
export interface TallSegment extends Segment {
  heightPx?: number;
  basePx?: number;
}

/** Whether a segment hangs clear of the floor, with a way through underneath it. */
export function segmentFloats(seg: TallSegment): boolean {
  return seg.basePx !== undefined && seg.basePx > 0;
}

/**
 * The answers `segmentsAbove` has given, held against the list they were drawn from, so a scene
 * that is asked the same question by every piece on it pays for it once. A list is built whole and
 * never added to afterwards, and the answers go when it does.
 */
const aboveByList = new WeakMap<readonly TallSegment[], Map<number, readonly TallSegment[]>>();

/** Well above the handful of eye heights one scene holds, and a guard against an unbounded map. */
const ABOVE_MEMO_LIMIT = 64;

/**
 * The segments that still stand in the way of an eye at this height: those at least as tall as the
 * eye, those of unknown height, and those hanging clear of the floor.
 *
 * Anything shorter than the eye is looked over, and a character who has climbed a tower is above
 * most of what stood in the way on the ground. An eye at or below the floor gets the list back
 * unchanged. The same list and height hand back the same array, so it must not be changed.
 */
export function segmentsAbove(segments: readonly TallSegment[], eyeZ: number): readonly TallSegment[] {
  if (!(eyeZ > 0)) return segments;

  let byEye = aboveByList.get(segments);
  if (!byEye) {
    byEye = new Map();
    aboveByList.set(segments, byEye);
  }
  const remembered = byEye.get(eyeZ);
  if (remembered) return remembered;

  // Level with the top is not above it: an eye at the height of a wall sees none of the far
  // side, and a character standing on something is above it by its own eye height anyway.
  const above = segments.filter((seg) => seg.heightPx === undefined || seg.heightPx >= eyeZ || segmentFloats(seg));
  if (byEye.size >= ABOVE_MEMO_LIMIT) byEye.clear();
  byEye.set(eyeZ, above);
  return above;
}

/** The four edges of a rectangle turned about its centre by the given degrees. */
export function rectangleSegments(x: number, y: number, width: number, height: number, rotateDeg: number): Segment[] {
  const cx = x + width / 2;
  const cy = y + height / 2;
  const rad = (rotateDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const halfW = width / 2;
  const halfH = height / 2;
  const local: Point[] = [
    { x: -halfW, y: -halfH },
    { x: halfW, y: -halfH },
    { x: halfW, y: halfH },
    { x: -halfW, y: halfH },
  ];
  const corners = local.map((p) => ({ x: cx + p.x * cos - p.y * sin, y: cy + p.x * sin + p.y * cos }));
  const segments: Segment[] = [];
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % corners.length];
    segments.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
  }
  return segments;
}

/** The four edges of the table, so that no look or light leaves it. */
export function perimeterSegments(widthPx: number, heightPx: number): Segment[] {
  return rectangleSegments(0, 0, widthPx, heightPx, 0);
}

function cross(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (by - ay) * (cx - bx) - (bx - ax) * (cy - by);
}

/**
 * Whether segment AB and segment CD properly cross. Touching at an end, or lying along one another,
 * does not count.
 */
export function segmentsCross(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): boolean {
  const d1 = cross(cx, cy, dx, dy, ax, ay);
  const d2 = cross(cx, cy, dx, dy, bx, by);
  const d3 = cross(ax, ay, bx, by, cx, cy);
  const d4 = cross(ax, ay, bx, by, dx, dy);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/**
 * How far along AB the two segments meet, or nothing if they do not.
 *
 * The same crossing test, keeping the number it already worked out rather than throwing it
 * away: it is what says how high a line of sight has risen where something stands in it.
 */
export function crossingAlong(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): number | null {
  const d1 = cross(cx, cy, dx, dy, ax, ay);
  const d2 = cross(cx, cy, dx, dy, bx, by);
  const d3 = cross(ax, ay, bx, by, cx, cy);
  const d4 = cross(ax, ay, bx, by, dx, dy);
  const crosses = ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
  if (!crosses) return null;
  return d1 / (d1 - d2);
}

/** Whether something standing between a bottom and a top reaches a height. */
function standsAt(seg: TallSegment, z: number): boolean {
  if (seg.basePx !== undefined && z < seg.basePx) return false;
  return seg.heightPx === undefined || seg.heightPx >= z;
}

/**
 * Whether a line of sight from one height to another clears everything standing in it.
 *
 * A wall stops a look only where the look passes through it: a head on a roof is seen over the
 * parapet from far enough back and not from the foot of it, and a look that ducks under a
 * bridge comes out the far side.
 */
export function segmentBlocks(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  seg: TallSegment
): boolean {
  const at = crossingAlong(ax, ay, bx, by, seg.x1, seg.y1, seg.x2, seg.y2);
  return at !== null && standsAt(seg, az + (bz - az) * at);
}

/** How near the line of a look the end of a wall lies for the look to brush it, in table pixels. */
const BRUSH_PX = 1e-6;

/** A stretch of a look that lies on the ends or along the face of a wall, and the sides the wall is on. */
interface Brush {
  from: number;
  to: number;
  left: boolean;
  right: boolean;
}

/**
 * One look from a point and height to another, held against the walls one at a time.
 *
 * A wall the look runs through stops it. A look that only brushes the end of a wall goes by, so a
 * doorway is looked through from corner to corner; but not where there is wall on both sides of
 * it as it brushes. That is the joint between two stones of one wall, or two that meet corner to
 * corner, or the corner of a stone the look runs on into. Looks between the middles of cells run
 * through such corners all the time, every one that goes at forty-five degrees among them.
 */
export class Look {
  private brushes: Brush[] | null = null;
  private readonly length: number;

  constructor(
    private readonly ax: number,
    private readonly ay: number,
    private readonly az: number,
    private readonly bx: number,
    private readonly by: number,
    private readonly bz: number
  ) {
    this.length = Math.hypot(bx - ax, by - ay);
  }

  /** Whether a wall stops the look by itself. One it only brushes is kept for `isPinched`. */
  isStoppedBy(seg: TallSegment): boolean {
    const { ax, ay, az, bx, by, bz, length } = this;
    const slack = BRUSH_PX * length;
    const start = cross(ax, ay, bx, by, seg.x1, seg.y1);
    const end = cross(ax, ay, bx, by, seg.x2, seg.y2);
    if ((start > slack && end > slack) || (start < -slack && end < -slack)) return false;
    if (segmentBlocks(ax, ay, az, bx, by, bz, seg)) return true;
    this.brush(seg, Math.abs(start) <= slack ? 0 : start, Math.abs(end) <= slack ? 0 : end);
    return false;
  }

  /** Whether the walls the look has brushed so far stand on both sides of it at one place. */
  isPinched(): boolean {
    const brushes = this.brushes;
    if (!brushes || brushes.length < 2) return false;
    brushes.sort((a, b) => a.from - b.from);
    const slack = BRUSH_PX / this.length;
    let reach = -Infinity;
    let left = false;
    let right = false;
    for (const brush of brushes) {
      if (brush.from > reach + slack) left = right = false;
      left ||= brush.left;
      right ||= brush.right;
      if (left && right) return true;
      reach = Math.max(reach, brush.to);
    }
    return false;
  }

  private brush(seg: TallSegment, start: number, end: number): void {
    if (this.length === 0 || (start !== 0 && end !== 0)) return;
    const startAt = this.along(seg.x1, seg.y1);
    const endAt = this.along(seg.x2, seg.y2);
    const from = start !== 0 ? endAt : end !== 0 ? startAt : Math.min(startAt, endAt);
    const to = start !== 0 ? endAt : end !== 0 ? startAt : Math.max(startAt, endAt);
    const slack = BRUSH_PX / this.length;
    if (to <= slack || from >= 1 - slack) return;
    if (!standsAt(seg, this.heightAt(from)) && !standsAt(seg, this.heightAt(to))) return;
    (this.brushes ??= []).push({ from, to, left: start > 0 || end > 0, right: start < 0 || end < 0 });
  }

  private along(x: number, y: number): number {
    const { ax, ay, bx, by, length } = this;
    return ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (length * length);
  }

  private heightAt(along: number): number {
    return this.az + (this.bz - this.az) * Math.min(1, Math.max(0, along));
  }
}

/**
 * Whether a line of sight from one point and height to another passes every segment, with the
 * heights taken into account. What it may brush past is for `Look` to say.
 */
export function segmentClearBetween(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  segments: readonly TallSegment[]
): boolean {
  const look = new Look(ax, ay, az, bx, by, bz);
  for (const seg of segments) {
    if (look.isStoppedBy(seg)) return false;
  }
  return !look.isPinched();
}

/** Whether a flat line from A to B crosses none of the segments, with heights ignored. */
export function segmentClear(ax: number, ay: number, bx: number, by: number, segments: readonly Segment[]): boolean {
  for (const seg of segments) {
    if (segmentsCross(ax, ay, bx, by, seg.x1, seg.y1, seg.x2, seg.y2)) return false;
  }
  return true;
}
