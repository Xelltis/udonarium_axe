import { cellsUnderSteps, stairsAmong } from '@axe/domain/map-editor/block-stairs';
import { cellCenter } from '@axe/domain/map-editor/grid-cells';
import { aroundCell, builtOn, cornersPast } from '@axe/domain/map-editor/rooms';
import { createScene, type FunctionLayer, type MapScene } from '@axe/domain/map-editor/scene';
import { imageBox, within } from '@axe/domain/map-editor/scene-geometry';
import { indoorsOf } from '@axe/domain/map-editor/scene-low-walls';
import { hasPaintAt } from '@axe/domain/map-editor/scene-ops';
import type { SceneThing, ThingLook } from '@axe/domain/map-editor/scene-things';
import { stretchesOf } from '@axe/domain/map-editor/step-marks';
import { isWall } from '@axe/domain/map-editor/thing-catalogue';
import { isJoinedWall, wallDressed } from '@axe/domain/map-editor/thing-look';
import { mergeMaskToRects } from '@axe/domain/tabletop/dungeon/rect-merge';
import {
  cellCenterOf,
  cellColRow,
  type CellGrid,
  cellGridOf,
  cellIndexAt,
  cellIndexOf,
} from '@axe/domain/tabletop/fog/cell-grid';
import type { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { GROUND_TREADS_PER_CELL } from '@axe/domain/tabletop/ground/ground-treads';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { MOST_STOREYS, storeyTold } from '@axe/domain/tabletop/storeys/storey-tag';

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
/** How much room, in cells, whoever comes up a stair has to have over its steps. */
const HEAD_ROOM = 1;
/** The most cells the floor of a storey runs in one piece either way. */
const LONGEST_SLAB = 12;
/** How far in from the side of its cell the wall of a kit stands, in cells, and how far in a floor is laid behind a solid one. */
const KIT_WALL_INSET = 0.42;
const SOLID_WALL_INSET = 0.02;

/** The storeys of a map from the ground up, the map itself the first of them. */
export function storeysOf(scene: MapScene): readonly MapScene[] {
  return scene.upper ? [scene, ...scene.upper] : [scene];
}

/** How high the floor of a storey is walked over the board, in cells: none for the ground. */
export function floorAtOf(scene: MapScene, storey: number): number {
  return storey > 1 ? (scene.upper?.[storey - 2]?.floorAt ?? 0) : 0;
}

/** How high over a storey the next is laid unless told otherwise: on the tallest of its walls. */
export function riseOver({ things = [] }: MapScene): number {
  const tallest = Math.max(0, ...things.filter(isWall).map(({ lift, look }) => lift + look.height));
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

/** The cells of a storey its floor is laid in: those painted, cell by cell or free of them, and those a picture is laid over. */
export function floorCellsOf(storey: MapScene): Set<number> {
  const grid = gridOfScene(storey);
  const { cellPx, gridType } = storey;
  const floor = new Set<number>();
  const layers = storey.layers.filter(({ visible }) => visible);
  for (let cell = 0; cell < grid.cols * grid.rows; cell++) {
    const { col, row } = cellColRow(grid, cell);
    const middle = cellCenter(gridType, col, row, cellPx);
    const isLaid = layers.some((layer) => {
      if (layer.kind === 'cell') {
        return hasPaintAt(layer, middle.x / cellPx, middle.y / cellPx, col, row);
      }
      return layer.kind === 'image' && layer.items.some((item) => within(middle, imageBox(item), 0));
    });
    if (isLaid) floor.add(cell);
  }
  return floor;
}

/**
 * The cells left open in a floor for the stairs and slopes of the ground that come up to it: those of every one that
 * comes within a step of it, all along where whoever climbs it would else strike their head, and under it besides.
 */
export function stairwellsIn(ground: GroundSurface, floorAt: number, grid: CellGrid): Set<number> {
  const open = new Set<number>();
  if (!ground.treads) return open;
  for (const { first, stretch } of stretchesOf(ground.treads)) {
    if (!first.dressed && !first.sloped) continue;
    const highest = stretch.reduce((most, [a, b]) => Math.max(most, ground.treads!.heightAt(a, b)!), -Infinity);
    if (highest < floorAt - HEAD_ROOM || highest > floorAt + HEAD_ROOM) continue;
    for (const [a, b] of stretch) {
      const [x, y] = [a, b].map((at) => ((at + 0.5) / GROUND_TREADS_PER_CELL) * grid.sizePx);
      const cell = cellIndexAt(grid, x, y);
      if (cell >= 0) open.add(cell);
    }
  }
  return open;
}

/** The cells left open in a floor for the stairs built on the storey under it that come up to it, that floor so many cells over the storey. */
function openOver({ things = [] }: MapScene, rise: number, grid: CellGrid): Set<number> {
  const comesUp = ({ steps }: { readonly steps: readonly SceneThing[] }) => {
    const { lift, look } = steps[steps.length - 1];
    return Math.abs(lift + look.height - rise) <= HEAD_ROOM;
  };
  return cellsUnderSteps(
    stairsAmong(things)
      .filter(comesUp)
      .flatMap(({ steps }) => steps),
    grid
  );
}

/** A piece of the floor of a storey: a rectangle of cells, and how far in from each side of it the floor ends, in cells. */
export interface Slab {
  readonly col: number;
  readonly row: number;
  readonly width: number;
  readonly height: number;
  readonly inset: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };
}

/**
 * The floor of a storey as few pieces as cover it, one to a cell on hexes. Where its outer side runs along walls it ends
 * at them and does not stand out past them: `walls` are the things built on the storey and on the one under it.
 */
export function slabsOf(floor: ReadonlySet<number>, walls: readonly SceneThing[], grid: CellGrid): Slab[] {
  const mask = new Uint8Array(grid.cols * grid.rows);
  for (const cell of floor) mask[cell] = 1;
  const isHex = isHexGrid(grid.type);
  const built = builtOn(walls, grid);
  const insetAlong = (cells: readonly number[], beyond: readonly number[]): number => {
    if (isHex || beyond.some((cell) => cell >= 0 && floor.has(cell))) return 0;
    const along = cells.map((cell) => built.get(cell)?.thing);
    if (!along.every((thing) => thing !== undefined)) return 0;
    return along.every((thing) => isJoinedWall(thing)) ? KIT_WALL_INSET : SOLID_WALL_INSET;
  };
  return mergeMaskToRects(mask, grid.cols, grid.rows, isHex ? 1 : LONGEST_SLAB).map(({ x, y, w, h }) => {
    const down = (col: number) => Array.from({ length: h }, (_, at) => cellIndexOf(grid, col, y + at));
    const across = (row: number) => Array.from({ length: w }, (_, at) => cellIndexOf(grid, x + at, row));
    const inset = {
      left: insetAlong(down(x), down(x - 1)),
      right: insetAlong(down(x + w - 1), down(x + w)),
      top: insetAlong(across(y), across(y - 1)),
      bottom: insetAlong(across(y + h - 1), across(y + h)),
    };
    return { col: x, row: y, width: w, height: h, inset };
  });
}

/** What a storey is laid out as on the cells of the map. */
export interface StoreyLaid {
  /** Which it is, counted from the ground up. */
  readonly storey: number;
  readonly scene: MapScene;
  /** How high its floor is walked over the board, in cells. */
  readonly floorAt: number;
  /** The cells of its floor, those left open for stairs taken out; none told for the ground, which is all floor. */
  readonly floor: ReadonlySet<number>;
  readonly slabs: readonly Slab[];
}

/** The storeys of a map from the ground up, each as it is laid out over the ground given. */
export function storeysLaid(whole: MapScene, ground: GroundSurface): StoreyLaid[] {
  const grid = gridOfScene(whole);
  const storeys = storeysOf(whole);
  return storeys.map((scene, at): StoreyLaid => {
    const storey = at + 1;
    const floorAt = floorAtOf(whole, storey);
    if (storey === 1) return { storey, scene, floorAt, floor: new Set(), slabs: [] };
    const below = floorAtOf(whole, storey - 1);
    const open = new Set([...stairwellsIn(ground, floorAt, grid), ...openOver(storeys[at - 1], floorAt - below, grid)]);
    const floor = new Set([...floorCellsOf(scene)].filter((cell) => !open.has(cell)));
    const walls = [...(storeys[at - 1].things ?? []), ...(scene.things ?? [])];
    return { storey, scene, floorAt, floor, slabs: slabsOf(floor, walls, grid) };
  });
}

/** What a storey is begun with: the walls of it, not named yet, and the cells its floor is laid in. */
export interface StoreyBegun {
  readonly walls: readonly Omit<SceneThing, 'id'>[];
  readonly floor: ReadonlySet<number>;
}

/**
 * The outer walls of a storey as the one over it would stand on them, whole where a door or a window is let into them,
 * with a floor over all they close in; none where nothing is closed in there.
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
  const lookAt = (cell: number): ThingLook | null => {
    const near = [cell, ...aroundCell(grid, cell)].map((one) => built.get(one));
    const wall = near.find((one) => one?.kind === 'wall')?.thing;
    return wall ? wallDressed(wall.look, '') : null;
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
