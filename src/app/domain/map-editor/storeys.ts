import { sameList } from '@axe/core/util/same-list';
import { cellCenter } from '@axe/domain/map-editor/grid-cells';
import { raisedCellsOf } from '@axe/domain/map-editor/raised-floor';
import { aroundCell, builtOn, cornersPast, wallLinesIn } from '@axe/domain/map-editor/rooms';
import {
  cellKey,
  type CellLayer,
  createScene,
  type FunctionLayer,
  type MapScene,
  parseCellKey,
} from '@axe/domain/map-editor/scene';
import { imageBox, within } from '@axe/domain/map-editor/scene-geometry';
import { indoorsOf } from '@axe/domain/map-editor/scene-low-walls';
import type { SceneThing, ThingLook } from '@axe/domain/map-editor/scene-things';
import { pointsUnder } from '@axe/domain/map-editor/soft-paint';
import { clearForStairs, type Stairwell, wellsOverGround, wellsOverStairs } from '@axe/domain/map-editor/stairwells';
import { isWall } from '@axe/domain/map-editor/thing-catalogue';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { isJoinedWall, wallDressed } from '@axe/domain/map-editor/thing-look';
import { footingsOf, meetingIn } from '@axe/domain/map-editor/wall-floors';
import { outlinesOfCorners } from '@axe/domain/map-editor/wall-sides';
import { cellsLookedTo, WITHIN_WALLS } from '@axe/domain/tabletop/cell-sides';
import { cutOut, isWithin } from '@axe/domain/tabletop/convex-outline';
import { mergeMaskToRects } from '@axe/domain/tabletop/dungeon/rect-merge';
import {
  cellCenterOf,
  cellColRow,
  cellCount,
  type CellGrid,
  cellGridOf,
  cellIndexAt,
  cellIndexOf,
  cellPolygonOf,
} from '@axe/domain/tabletop/fog/cell-grid';
import type { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { cutAsTold, type FloorCut, isOnCut, MOST_STOREYS, storeyTold } from '@axe/domain/tabletop/storeys/storey-tag';

/*
 * A map of more than one storey keeps each of those over the ground as a map of its own, as large as itself and laid out
 * on the same cells, with its own layers and things. Whatever works on a map works on a storey of it all the same.
 * Storeys are counted from one, the ground, and what stands on one is as high as it says over the floor of that.
 */

/** How thick the floor of a storey over the ground is, in cells. */
export const SLAB_THICK = 0.25;
/** What a floor is made of where nothing is painted on it, as its edge and its underside are. */
export const SLAB_COLOUR = '#6e5b45';
/** The least and the most a storey is over the one under it, in cells: room to stand up in, and the floor over it. */
export const STOREY_CELLS = { least: 1.5, most: 12, step: 0.25 } as const;
/** How high a storey is over the one under it, in cells, where nothing built there says. */
const PLAIN_STOREY = 2.5;
/** The most cells the floor of a storey runs in one piece either way. */
const LONGEST_SLAB = 12;
/**
 * How far in from the side of its cell a floor ends within a joined wall, in cells, short of the face of the thinnest for
 * its edge to show under none of them; and how far in it is laid behind a solid one.
 */
const KIT_WALL_INSET = 0.47;
const SOLID_WALL_INSET = 0.02;
/** The least of a cell, out of all a square one covers, that is laid as a piece of its own beside a stair. */
const LEAST_PIECE = 0.004;

/** The storeys of a map from the ground up, the map itself the first of them. */
export function storeysOf(scene: MapScene): readonly MapScene[] {
  return scene.upper ? [scene, ...scene.upper] : [scene];
}

/** How high the floor of a storey is walked over the board, in cells: none for the ground. */
export function floorAtOf(scene: MapScene, storey: number): number {
  return storey > 1 ? (scene.upper?.[storey - 2]?.floorAt ?? 0) : 0;
}

/**
 * How high over a storey the next is laid unless told otherwise: on the tallest of its walls, over the floors on posts
 * they stand on.
 */
export function riseOver(scene: MapScene): number {
  const { things = [] } = scene;
  const grid = gridOfScene(scene);
  const footings = footingsOf(scene, grid);
  const footOf = ({ x, y }: SceneThing) =>
    footings.get(cellIndexAt(grid, x * grid.sizePx, y * grid.sizePx))?.lowest ?? 0;
  const tallest = Math.max(
    0,
    ...things.filter(isWall).map((wall) => (footings.size > 0 ? footOf(wall) : 0) + wall.lift + wall.look.height)
  );
  if (tallest < STOREY_CELLS.least) return PLAIN_STOREY;
  return Math.min(STOREY_CELLS.most, tallest);
}

/** Whether there is room for another storey on top of a map. */
export function mayAddStorey(scene: MapScene): boolean {
  return storeysOf(scene).length < MOST_STOREYS;
}

/** Adds a storey on top of a map, bare, and answers which it is. */
export function addStorey(scene: MapScene): number {
  const storeys = storeysOf(scene);
  const top = storeys[storeys.length - 1];
  const made = createScene(scene.cols, scene.rows, scene.cellPx, scene.gridType);
  const floorAt = floorAtOf(scene, storeys.length) + riseOver(top);
  (scene.upper ??= []).push({ ...made, background: 'transparent', gridColor: scene.gridColor, floorAt });
  return storeys.length + 1;
}

/** Takes a storey over the ground away with all that is on it, those over it coming down onto the one under it. */
export function removeStorey(scene: MapScene, storey: number): void {
  const at = storey - 2;
  if (!scene.upper?.[at]) return;
  const fall = floorAtOf(scene, storey) - floorAtOf(scene, storey - 1);
  scene.upper.splice(at, 1);
  for (const over of scene.upper.slice(at)) over.floorAt = (over.floorAt ?? 0) - fall;
  if (scene.upper.length < 1) delete scene.upper;
}

/** Lays the floor of a storey as high over the one under it as told, those over it going up or down along with it. */
export function setStoreyRise(scene: MapScene, storey: number, rise: number): void {
  const at = storey - 2;
  if (!scene.upper?.[at]) return;
  const held = Math.min(STOREY_CELLS.most, Math.max(STOREY_CELLS.least, rise));
  const by = floorAtOf(scene, storey - 1) + held - floorAtOf(scene, storey);
  for (const one of scene.upper.slice(at)) one.floorAt = (one.floorAt ?? 0) + by;
}

/** Has what is true of a map as a whole be true of each storey of it: how large it is, and the cells it is laid out on. */
export function matchStoreys(scene: MapScene, change: (storey: MapScene) => void): void {
  for (const storey of storeysOf(scene)) change(storey);
}

/**
 * What is painted on the storeys over the ground to go off underfoot, each layer telling which it is of: all that is
 * painted there for what it does, as the rest is of the ground alone.
 */
export function triggersOver(scene: MapScene): FunctionLayer[] {
  return (scene.upper ?? []).flatMap(({ layers }, at) =>
    layers
      .filter((layer): layer is FunctionLayer => layer.kind === 'function' && layer.role === 'trigger')
      .map((layer) => {
        const trigger = { ...layer.spec.trigger, storey: storeyTold(at + 2) };
        return { ...layer, spec: { ...layer.spec, trigger } };
      })
  );
}

export function gridOfScene({ cols, rows, cellPx, gridType }: MapScene): CellGrid {
  return cellGridOf(cols, rows, cellPx, gridType);
}

/**
 * The middles of the cells of a map seen from above, in cells from the corner of its picture, two numbers to each: the
 * very same for maps laid out alike.
 */
let middlesLast: { readonly of: string; readonly points: readonly number[] } = { of: '', points: [] };

function middlesOf({ cols, rows, gridType }: MapScene, grid: CellGrid): readonly number[] {
  const of = `${cols}|${rows}|${gridType}`;
  if (middlesLast.of === of) return middlesLast.points;
  const points = Array.from({ length: grid.cols * grid.rows }, (_, cell) => {
    const { col, row } = cellColRow(grid, cell);
    const { x, y } = cellCenter(gridType, col, row, 1);
    return [x, y];
  }).flat();
  middlesLast = { of, points };
  return points;
}

/**
 * The cells of a storey its floor is laid in: those painted, cell by cell or free of them, and those a picture is laid
 * over. What was done to a cell last says whether it is, as `hasPaintAt` has it.
 */
export function floorCellsOf(storey: MapScene): Set<number> {
  const grid = gridOfScene(storey);
  const { cellPx } = storey;
  const middles = middlesOf(storey, grid);
  const floor = new Set<number>();
  for (const layer of storey.layers) {
    if (!layer.visible) continue;
    if (layer.kind === 'cell') for (const cell of cellsPaintedOn(layer, grid, middles)) floor.add(cell);
    if (layer.kind !== 'image') continue;
    const boxes = layer.items.map(imageBox);
    for (let cell = 0; cell < grid.cols * grid.rows; cell++) {
      const middle = { x: middles[cell * 2] * cellPx, y: middles[cell * 2 + 1] * cellPx };
      if (boxes.some((box) => within(middle, box, 0))) floor.add(cell);
    }
  }
  return floor;
}

function cellsPaintedOn(layer: CellLayer, grid: CellGrid, middles: readonly number[]): Set<number> {
  const painted = new Set<number>();
  for (const key in layer.cells) {
    const { col, row } = parseCellKey(key);
    const cell = cellIndexOf(grid, col, row);
    if (cell >= 0) painted.add(cell);
  }
  const { after = {} } = layer;
  const hasLater = Object.keys(after).length > 0;
  (layer.strokes ?? []).forEach((stroke, at) => {
    for (const cell of pointsUnder(stroke, middles)) {
      if (hasLater) {
        const { col, row } = cellColRow(grid, cell);
        if (at < (after[cellKey(col, row)] ?? 0)) continue;
      }
      if (stroke.fill !== null) painted.add(cell);
      else painted.delete(cell);
    }
  });
  return painted;
}

/** A piece of the floor of a storey: a rectangle of cells, and how far in from each side of it the floor ends, in cells. */
export interface Slab {
  readonly col: number;
  readonly row: number;
  readonly width: number;
  readonly height: number;
  readonly inset: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };
  /** What of its one cell it is, for one a stair takes a part of. */
  readonly beside?: PieceBeside;
}

/** A piece a stair leaves of a cell of the floor over it. */
export interface PieceBeside {
  /** Which of the pieces of its cell it is. */
  readonly part: number;
  /** Where on the map its box begins, and how large that is, in cells. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly depth: number;
  /** Its corners from there on. */
  readonly cut: FloorCut;
}

/**
 * The outline of a piece of a floor, in cells: a hex, a rectangle ending where its sides do, or what a stair or the
 * walls leave of a cell.
 */
export function outlineOfSlab(slab: Slab, grid: CellGrid): readonly MapSpot[] {
  const { col, row, width, height, inset, beside } = slab;
  if (beside) return beside.cut.map(({ x, y }) => ({ x: beside.x + x, y: beside.y + y }));
  if (isHexGrid(grid.type)) return outlineOfCell(grid, cellIndexOf(grid, col, row));
  const [left, top] = [col + inset.left, row + inset.top];
  const [right, bottom] = [col + width - inset.right, row + height - inset.bottom];
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
}

/** The floor of a storey as it is laid. */
export interface FloorLaid {
  /** The cells of it that are stood on: those with floor under the middle of them, be it cut along a stair. */
  readonly floor: ReadonlySet<number>;
  /** The cells any of it lies in. */
  readonly cells: ReadonlySet<number>;
  /** What is cut out of those for the stairs that come up to it. */
  readonly wells: readonly Stairwell[];
  readonly slabs: readonly Slab[];
}

const NO_INSET: Slab['inset'] = { left: 0, top: 0, right: 0, bottom: 0 };

/**
 * The floor of a storey in as few pieces as cover the cells painted for it, one to a cell on hexes, and cut along the
 * stairs that come up to it. Where its outer side runs along walls it ends at them and does not stand out past them:
 * `walls` are the things built on the storey and on the one under it.
 */
export function floorLaidOver(
  painted: ReadonlySet<number>,
  wells: readonly Stairwell[],
  walls: readonly SceneThing[],
  grid: CellGrid
): FloorLaid {
  const isBy = wells.map(nearnessTo);
  /** The cells a stair takes a part of, with those stairs. */
  const shared = new Map<number, readonly Stairwell[]>();
  const cells = new Set(painted);
  if (wells.length > 0) {
    for (const cell of painted) {
      const { x, y } = cellCenterOf(grid, cell);
      const by = wells.filter((_, at) => isBy[at](x / grid.sizePx, y / grid.sizePx));
      if (by.length < 1) continue;
      const outline = outlineOfCell(grid, cell);
      const pieces = leftOf(outline, by);
      if (pieces.length < 1) cells.delete(cell);
      else if (pieces[0] !== outline) shared.set(cell, by);
    }
  }
  const trimmed = trimmedToWalls(cells, painted, walls, grid);
  for (const cell of trimmed.keys()) if (!shared.has(cell)) shared.set(cell, []);
  const mask = new Uint8Array(grid.cols * grid.rows);
  for (const cell of cells) if (!shared.has(cell)) mask[cell] = 1;
  const isHex = isHexGrid(grid.type);
  const { insetOf, partsOf } = floorEndsAt(painted, walls, grid);
  const whole = mergeMaskToRects(mask, grid.cols, grid.rows, isHex ? 1 : LONGEST_SLAB)
    .flatMap(({ x, y, w, h }) => partsOf({ col: x, row: y, width: w, height: h }))
    .map((box) => ({ ...box, inset: insetOf(box) }));
  const cut = [...shared].flatMap(([cell, near]) => {
    const box = { ...cellColRow(grid, cell), width: 1, height: 1 };
    const outlines = trimmed.get(cell) ?? [outlineOfCell(grid, cell, insetOf(box))];
    const pieces = outlines.flatMap((outline) => leftOf(outline, near));
    return pieces.map((piece, part): Slab => ({ ...box, inset: NO_INSET, beside: pieceBeside(piece, part) }));
  });
  const floor = new Set(cells);
  for (const cell of shared.keys()) floor.delete(cell);
  for (const { col, row, beside } of cut) {
    const cell = cellIndexOf(grid, col, row);
    const { x, y } = cellCenterOf(grid, cell);
    if (isOnCut(beside!.cut, x / grid.sizePx - beside!.x, y / grid.sizePx - beside!.y)) floor.add(cell);
  }
  return { floor, cells, wells, slabs: [...whole, ...cut] };
}

/** Tells whether a cell may touch a stair, by the middle of it: a floor of some thousand cells has but few that do. */
function nearnessTo(well: Stairwell): (x: number, y: number) => boolean {
  const [xs, ys] = [well.map(({ x }) => x), well.map(({ y }) => y)];
  const [left, right] = [Math.min(...xs) - 1, Math.max(...xs) + 1];
  const [top, foot] = [Math.min(...ys) - 1, Math.max(...ys) + 1];
  return (x, y) => x > left && x < right && y > top && y < foot;
}

/** The corners of a cell, clockwise on the screen, in cells, with so much of it left out along each side. */
function outlineOfCell(grid: CellGrid, cell: number, { left, top, right, bottom } = NO_INSET): readonly MapSpot[] {
  const corners = cellPolygonOf(grid, cell).map(({ x, y }) => ({ x: x / grid.sizePx, y: y / grid.sizePx }));
  if (left + top + right + bottom === 0) return corners;
  const { col, row } = cellColRow(grid, cell);
  return corners.map(({ x, y }) => ({
    x: Math.min(col + 1 - right, Math.max(col + left, x)),
    y: Math.min(row + 1 - bottom, Math.max(row + top, y)),
  }));
}

/** What stairs leave of a cell, in as few pieces as may be: the very outline given where they take nothing of it. */
function leftOf(outline: readonly MapSpot[], wells: readonly Stairwell[]): readonly (readonly MapSpot[])[] {
  return wells.reduce<readonly (readonly MapSpot[])[]>(
    (pieces, well) => pieces.flatMap((piece) => cutOut(well, piece, LEAST_PIECE)),
    [outline]
  );
}

function pieceBeside(piece: readonly MapSpot[], part: number): PieceBeside {
  // Told as finely as the table tells it, for the same piece to be told the same when it is read off that.
  const corners = cutAsTold(piece);
  const [xs, ys] = [corners.map(({ x }) => x), corners.map(({ y }) => y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  const cut = cutAsTold(corners.map((corner) => ({ x: corner.x - x, y: corner.y - y })));
  return { part, x, y, width: Math.max(...xs) - x, depth: Math.max(...ys) - y, cut };
}

/**
 * What is laid of the cells whose outer walls take more off them than a strip along a side, as all of them on hexes do,
 * and on squares one that runs aslant and one that turns in round a court: what lies within those walls, for the floor not
 * to stand out past them. `painted` are all the cells of the floor, those a stair takes the whole of among them.
 */
function trimmedToWalls(
  floor: ReadonlySet<number>,
  painted: ReadonlySet<number>,
  walls: readonly SceneThing[],
  grid: CellGrid
): Map<number, readonly (readonly MapSpot[])[]> {
  const trimmed = new Map<number, readonly (readonly MapSpot[])[]>();
  const built = builtOn(walls, grid);
  const lines = wallLinesIn(built, grid);
  const isHex = isHexGrid(grid.type);
  for (const cell of floor) {
    const wall = built.get(cell);
    if (!wall) continue;
    const looks = cellsLookedTo(cell, lines, grid);
    const within = [...looks.keys()].filter((corner) => looks[corner] === WITHIN_WALLS || painted.has(looks[corner]));
    const isTurnedIn = within.length === looks.length - 1 && isJoinedWall(wall.thing);
    if (!isHex && !isTurnedIn && !meetingIn(cell, lines, grid).meet) continue;
    if (within.length > 0 && within.length < looks.length) {
      trimmed.set(cell, outlinesOfCorners(cell, within, grid, meetingIn(cell, lines, grid).meet));
    }
  }
  return trimmed;
}

type FloorBox = Pick<Slab, 'col' | 'row' | 'width' | 'height'>;

/** How boxes of cells a floor is laid in end at the walls that run along them. */
interface FloorEnds {
  /** How far in from each side of a box its floor ends. */
  insetOf(box: FloorBox): Slab['inset'];
  /** A box in as few parts as have, each, every side end one way all along, none of it a wall and another stretch more floor. */
  partsOf(box: FloorBox): readonly FloorBox[];
}

function floorEndsAt(floor: ReadonlySet<number>, walls: readonly SceneThing[], grid: CellGrid): FloorEnds {
  if (isHexGrid(grid.type)) return { insetOf: () => NO_INSET, partsOf: (box) => [box] };
  const built = builtOn(walls, grid);
  /** How far in the floor of a cell ends on the side of another; null for a door, which is as thick as the walls it hangs in. */
  const insetAt = (cell: number, beyond: number): number | null => {
    const held = built.get(cell);
    if ((beyond >= 0 && floor.has(beyond)) || !held) return 0;
    if (held.kind !== 'wall') return null;
    return isJoinedWall(held.thing) ? KIT_WALL_INSET : SOLID_WALL_INSET;
  };
  const sidesOf = ({ col, row, width, height }: FloorBox) => {
    const down = (at: number, past: number) =>
      Array.from({ length: height }, (_, k) =>
        insetAt(cellIndexOf(grid, at, row + k), cellIndexOf(grid, at + past, row + k))
      );
    const across = (at: number, past: number) =>
      Array.from({ length: width }, (_, k) =>
        insetAt(cellIndexOf(grid, col + k, at), cellIndexOf(grid, col + k, at + past))
      );
    return {
      left: down(col, -1),
      right: down(col + width - 1, 1),
      top: across(row, -1),
      bottom: across(row + height - 1, 1),
    };
  };
  /** How many cells along a side it goes on ending as it began; all of them where it never ends another way. */
  const alikeFrom = (side: readonly (number | null)[]): number => {
    let held = side[0];
    for (let at = 1; at < side.length; at++) {
      const here = side[at];
      if (here === held) continue;
      // A door goes with the wall on either side of it, and with no stretch of open floor.
      if (held === 0 || here === 0 || (held !== null && here !== null)) return at;
      held ??= here;
    }
    return side.length;
  };
  const insetOf = (box: FloorBox) => {
    const { left, right, top, bottom } = sidesOf(box);
    const along = (side: readonly (number | null)[]) => side.find((inset) => inset !== null) ?? KIT_WALL_INSET;
    return { left: along(left), right: along(right), top: along(top), bottom: along(bottom) };
  };
  const partsOf = (box: FloorBox): readonly FloorBox[] => {
    const { left, right, top, bottom } = sidesOf(box);
    const across = Math.min(alikeFrom(top), alikeFrom(bottom));
    const down = Math.min(alikeFrom(left), alikeFrom(right));
    const { col, row, width, height } = box;
    if (across < width) {
      const rest = { ...box, col: col + across, width: width - across };
      return [...partsOf({ ...box, width: across }), ...partsOf(rest)];
    }
    if (down < height) {
      const rest = { ...box, row: row + down, height: height - down };
      return [...partsOf({ ...box, height: down }), ...partsOf(rest)];
    }
    return [box];
  };
  return { insetOf, partsOf };
}

/** What a storey is laid out as on the cells of the map, with no floor told for the ground, which is all floor. */
export interface StoreyLaid extends FloorLaid {
  /** Which it is, counted from the ground up. */
  readonly storey: number;
  readonly scene: MapScene;
  /** How high its floor is walked over the board, in cells. */
  readonly floorAt: number;
}

/** Whether two pieces of a floor are laid alike. */
function isSlabAlike(one: Slab, other: Slab): boolean {
  if (one.col !== other.col || one.row !== other.row) return false;
  if (one.width !== other.width || one.height !== other.height || !one.beside !== !other.beside) return false;
  const [a, b] = [one.inset, other.inset];
  if (a.left !== b.left || a.top !== b.top || a.right !== b.right || a.bottom !== b.bottom) return false;
  return !one.beside || JSON.stringify(one.beside) === JSON.stringify(other.beside);
}

/**
 * The pieces of a floor, those laid as they were before being the very same ones, and all of them the very list where
 * none is not.
 */
function slabsKept(now: readonly Slab[], before: readonly Slab[]): readonly Slab[] {
  const placeOf = ({ col, row, beside }: Slab) => `${col},${row},${beside?.part ?? ''}`;
  let byPlace: Map<string, Slab> | null = null;
  const kept = now.map((slab, at) => {
    if (before[at] && isSlabAlike(before[at], slab)) return before[at];
    byPlace ??= new Map(before.map((one) => [placeOf(one), one]));
    const was = byPlace.get(placeOf(slab));
    return was && isSlabAlike(was, slab) ? was : slab;
  });
  return kept.length === before.length && kept.every((slab, at) => slab === before[at]) ? before : kept;
}

/** The floor told for the ground. */
const NO_FLOOR: FloorLaid = { floor: new Set(), cells: new Set(), wells: [], slabs: [] };

/** All a floor is laid out from. */
interface LaidFrom {
  readonly painted: ReadonlySet<number>;
  readonly wells: readonly Stairwell[];
  readonly walls: readonly SceneThing[];
  readonly grid: CellGrid;
}

/** What each storey was laid out from, for one of which nothing has changed to be taken as it was. */
const laidFrom = new WeakMap<StoreyLaid, LaidFrom>();

function isLaidFromAlike(one: LaidFrom, other: LaidFrom): boolean {
  if (one.painted.size !== other.painted.size || !sameList(one.walls, other.walls)) return false;
  if (JSON.stringify([one.grid, one.wells]) !== JSON.stringify([other.grid, other.wells])) return false;
  for (const cell of one.painted) if (!other.painted.has(cell)) return false;
  return true;
}

function floorAnew({ painted, wells, walls, grid }: LaidFrom, before?: FloorLaid): FloorLaid {
  const laid = floorLaidOver(painted, wells, walls, grid);
  return { ...laid, slabs: slabsKept(laid.slabs, before?.slabs ?? []) };
}

/**
 * The storeys of a map from the ground up, each as it is laid out over the ground given. Given how they were laid before,
 * whatever of their floors is laid as it was is the very same again, for nothing to be made anew of it as a hand works on.
 */
export function storeysLaid(whole: MapScene, ground: GroundSurface, before: readonly StoreyLaid[] = []): StoreyLaid[] {
  const grid = gridOfScene(whole);
  const storeys = storeysOf(whole);
  return storeys.map((scene, at): StoreyLaid => {
    const storey = at + 1;
    const floorAt = floorAtOf(whole, storey);
    if (storey === 1) return { storey, scene, floorAt, ...NO_FLOOR };
    const [under, on] = [storeys[at - 1].things ?? [], scene.things ?? []];
    const rise = floorAt - floorAtOf(whole, storey - 1);
    const wells = [...wellsOverGround(ground, floorAt, grid), ...wellsOverStairs(under, rise)];
    const from: LaidFrom = { painted: floorCellsOf(scene), wells, walls: [...under, ...on], grid };
    const was = before[at] as StoreyLaid | undefined;
    const wasFrom = was && laidFrom.get(was);
    const laid = was && wasFrom && isLaidFromAlike(wasFrom, from) ? was : floorAnew(from, was);
    const { floor, cells, slabs } = laid;
    const now: StoreyLaid = { storey, scene, floorAt, floor, cells, wells: laid.wells, slabs };
    laidFrom.set(now, from);
    return now;
  });
}

/** Where a cell is looked at for whether something of a stair lies in it, as shares of it from its middle. */
const LOOKED_AT = [
  [0, 0],
  [-0.3, 0],
  [0.3, 0],
  [0, -0.3],
  [0, 0.3],
] as const;

/**
 * The cells of a storey nothing is set out on: those the stairs under it come up through, and those whoever climbs them
 * steps off onto.
 */
export function cellsClearForStairs(whole: MapScene, storey: number, ground: GroundSurface): Set<number> {
  const clear = new Set<number>();
  if (storey < 2) return clear;
  const grid = gridOfScene(whole);
  const floorAt = floorAtOf(whole, storey);
  const rise = floorAt - floorAtOf(whole, storey - 1);
  for (const outline of clearForStairs({ ground, floorAt, grid }, storeysOf(whole)[storey - 2].things ?? [], rise)) {
    for (let cell = 0; cell < cellCount(grid); cell++) {
      const { x, y } = cellCenterOf(grid, cell);
      const isIn = ([dx, dy]: readonly [number, number]) =>
        isWithin(outline, { x: x / grid.sizePx + dx, y: y / grid.sizePx + dy }, 0);
      if (LOOKED_AT.some(isIn)) clear.add(cell);
    }
  }
  return clear;
}

/** The least a wall of a storey begun over another stands, in cells. */
const LEAST_WALL = 0.5;

/** What a storey is begun with: the walls of it, not named yet, the cells its floor is laid in. */
export interface StoreyBegun {
  readonly walls: readonly Omit<SceneThing, 'id'>[];
  readonly floor: ReadonlySet<number>;
}

/**
 * The outer walls of a storey as the one over it would stand on them, whole where a door or a window is let into them,
 * with a floor over all they close in; none where nothing is closed in there. Those that reach down past a floor on
 * posts beside them stand no taller than the others there, as they all stand on one floor.
 */
export function begunOver(storey: MapScene): StoreyBegun {
  const grid = gridOfScene(storey);
  const things = storey.things ?? [];
  const built = builtOn(things, grid);
  const indoors = indoorsOf(things, grid);
  const isOutside = (cell: number) => !built.has(cell) && !indoors.has(cell);
  const isOuter = (cell: number) => {
    const { col, row } = cellColRow(grid, cell);
    const isRim = col === 0 || row === 0 || col === grid.cols - 1 || row === grid.rows - 1;
    return isRim || aroundCell(grid, cell).some(isOutside);
  };
  // What closes nothing in, as a fence, is no part of the house; a wall between two rooms of it is floored over.
  const beside = [...built.keys()].filter((cell) => aroundCell(grid, cell).some((one) => indoors.has(one)));
  const house = [...beside, ...cornersPast(new Set(beside), built, grid)];
  const outer = house.filter(isOuter);
  const footings = footingsOf(storey, grid);
  const highest = Math.max(0, ...raisedCellsOf(storey.layers, grid).values());
  const lookAt = (cell: number): ThingLook | null => {
    const at = [cell, ...aroundCell(grid, cell)].find((one) => built.get(one)?.kind === 'wall');
    if (at === undefined) return null;
    const look = wallDressed(built.get(at)!.thing.look, '');
    const { lift, look: worn } = built.get(at)!.thing;
    const over = (footings.get(at)?.lowest ?? 0) + lift + worn.height - highest;
    return over === worn.height ? look : { ...look, height: Math.max(LEAST_WALL, over) };
  };
  const byLook = new Map<string, { look: ThingLook; mask: Uint8Array }>();
  for (const cell of outer) {
    const look = lookAt(cell);
    if (!look) continue;
    const key = JSON.stringify(look);
    const held = byLook.get(key) ?? { look, mask: new Uint8Array(grid.cols * grid.rows) };
    held.mask[cell] = 1;
    byLook.set(key, held);
  }
  const span = isHexGrid(grid.type) ? 1 : LONGEST_SLAB;
  const walls = [...byLook.values()].flatMap(({ look, mask }) =>
    mergeMaskToRects(mask, grid.cols, grid.rows, span).map(({ x, y, w, h }) => {
      const at = isHexGrid(grid.type) ? cellCenterOf(grid, cellIndexOf(grid, x, y)) : null;
      const middle = at ? { x: at.x / grid.sizePx, y: at.y / grid.sizePx } : { x: x + w / 2, y: y + h / 2 };
      return { ...middle, width: w, depth: h, turn: 0, lift: 0, look };
    })
  );
  return { walls, floor: indoors.size > 0 ? new Set([...indoors, ...house]) : new Set() };
}
