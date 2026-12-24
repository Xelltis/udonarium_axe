import { type BondedPiece, boundBelow, boundTo } from '@axe/domain/tabletop/move/piece-bonds';
import {
  distanceBetween,
  gatheredAbout,
  zoneCovers,
  type ZonePoint,
  type ZoneShape,
} from '@axe/domain/tabletop/zone/zone-geometry';
import type { ZoneArrange } from '@axe/domain/tabletop/zone/zone-rules';

/** A token of a zone as it is stood there: where its middle was, how wide it is, and whose side it is on. */
export interface ZoneToken extends BondedPiece {
  readonly point: ZonePoint;
  readonly widthPx: number;
  readonly side: string;
}

/** How far inside a zone's edge, in pixels, a token brought to the edge stands. */
export const INSIDE_EDGE_PX = 2;

/** How far apart down the table two tokens still stand in one row, in pixels. */
const SAME_ROW_PX = 0.5;

/** How close a column's tokens are stood, by their width, each tried where the one before holds too few. */
const COLUMN_CLOSENESS = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3];

/**
 * Where each token of a zone stands once gathered the way the room asks, by its piece, as the middle
 * of the token.
 *
 * In a ring, the tokens stand evenly round the centre. In columns, each side stands in a column of its
 * own, as {@link columnSpots} has it. Either way one bound to another stands on it rather than taking a
 * spot of its own. Left where they are, a token stands where it was, or just inside the edge where that
 * is outside the zone.
 */
export function gatheredSpots(
  arrange: ZoneArrange,
  shape: ZoneShape,
  tokens: readonly ZoneToken[],
  cellPx: number
): Map<string, ZonePoint> {
  if (arrange === 'none') return new Map(tokens.map((token) => [token.id, keptInside(shape, token.point)]));
  const inZone = new Set(tokens.map((token) => token.id));
  const anchors = tokens.filter((token) => boundTo(token, inZone) === '');
  const spots = arrange === 'columns' ? columnSpots(shape, anchors) : ringSpots(shape, anchors, cellPx);
  for (const anchor of anchors) {
    for (const id of boundBelow(anchor.id, tokens)) spots.set(id, spots.get(anchor.id)!);
  }
  return spots;
}

/** A point as it is where a zone covers it, and otherwise the nearest just inside the zone's edge. */
export function keptInside(shape: ZoneShape, point: ZonePoint): ZonePoint {
  if (zoneCovers(shape, point)) return point;
  const { centre } = shape;
  const reach = innerReach(shape);
  const dx = point.x - centre.x;
  const dy = point.y - centre.y;
  if (shape.square) {
    const within = (offset: number) => Math.max(-reach, Math.min(reach, offset));
    return { x: centre.x + within(dx), y: centre.y + within(dy) };
  }
  const ratio = reach / Math.hypot(dx, dy);
  return { x: centre.x + dx * ratio, y: centre.y + dy * ratio };
}

/**
 * The point nearest another that is out of every zone, for a piece stepping out of the one it stands in:
 * past the edge by half the token's width, any way out of it, put where `snap` stands a piece on the
 * table, which answers null off it. Where the ground all round is covered, straight out past the edge.
 */
export function steppedOut(
  shape: ZoneShape,
  zones: readonly ZoneShape[],
  point: ZonePoint,
  widthPx: number,
  snap: (point: ZonePoint) => ZonePoint | null
): ZonePoint {
  const { centre } = shape;
  const from = distanceBetween(centre, point) > 0 ? Math.atan2(point.y - centre.y, point.x - centre.x) : Math.PI / 2;
  const at = (turn: number, further: number): ZonePoint => {
    const across = Math.max(Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn)));
    const past = (shape.square ? shape.reach / across : shape.reach) + widthPx * (0.5 + further) + INSIDE_EDGE_PX;
    return { x: centre.x + Math.cos(turn) * past, y: centre.y + Math.sin(turn) * past };
  };
  const spots: ZonePoint[] = [];
  for (let step = 0; step < 16; step++) {
    for (const further of [0, 0.5, 1, 2]) {
      const spot = snap(at(from + (step * Math.PI) / 8, further));
      if (spot && !zones.some((zone) => zoneCovers(zone, spot))) spots.push(spot);
    }
  }
  return spots.sort((a, b) => distanceBetween(a, point) - distanceBetween(b, point))[0] ?? at(from, 0);
}

/** How far from its centre a token stood in a zone is kept: just inside the edge. */
function innerReach(shape: ZoneShape): number {
  return Math.max(0, shape.reach - INSIDE_EDGE_PX);
}

function ringSpots(shape: ZoneShape, anchors: readonly ZoneToken[], cellPx: number): Map<string, ZonePoint> {
  const ring = Math.min(shape.reach * 0.5, cellPx * Math.max(0.6, anchors.length * 0.25));
  const spots = gatheredAbout(shape.centre, anchors.length, ring);
  return new Map(anchors.map((token, index) => [token.id, spots[index]]));
}

/**
 * Stands each side of a zone in a column of its own, the columns evenly across it: half the zone's reach
 * to either side of the centre where there are two.
 *
 * The side standing further to the left on the whole takes the column to the left, so sides changed over
 * by hand stay so; where they stand level, the one with the lowest identifier among its pieces does.
 * Down a column, the tokens keep the order they stood in from the top, one token's width apart, about
 * the height of the centre.
 */
function columnSpots(shape: ZoneShape, anchors: readonly ZoneToken[]): Map<string, ZonePoint> {
  const bySide = new Map<string, ZoneToken[]>();
  for (const token of anchors) bySide.set(token.side, [...(bySide.get(token.side) ?? []), token]);
  const sides = [...bySide.values()]
    .map((tokens) => ({
      tokens,
      across: tokens.reduce((sum, token) => sum + token.point.x, 0) / tokens.length,
      first: tokens.map((token) => token.id).sort()[0],
    }))
    .sort((a, b) => (Math.abs(a.across - b.across) > SAME_ROW_PX ? a.across - b.across : a.first < b.first ? -1 : 1));
  const spots = new Map<string, ZonePoint>();
  sides.forEach(({ tokens }, index) => {
    const across = shape.reach * ((2 * index + 1) / sides.length - 1);
    const ordered = fromTheTop(tokens, shape.centre);
    const cells = columnCells(
      shape,
      across,
      ordered.map((token) => token.widthPx)
    );
    ordered.forEach((token, place) => {
      spots.set(token.id, { x: shape.centre.x + cells[place].x, y: shape.centre.y + cells[place].y });
    });
  });
  return spots;
}

/**
 * Tokens in the order they stand from the top; along one row, the one nearer the middle of the zone
 * first, which is how {@link columnCells} fills a side standing in more than one column.
 */
function fromTheTop(tokens: readonly ZoneToken[], centre: ZonePoint): ZoneToken[] {
  const down = [...tokens].sort((a, b) => a.point.y - b.point.y || (a.id < b.id ? -1 : 1));
  const rows: ZoneToken[][] = [];
  for (const token of down) {
    const row = rows[rows.length - 1];
    if (row && token.point.y - row[0].point.y <= SAME_ROW_PX) row.push(token);
    else rows.push([token]);
  }
  const fromMiddle = (token: ZoneToken) => Math.abs(token.point.x - centre.x);
  return rows.flatMap((row) => row.sort((a, b) => fromMiddle(a) - fromMiddle(b) || (a.id < b.id ? -1 : 1)));
}

/**
 * The places of a side's column, from the zone's centre, a row at a time from the top: one column of
 * tokens edge to edge where the zone is tall enough there; otherwise as many columns as they need, the
 * first full and the rest outward of it filled from the middle, all within the zone, the tokens closer
 * together where full width holds too few of them.
 */
function columnCells(shape: ZoneShape, across: number, widths: readonly number[]): ZonePoint[] {
  const reach = innerReach(shape);
  const heightAt = (x: number): number => {
    if (Math.abs(x) > reach) return -1;
    return shape.square ? reach : Math.sqrt(reach ** 2 - x ** 2);
  };
  const height = Math.max(0, heightAt(across));
  const total = widths.reduce((sum, width) => sum + width, 0);
  let top = -total / 2;
  const edgeToEdge = widths.map((width) => {
    const y = top + width / 2;
    top += width;
    return { x: across, y };
  });
  if (edgeToEdge.every(({ y }) => Math.abs(y) <= height)) return edgeToEdge;

  const outward = across < 0 ? -1 : 1;
  for (const closeness of COLUMN_CLOSENESS) {
    const pitch = Math.max(...widths) * closeness;
    const rows = Math.min(widths.length, Math.floor((2 * height) / pitch) + 1);
    const rowAt = (row: number) => (row - (rows - 1) / 2) * pitch;
    const taken = Array.from({ length: rows }, (_, row) => ({ row, column: 0 }));
    for (let column = 1; taken.length < widths.length; column++) {
      const reachable = heightAt(across + outward * column * pitch);
      if (reachable < 0) break;
      const free = Array.from({ length: rows }, (_, row) => ({ row, column }))
        .filter(({ row }) => Math.abs(rowAt(row)) <= reachable)
        .sort((a, b) => Math.abs(rowAt(a.row)) - Math.abs(rowAt(b.row)) || a.row - b.row);
      taken.push(...free.slice(0, widths.length - taken.length));
    }
    if (taken.length < widths.length) continue;
    return taken
      .sort((a, b) => a.row - b.row || a.column - b.column)
      .map(({ row, column }) => ({ x: across + outward * column * pitch, y: rowAt(row) }));
  }
  const between = (2 * height) / (widths.length - 1);
  return widths.map((_, index) => ({ x: across, y: index * between - height }));
}
