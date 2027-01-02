import {
  type AmbienceBrightness,
  ambienceLightLevelOf,
  ambienceSnuffsLight,
} from '@axe/domain/effect/ambience/ambience-brightness';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCount, type CellGrid, forEachCellInBox } from '@axe/domain/tabletop/fog/cell-grid';
import { groundSightSegments } from '@axe/domain/tabletop/ground/ground-sight';
import {
  FLAT_GROUND,
  groundHeightPxAt,
  groundLiftOfBlock,
  type GroundSurface,
} from '@axe/domain/tabletop/ground/ground-surface';
import { perimeterSegments, rectangleSegments, type TallSegment } from '@axe/domain/tabletop/los/segments';
import {
  type SurfaceDims,
  surfaceInwardDirection,
  surfacePointTo3D,
  type Vec3,
} from '@axe/domain/tabletop/surface-space';
import { surfaceOf, type TableSurface } from '@axe/domain/tabletop/table-surface';
import { terrainBoxOf } from '@axe/domain/tabletop/terrain-box';
import { terrainBasePx, terrainTopPx } from '@axe/domain/tabletop/terrain-height';
import {
  eyeHeightPx,
  type LightSegment,
  type SceneBrightness,
  type SceneLight,
} from '@axe/domain/tabletop/vision-scene/scene-model';
import type { LightSpec } from '@axe/domain/tabletop/vision-types';

/**
 * What the scene the dark, the fog and the lights are worked out from reads of what stands on a table:
 * the edges in the way of sight and light, the cells a wall stands on, the patches held at a brightness
 * of their own, and where a light hangs. Each reads a thing by the shape below rather than by the
 * synchronised object, so the live table and what reads a copy of it, as the video of a recording
 * does, read them by the very same rules; nothing here loads the synchronised objects.
 */

/** Where a thing stands on a table: the corner it is placed by, and the face it stands on. */
export interface SceneFooting {
  readonly x: number;
  readonly y: number;
  /** One of the table's faces, or a board's identifier; the floor where it names none. */
  readonly surface?: string;
}

/** A block standing on a table, as the walls of the scene are cut from it (`Terrain`). */
export interface SceneBlock {
  readonly location: SceneFooting;
  /** How many cells across, down and up it is. */
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  /** The height it was built at, in cells, and what it came to rest on, in pixels. */
  readonly altitude: number;
  readonly posZ: number;
  readonly rotate: number;
  /** Whether its sides are walls at all. */
  readonly hasWall: boolean;
  /** Whether its walls stop a look, and a light, just now: a door standing open stops neither. */
  readonly blocksSightNow: boolean;
  readonly blocksLightNow: boolean;
  /** Whether it gives off light, which no wall of a lamp stops. */
  readonly lightEnabled: boolean;
  /** Which storey of what is built there it is of (`Terrain.storey`); of the ground where it tells of none. */
  readonly storey?: string;
}

/** A patch of the air laid over a table (`TableAmbience`): a bank a look does not pass, or a pool of light or dark. */
export interface SceneAmbience {
  readonly location: SceneFooting;
  /** How many cells across and down it covers, and how high off the floor it hangs. */
  readonly width: number;
  readonly height: number;
  readonly altitude: number;
  /** Whether nobody sees through it. */
  readonly blocksSight: boolean;
  /** How bright the ground under it is held. */
  readonly shade: AmbienceBrightness;
}

/** A table as the edges in the way of sight and light are cut from it (`GameTable`). */
export interface SceneStandingTable {
  /** How many cells tall its outer walls stand, and which of them are shown. */
  readonly wallHeight: number;
  readonly showNorthWall: boolean;
  readonly showSouthWall: boolean;
  readonly showWestWall: boolean;
  readonly showEastWall: boolean;
  readonly terrains: readonly SceneBlock[];
  readonly ambiences: readonly SceneAmbience[];
}

/** The edges that stop a look, and those that stop a light. */
export interface StandingSegments {
  sight: TallSegment[];
  light: LightSegment[];
}

/**
 * How high a bank of something in the air stands, in cells.
 *
 * Well over the head of anything standing on the floor and under the feet of anything looking
 * down from a wall, which is what a fog bank rolling across a room comes to.
 */
const AMBIENCE_SIGHT_HEIGHT_CELLS = 2;

/**
 * The edges that stop sight and light on a table: its perimeter, its shown outer walls, the sides of
 * its walls, the rises of its raised ground, and the outline of every bank nobody sees through.
 *
 * The perimeter stops sight but only walls that are shown stop light. A terrain that gives off
 * light of its own does not block light. A wall stands as far up as the raised ground lifts it.
 */
export function collectSegments(
  table: SceneStandingTable,
  gridSize: number,
  widthPx: number,
  heightPx: number,
  ground: GroundSurface = FLAT_GROUND
): StandingSegments {
  const raised = groundSightSegments(ground, widthPx, heightPx, gridSize);
  const sight: TallSegment[] = [...perimeterSegments(widthPx, heightPx), ...raised];
  const light: LightSegment[] = [...raised];
  const wallHeightPx = table.wallHeight * gridSize;
  const north: LightSegment = { x1: 0, y1: 0, x2: widthPx, y2: 0, heightPx: wallHeightPx };
  const south: LightSegment = { x1: 0, y1: heightPx, x2: widthPx, y2: heightPx, heightPx: wallHeightPx };
  const west: LightSegment = { x1: 0, y1: 0, x2: 0, y2: heightPx, heightPx: wallHeightPx };
  const east: LightSegment = { x1: widthPx, y1: 0, x2: widthPx, y2: heightPx, heightPx: wallHeightPx };
  if (table.showNorthWall) light.push(north);
  if (table.showSouthWall) light.push(south);
  if (table.showWestWall) light.push(west);
  if (table.showEastWall) light.push(east);

  for (const terrain of table.terrains) {
    if (!terrain.hasWall || surfaceOf(terrain) !== 'floor') continue;
    const edges = rectangleSegments(
      terrain.location.x,
      terrain.location.y,
      terrain.width * gridSize,
      terrain.depth * gridSize,
      terrain.rotate
    );
    const lift = groundLiftOfBlock(ground, gridSize, terrain);
    const top = terrainTopPx(terrain, gridSize) + lift;
    const base = terrainBasePx(terrain, gridSize) + lift;
    if (terrain.blocksSightNow) for (const edge of edges) sight.push({ ...edge, heightPx: top, basePx: base });
    if (terrain.blocksLightNow && !terrain.lightEnabled) {
      for (const edge of edges) light.push({ ...edge, heightPx: top, basePx: base });
    }
  }

  // A bank of fog stops sight and not light: it is thick air rather than stone, and a lamp
  // inside one still glows through it.
  for (const bank of table.ambiences) {
    if (!bank.blocksSight || surfaceOf(bank) !== 'floor') continue;
    const edges = rectangleSegments(bank.location.x, bank.location.y, bank.width * gridSize, bank.height * gridSize, 0);
    const base = bank.altitude * gridSize;
    for (const edge of edges) {
      sight.push({ ...edge, heightPx: base + AMBIENCE_SIGHT_HEIGHT_CELLS * gridSize, basePx: base });
    }
  }
  return { sight, light };
}

/**
 * The patches of a table held at a brightness of their own, as the solver reads them.
 *
 * Only the ones that say something are collected: an ambience that leaves the light alone is
 * a look and nothing else, and the solver is given none of them to walk over.
 */
export function collectBrightAreas(
  table: { readonly ambiences: readonly SceneAmbience[] },
  gridSize: number
): SceneBrightness[] {
  const areas: SceneBrightness[] = [];
  for (const patch of table.ambiences) {
    if (surfaceOf(patch) !== 'floor') continue;
    const level = ambienceLightLevelOf(patch.shade);
    if (level === null) continue;
    areas.push({
      x: patch.location.x,
      y: patch.location.y,
      widthPx: patch.width * gridSize,
      heightPx: patch.height * gridSize,
      level,
      snuffs: ambienceSnuffsLight(patch.shade),
    });
  }
  return areas;
}

/** The cells a sight-stopping wall stands on, with how high the tallest reaches and how low the lowest hangs. */
export interface BlockingCells {
  readonly cells: CellBits;
  readonly tops: Float32Array;
  readonly bases: Float32Array;
}

/**
 * The cells a sight-stopping wall stands on: how high the tallest reaches, and how low the lowest hangs.
 *
 * A cell nothing is standing on is ground, and a block hanging clear of the floor leaves the ground
 * under it just as walkable. Both ends are wanted, since which of them answers turns on where the eye
 * is: over the roof, under the arch, or up against the face. A wall stands as far up as the raised
 * ground lifts it.
 */
export function collectBlockingCells(
  terrains: readonly SceneBlock[],
  grid: CellGrid,
  ground: GroundSurface = FLAT_GROUND
): BlockingCells {
  const cells = new CellBits(cellCount(grid));
  const tops = new Float32Array(cellCount(grid));
  const bases = new Float32Array(cellCount(grid)).fill(Infinity);
  for (const terrain of terrains) {
    if (!terrain.hasWall || !terrain.blocksSightNow || surfaceOf(terrain) !== 'floor') continue;
    const box = terrainBoxOf(terrain, grid.sizePx);
    const lift = groundLiftOfBlock(ground, grid.sizePx, terrain);
    const top = terrainTopPx(terrain, grid.sizePx) + lift;
    const base = terrainBasePx(terrain, grid.sizePx) + lift;
    forEachCellInBox(grid, box.minX, box.minY, box.maxX, box.maxY, (cell) => {
      cells.set(cell);
      if (top > tops[cell]) tops[cell] = top;
      if (base < bases[cell]) bases[cell] = base;
    });
  }
  return { cells, tops, bases };
}

/** How far out from a wall a light hung on it shines from, in cells. */
const WALL_LIGHT_INSET_CELLS = 0.4;

/** A thing a light shines from, as where the light hangs is read from it. */
export interface LightAnchor {
  readonly location: SceneFooting;
  /** The height it was built at, in cells, and what it came to rest on, in pixels. */
  readonly altitude: number;
  readonly posZ: number;
}

/** Where a light hangs: the point it shines from, the way a light hung on a wall is turned, and the face it is on. */
export interface LightPlacement {
  readonly pos: Vec3;
  /** The way a light hung on a wall faces, away from the wall; null for one on the floor, which faces as it was set. */
  readonly dir: number | null;
  readonly surface: TableSurface;
}

/** The faces of a table measured in pixels, as a light hung on one of its walls is placed against them. */
export function tableSurfaceDims(
  table: { readonly width: number; readonly height: number; readonly wallHeight: number },
  gridSize: number
): SurfaceDims {
  return {
    widthPx: table.width * gridSize,
    depthPx: table.height * gridSize,
    wallHeightPx: table.wallHeight * gridSize,
  };
}

/**
 * Where a light shining from a thing hangs, its middle the given way in from the thing's corner: on the
 * floor at the height of an eye over what holds the thing up, lifted by the raised ground under it; on a
 * wall a little out from the wall, facing into the room.
 */
export function placeLight(
  anchor: LightAnchor,
  centerX: number,
  centerY: number,
  gridSize: number,
  dims: SurfaceDims,
  ground: GroundSurface
): LightPlacement {
  const surface = surfaceOf(anchor);
  const x = anchor.location.x + centerX;
  const y = anchor.location.y + centerY;
  if (surface === 'floor') {
    const h = eyeHeightPx(anchor.altitude, anchor.posZ, gridSize) + groundHeightPxAt(ground, gridSize, x, y);
    return { pos: surfacePointTo3D('floor', x, y, dims, h), dir: null, surface };
  }
  return {
    pos: surfacePointTo3D(surface, x, y, dims, WALL_LIGHT_INSET_CELLS * gridSize),
    dir: surfaceInwardDirection(surface),
    surface,
  };
}

/**
 * A light as the scene uses it, placed at a point with its radii turned from cells into pixels.
 *
 * `dirOverride` points a light hung on a wall away from the wall instead of the way it was set.
 */
export function toSceneLight(
  spec: LightSpec,
  x: number,
  y: number,
  z: number,
  gridSize: number,
  sourceId: string,
  dirOverride: number | null = null,
  surface: TableSurface = 'floor'
): SceneLight {
  const dim = Math.max(spec.brightRadius, spec.dimRadius);
  return {
    x,
    y,
    z,
    brightPx: spec.brightRadius * gridSize,
    dimPx: dim * gridSize,
    color: spec.color,
    angle: spec.angle,
    direction: dirOverride ?? spec.direction,
    pitch: spec.pitch,
    revealToAll: spec.revealToAll,
    castShadows: spec.castShadows,
    ignoreOcclusion: spec.ignoreOcclusion,
    animation: spec.animation,
    sourceId,
    surface,
  };
}

/** A light shining from a thing, placed where the table hangs it ({@link placeLight}) and shaped as its settings say. */
export function sceneLightFrom(
  spec: LightSpec,
  anchor: LightAnchor,
  centerX: number,
  centerY: number,
  gridSize: number,
  dims: SurfaceDims,
  ground: GroundSurface,
  sourceId: string
): SceneLight {
  const p = placeLight(anchor, centerX, centerY, gridSize, dims, ground);
  return toSceneLight(spec, p.pos.x, p.pos.y, p.pos.z, gridSize, sourceId, p.dir, p.surface);
}
