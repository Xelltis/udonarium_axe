import { cellCenter } from '@axe/domain/map-editor/grid-cells';
import type { CellLayer, FillStyle, MapLayer, MapScene, SoftStroke } from '@axe/domain/map-editor/scene';
import { parseCellKey } from '@axe/domain/map-editor/scene';
import { reachOfStroke } from '@axe/domain/map-editor/soft-paint';

/** A part of the picture of a map, as wide as so many of its cells. */
export interface CellsBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** A layer of cells as it was, by what it is told from itself by later: its cells and strokes are changed in place. */
interface CellsSeen {
  readonly cells: Readonly<Record<string, FillStyle>>;
  readonly after: Readonly<Record<string, number>>;
  readonly strokes: readonly StrokeSeen[];
  /** What lies under the walls on its cells (see `floorsToWalls`). */
  readonly split: NonNullable<CellLayer['split']>;
}

/** A stroke as it was: the way of one still being painted goes on in the same list. */
interface StrokeSeen {
  readonly stroke: SoftStroke;
  readonly length: number;
}

/** What a floor was painted from, to tell later where it was changed since. */
export interface FloorSeen {
  /** All that a change of has the whole of it painted anew: how the map is laid out, and every layer but for its cells. */
  readonly told: string;
  readonly cells: ReadonlyMap<string, CellsSeen>;
}

function isCells(layer: MapLayer): layer is CellLayer {
  return layer.kind === 'cell';
}

/** Takes down what a floor is painted from now. */
export function floorSeen({ cols, rows, cellPx, gridType, background, layers }: MapScene): FloorSeen {
  const bare = layers.map((layer) => {
    if (!isCells(layer)) return layer;
    const { id, visible, opacity } = layer;
    return [id, visible, opacity];
  });
  const cells = layers.filter(isCells).map((layer): [string, CellsSeen] => [
    layer.id,
    {
      cells: { ...layer.cells },
      after: { ...layer.after },
      strokes: (layer.strokes ?? []).map((stroke) => ({ stroke, length: stroke.points.length })),
      split: layer.split ?? {},
    },
  ]);
  return { told: JSON.stringify([cols, rows, cellPx, gridType, background, bare]), cells: new Map(cells) };
}

/** The part of a map its floor was changed in from one time to another: all of it as `whole`, and null for none of it. */
export function floorChangedIn(
  before: FloorSeen,
  now: FloorSeen,
  { gridType }: Pick<MapScene, 'gridType'>
): CellsBox | 'whole' | null {
  if (before.told !== now.told) return 'whole';
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  const reach = (x: number, y: number, by: number) => {
    [left, top] = [Math.min(left, x - by), Math.min(top, y - by)];
    [right, bottom] = [Math.max(right, x + by), Math.max(bottom, y + by)];
  };
  for (const [id, is] of now.cells) {
    const was = before.cells.get(id)!;
    for (const key of cellsChanged(was, is)) {
      const { col, row } = parseCellKey(key);
      const { x, y } = cellCenter(gridType, col, row, 1);
      reach(x, y, 1);
    }
    for (const { points, by } of strokesChanged(was.strokes, is.strokes)) {
      for (let at = 0; at + 1 < points.length; at += 2) reach(points[at], points[at + 1], by);
    }
  }
  return left > right ? null : { left, top, right, bottom };
}

function cellsChanged(was: CellsSeen, is: CellsSeen): string[] {
  const changed: string[] = [];
  for (const key in is.cells) {
    if (was.cells[key] !== is.cells[key] || was.after[key] !== is.after[key]) changed.push(key);
  }
  for (const key in was.cells) if (!(key in is.cells)) changed.push(key);
  for (const key in is.after) if (!(key in is.cells) && was.after[key] !== is.after[key]) changed.push(key);
  for (const key in was.after) if (!(key in is.after) && !(key in is.cells)) changed.push(key);
  for (const key in is.split) if (was.split[key] !== is.split[key]) changed.push(key);
  for (const key in was.split) if (!(key in is.split)) changed.push(key);
  return changed;
}

/** The ways strokes were painted along that differ from one time to another: of one that only went on, the end of it. */
function strokesChanged(
  was: readonly StrokeSeen[],
  is: readonly StrokeSeen[]
): { readonly points: readonly number[]; readonly by: number }[] {
  const from = is.findIndex(({ stroke, length }, at) => stroke !== was[at]?.stroke || length !== was[at].length);
  const first = from < 0 ? is.length : from;
  const [old, late] = [was.slice(first), is.slice(first)];
  if (old.length === 1 && late.length === 1 && goesOnFrom(old[0], late[0])) {
    const { stroke } = late[0];
    return [{ points: stroke.points.slice(Math.max(0, old[0].length - 4)), by: reachOfStroke(stroke) }];
  }
  return [...old, ...late].map(({ stroke }) => ({ points: stroke.points, by: reachOfStroke(stroke) }));
}

/** Whether a stroke is another gone further, all of that but its last point being where it was. */
function goesOnFrom({ stroke: was, length }: StrokeSeen, { stroke: is }: StrokeSeen): boolean {
  if (was.id !== is.id || was.radius !== is.radius || was.rough !== is.rough || was.fill !== is.fill) return false;
  if (is.points.length < length) return false;
  for (let at = 0; at < length - 2; at++) if (was.points[at] !== is.points[at]) return false;
  return true;
}
