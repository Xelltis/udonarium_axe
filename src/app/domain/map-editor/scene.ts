import { generateUuid } from '@axe/core/util/uuid';
import {
  DEFAULT_FUNCTION_ROLE,
  DEFAULT_FUNCTION_SPEC,
  FunctionSpec,
  MapFunctionRole,
} from '@axe/domain/map-editor/function-layer';
import type { LaidThings, SceneThing } from '@axe/domain/map-editor/scene-things';
import { GridType } from '@axe/domain/tabletop/game-table';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { computeHexMaskGeometry } from '@axe/domain/tabletop/hex-mask-geometry';

export const MAP_SCENE_VERSION = 1;

export const DEFAULT_SCENE_BACKGROUND = 'transparent';
export const DEFAULT_SCENE_GRID_COLOR = '#00000059';

export type LayerKind = 'cell' | 'shape' | 'stamp' | 'freehand' | 'text' | 'image' | 'function' | 'relief';

export type FillStyle = { type: 'solid'; color: string } | TextureFill;

/** A picture laid again and again over what is filled with it. */
export interface TextureFill {
  type: 'texture';
  textureId: string;
  scale: number;
  rotation: number;
  /** Where on the board a corner of it lies, in cells; left out, at the corner of the board. */
  from?: { readonly x: number; readonly y: number };
}

export type StrokeDash = 'solid' | 'dashed' | 'dotted' | 'dashdot' | 'longdash';

export interface StrokeStyle {
  color: string;
  width: number;
  dash?: StrokeDash;
  fill?: FillStyle | null;
}

export interface ShapeShadow {
  color: string;
  blur: number;
  offsetX: number;
  offsetY: number;
}

export interface BaseLayer {
  id: string;
  kind: LayerKind;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  /** The bundle this layer is filed under, where it is filed under one at all. */
  group?: string;
}

/**
 * A stroke of a brush that paints free of the cells, its edge worn away into what is under it. Everything of it is in
 * cells from the corner of the picture of the map, so that it is the same stroke whatever size the cells are drawn.
 */
export interface SoftStroke {
  readonly id: string;
  /** What it is painted with; null for one that wipes away what was painted before it on the layer. */
  readonly fill: FillStyle | null;
  readonly radius: number;
  /** How far its edge is broken up, from 0 for a smooth one to 1. */
  readonly rough: number;
  /** The points the hand went through, x and y by turns. */
  readonly points: readonly number[];
}

/** What is laid under one side of a cell of wall, by which corners of the cell it is of; null for nothing. */
export interface SplitFloor {
  readonly corners: readonly number[];
  readonly fill: FillStyle | null;
  /** Where in the cell the walls that part it meet, in cells, for one where that is not in its middle. */
  readonly meet?: { readonly x: number; readonly y: number };
}

export interface CellLayer extends BaseLayer {
  kind: 'cell';
  cells: Record<string, FillStyle>;
  /** What is painted free of the cells, the first of it undermost. */
  strokes?: readonly SoftStroke[];
  /**
   * After how many of the strokes a cell was painted, or cleared where it holds none, so that whatever was painted
   * last lies on top; a cell not told of was painted before them all.
   */
  after?: Record<string, number>;
  /** Whether it holds the floors of rooms, which go along with a room that is moved and leave what is under them be. */
  rooms?: true;
  /**
   * Whether it holds the ground of gardens, which goes with a garden laid out anew or taken away and leaves what is
   * under it be.
   */
  gardens?: true;
  /** How far over the ground the floor of a cell is laid, on posts, in cells; a cell not told of has its floor on the ground. */
  raised?: Record<string, number>;
  /**
   * What lies under the walls on its cells, side by side of them, in place of what those cells are painted with. It is
   * worked out for a map to be drawn by (see `floorsToWalls`), and no map is kept with it.
   */
  split?: Readonly<Record<string, readonly SplitFloor[]>>;
}

export type ShapeKind = 'rect' | 'ellipse' | 'line' | 'polygon' | 'polyline' | 'curve' | 'closedCurve';

export interface ShapeItem {
  id: string;
  shape: ShapeKind;
  points: number[];
  fill: FillStyle | null;
  stroke: StrokeStyle | null;
  rotation: number;
  shadow?: ShapeShadow | null;
}

export interface ShapeLayer extends BaseLayer {
  kind: 'shape';
  items: ShapeItem[];
}

export interface StampItem {
  id: string;
  stampId: string;
  x: number;
  y: number;
  size: number;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  color: string | null;
}

export interface StampLayer extends BaseLayer {
  kind: 'stamp';
  items: StampItem[];
}

export interface FreehandStroke {
  id: string;
  points: number[];
  color: string;
  width: number;
}

export interface FreehandLayer extends BaseLayer {
  kind: 'freehand';
  strokes: FreehandStroke[];
}

export type TextAlign = 'left' | 'center' | 'right';

export interface TextItem {
  id: string;
  x: number;
  y: number;
  text: string;
  fontSize: number;
  color: string;
  bold: boolean;
  italic: boolean;
  align: TextAlign;
  /** A card behind the words, which is what makes a note a note rather than a caption. */
  background?: string;
  /** A line drawn round every letter, so pale words hold up over a busy picture. */
  outline?: TextOutline | null;
  shadow?: ShapeShadow | null;
  underline?: boolean;
  strike?: boolean;
}

export interface TextOutline {
  color: string;
  width: number;
}

export interface TextLayer extends BaseLayer {
  kind: 'text';
  items: TextItem[];
}

export interface ImageItem {
  id: string;
  imageIdentifier: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  opacity: number;
  flipX?: boolean;
  flipY?: boolean;
  crop?: { x: number; y: number; w: number; h: number };
  clipToCells?: boolean;
}

export interface ImageLayer extends BaseLayer {
  kind: 'image';
  items: ImageItem[];
}

/**
 * Cells painted for what they do rather than how they look.
 *
 * It carries no fill: the look comes from the role, and the layer never reaches the picture
 * the map is exported as.
 */
export interface FunctionLayer extends BaseLayer {
  kind: 'function';
  role: MapFunctionRole;
  cells: Record<string, true>;
  spec: FunctionSpec;
  /** Whether it holds the water of sewers, which the next stretch dug on from them is joined to. */
  sewers?: true;
}

/**
 * How high the ground of the table stands and what it is painted with, kept the way the table keeps
 * it: the heights of the ground's samples, every half cell from the scene's top left, a chunk at a
 * time, each chunk's as text under the key `cx,cy`, and the paint of each chunk a stroke has painted
 * or erased in the same way. A chunk not kept is flat, and one not painted leaves the table's paint
 * as it is. Several relief layers add up, the paint of a later one over an earlier one's, and like a
 * layer of functions it never reaches the picture the map is exported as. The ground it levels, as a terrace or a
 * stair, is kept in the same way in `treads`, and stands in place of what the layers under it say there.
 */
export interface ReliefLayer extends BaseLayer {
  kind: 'relief';
  chunks: Record<string, string>;
  paint?: Record<string, string>;
  treads?: Record<string, string>;
}

export type MapLayer =
  CellLayer | ShapeLayer | StampLayer | FreehandLayer | TextLayer | ImageLayer | FunctionLayer | ReliefLayer;

export interface MapScene {
  version: number;
  cols: number;
  rows: number;
  cellPx: number;
  gridType: GridType;
  background: string;
  gridColor: string;
  gridVisible: boolean;
  layers: MapLayer[];
  guides?: SceneGuideLine[];
  /**
   * The roles this scene has held a layer for, kept after the layer itself is gone.
   *
   * A scene with no layer of a role says nothing about that role, and a table keeps whatever it
   * already had. That is the right answer for somebody who only ever drew a floor and the wrong
   * one for somebody who deleted their trap layer and meant it: both hand over a scene with no
   * trap layer in it. What tells the two apart is whether the scene ever had one, which is
   * written down here as the layers come and go.
   */
  paintedRoles?: MapFunctionRole[];
  /** Whether the scene has held a relief layer, kept after the layer is gone, as `paintedRoles` is. */
  paintedRelief?: boolean;
  /**
   * The things set down on the map one by one, as trees, furniture and walls, those further on over
   * the ones before. They stand on the picture the layers paint and are no part of it.
   */
  things?: readonly SceneThing[];
  /**
   * The storeys over the ground, from the second up, each a map of its own as large as this one and on the same cells
   * (see `storeysOf`); missing for a map of one.
   */
  upper?: MapScene[];
  /** For a storey over the ground, how high its floor is walked over the board, in cells. */
  floorAt?: number;
  /**
   * Which blocks of the table the map answers for. It tells of the table and not of the map, so taking
   * a step back in the map leaves it as it is.
   */
  laid?: LaidThings;
}

/** A line laid across the scene to line things up against, kept with the scene it was laid on. */
export interface SceneGuideLine {
  id: string;
  axis: 'x' | 'y';
  at: number;
}

/**
 * Writes down the roles the scene holds a layer for, and whether it holds one of relief, keeping
 * what is already written.
 *
 * Called with the scene as it stands before a step is taken, so that the step that takes a
 * layer away is the step that records the role it spoke for.
 */
export function rememberPaintedRoles(scene: MapScene): void {
  const spoken = new Set<MapFunctionRole>(scene.paintedRoles ?? []);
  for (const layer of scene.layers) {
    if (layer.kind === 'function') spoken.add(layer.role);
    if (layer.kind === 'relief') scene.paintedRelief = true;
  }
  if (spoken.size > 0) scene.paintedRoles = [...spoken];
}

/** A fresh random identifier for a layer or for an item on one. */
export function newId(): string {
  return generateUuid();
}

/** The key a cell is stored under in a layer's cell record, written `col,row`. */
export function cellKey(col: number, row: number): string {
  return col + ',' + row;
}

/** Reads the column and row back out of a cell key. */
export function parseCellKey(key: string): { col: number; row: number } {
  const comma = key.indexOf(',');
  return { col: Number(key.slice(0, comma)), row: Number(key.slice(comma + 1)) };
}

/**
 * A blank scene with no layers, a transparent background and the grid showing; 20 by 15 square
 * cells of 64 px unless told otherwise.
 */
export function createScene(cols = 20, rows = 15, cellPx = 64, gridType: GridType = GridType.SQUARE): MapScene {
  return {
    version: MAP_SCENE_VERSION,
    cols,
    rows,
    cellPx,
    gridType,
    background: DEFAULT_SCENE_BACKGROUND,
    gridColor: DEFAULT_SCENE_GRID_COLOR,
    gridVisible: true,
    layers: [],
  };
}

/**
 * A new empty layer of the given kind, visible, unlocked and fully opaque, with a fresh id.
 *
 * A function layer starts with the default role and a copy of the default spec.
 */
export function createLayer(kind: LayerKind, name: string): MapLayer {
  const base: BaseLayer = { id: newId(), kind, name, visible: true, locked: false, opacity: 1 };
  switch (kind) {
    case 'cell':
      return { ...base, kind: 'cell', cells: {} };
    case 'function':
      return { ...base, kind: 'function', role: DEFAULT_FUNCTION_ROLE, cells: {}, spec: { ...DEFAULT_FUNCTION_SPEC } };
    case 'shape':
      return { ...base, kind: 'shape', items: [] };
    case 'stamp':
      return { ...base, kind: 'stamp', items: [] };
    case 'freehand':
      return { ...base, kind: 'freehand', strokes: [] };
    case 'text':
      return { ...base, kind: 'text', items: [] };
    case 'image':
      return { ...base, kind: 'image', items: [] };
    case 'relief':
      return { ...base, kind: 'relief', chunks: {} };
  }
}

/**
 * A copy of a scene that nothing done to the original changes, as the undo history keeps. The things
 * set down on it are never changed once made, so the copy holds the very same ones.
 */
export function cloneScene(scene: MapScene): MapScene {
  const { things, laid, upper, ...drawn } = scene;
  return {
    ...structuredClone(drawn),
    ...(things ? { things: [...things] } : {}),
    ...(laid ? { laid } : {}),
    ...(upper ? { upper: upper.map(cloneScene) } : {}),
  };
}

/**
 * The scene's width in pixels. A hex grid is measured by how its hexes lie, which is not simply
 * columns times the cell size.
 */
export function sceneWidthPx(scene: MapScene): number {
  if (isHexGrid(scene.gridType)) {
    const geo = computeHexMaskGeometry(scene.cols, scene.rows, scene.cellPx, scene.gridType);
    if (geo) return geo.pixelW;
  }
  return scene.cols * scene.cellPx;
}

/**
 * The scene's height in pixels. A hex grid is measured by how its hexes lie, which is not simply
 * rows times the cell size.
 */
export function sceneHeightPx(scene: MapScene): number {
  if (isHexGrid(scene.gridType)) {
    const geo = computeHexMaskGeometry(scene.cols, scene.rows, scene.cellPx, scene.gridType);
    if (geo) return geo.pixelH;
  }
  return scene.rows * scene.cellPx;
}
