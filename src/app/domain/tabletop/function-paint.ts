import { clamp } from '@axe/core/util/clamp';
import { type AmbienceKind, ambienceKindOf, DEFAULT_AMBIENCE_DENSITY } from '@axe/domain/effect/ambience/ambience-kind';
import { CellRect } from '@axe/domain/tabletop/cell-rectangles';
import { GroundChunkData } from '@axe/domain/tabletop/ground/ground-chunk-data';
import {
  asHazardExtraCost,
  asHazardKind,
  DEFAULT_HAZARD_ELEMENT,
  DEFAULT_HAZARD_KIND,
} from '@axe/domain/tabletop/hazard-presets';
import { readCarryHeight, writeCarryHeight } from '@axe/domain/tabletop/move/carry-height';
import { asTerrainPassage, TerrainPassage } from '@axe/domain/tabletop/move/terrain-passage';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import {
  asMoveCostExtra,
  DEFAULT_MOVE_COST_COLOR,
  DEFAULT_MOVE_COST_EXTRA,
} from '@axe/domain/tabletop/table-move-cost';
import { encodeSlopeSides, parseSlopeSides } from '@axe/domain/tabletop/terrain-slope';
import { readTileCells } from '@axe/domain/tabletop/terrain-tile';
import {
  asTriggerMoment,
  asTriggerTarget,
  DEFAULT_TRIGGER_COLOR,
  DEFAULT_TRIGGER_MOMENT,
  DEFAULT_TRIGGER_TARGET,
  isPressMoment,
  TriggerMoment,
  TriggerTarget,
} from '@axe/domain/tabletop/trigger-event';
import { encodeTriggerRules, parseTriggerRules } from '@axe/domain/tabletop/trigger-rules';
import {
  DEFAULT_DIRT,
  DEFAULT_ICE,
  DEFAULT_LEAVES,
  DEFAULT_SURFACE_CELLS,
  DEFAULT_TURBIDITY,
  dirtOf,
  flowDirectionOf,
  flowSpeedOf,
  iceOf,
  leavesOf,
  surfaceCellsOf,
  turbidityOf,
} from '@axe/domain/tabletop/water/water-surface';

/**
 * What a painted cell does, and what it lays on the table.
 *
 * The map editor paints these, but what they mean belongs to the table rather than to the
 * editor: a cell closed to walking is closed however it came to be.
 */

export const MAP_FUNCTION_ROLES = ['moveCost', 'hazard', 'terrain', 'object', 'mask', 'trigger', 'ambience'] as const;

export type MapFunctionRole = (typeof MAP_FUNCTION_ROLES)[number];

export const DEFAULT_FUNCTION_ROLE: MapFunctionRole = 'moveCost';

/**
 * The role a scene saved before the two were one calls ground nobody may enter.
 *
 * What a cell costs and whether it may be entered at all are one question with one answer at
 * the far end of it, and they were two roles before they were one. A layer saved under the old
 * name is read as the new one with nothing getting through it.
 */
const LEGACY_BLOCK_ROLE = 'moveBlock';

/**
 * Reads a stored map editor function role, falling back to what movement costs for anything
 * unknown, the old name for ground nobody may enter included.
 */
export function asFunctionRole(value: unknown): MapFunctionRole {
  return typeof value === 'string' && (MAP_FUNCTION_ROLES as readonly string[]).includes(value)
    ? (value as MapFunctionRole)
    : DEFAULT_FUNCTION_ROLE;
}

/**
 * The role and the look of a stored layer read together, since one can change the other.
 *
 * A layer saved under the old name for ground nobody may enter carries no word about what
 * crossing it costs, and reading the two apart would hand it the default — ground a step dearer
 * than plain footing, which anybody may walk over. Read together it comes back shut.
 */
export function sanitizeFunctionLayerLook(
  rawRole: unknown,
  rawSpec: unknown
): { role: MapFunctionRole; spec: FunctionSpec } {
  const spec = sanitizeFunctionSpec(rawSpec);
  if (rawRole === LEGACY_BLOCK_ROLE) {
    return { role: 'moveCost', spec: { ...spec, moveCost: { ...spec.moveCost, blocks: true } } };
  }
  return { role: asFunctionRole(rawRole), spec };
}

/** The pictures a painted wall wears. Empty is glass: the wall stands but is not seen. */
export interface TerrainFaceImages {
  /** What every upright face wears unless it says otherwise. */
  wall: string;
  /** What the top and the underside wear unless they say otherwise. */
  floor: string;
  top: string;
  bottom: string;
  north: string;
  south: string;
  east: string;
  west: string;
}

/**
 * Where a block really sits, when that is not simply the corner of its cell.
 *
 * A wall that was turned, or that stands between cells, or that is two and a half cells
 * wide, cannot be said in cells alone. It is said here instead, so that reading it in and
 * laying it back down returns exactly what was there.
 */
export interface BlockPlacement {
  x: number;
  y: number;
  width: number;
  depth: number;
  rotate: number;
}

/** Everything a painted wall is, which is everything a terrain of one block can be. */
export interface TerrainPaintSpec {
  name: string;
  /** The picture the piece itself is known by, which is not one of its faces. */
  imageIdentifier: string;
  altitude: number;
  /** Which storey of its map it is of, as `Terrain.storey` tells it; empty where it is of the ground, or of no map of storeys. */
  storey: string;
  showsAltitude: boolean;
  /** How tall it stands, in cells. Nought is a floor with no wall over it. */
  height: number;
  /** Whether it is a floor, a wall, or both. One of TerrainViewState. */
  mode: number;
  blocksSight: boolean;
  blocksLight: boolean;
  /** Whether a piece walks around it rather than up onto it. */
  blocksClimb: boolean;
  /** How it takes a piece walking at it: as its walls say, nobody through, or everybody through. */
  passage: TerrainPassage;
  /** Whether the picture repeats across the block rather than being stretched over it. */
  tiledTexture: boolean;
  /** How many cells one tile of a tiled picture spans across, along a side and east to west on top. */
  tileCellsWide: number;
  /** How many cells one tile of a tiled picture spans up a side and north to south on top. */
  tileCellsHigh: number;
  showsGrid: boolean;
  dropShadow: boolean;
  surfaceShading: boolean;
  locked: boolean;
  doorStyle: string;
  doorOpen: boolean;
  doorMirrored: boolean;
  /** Whether the door is locked with a key; a brush saved before doors had locks lays none. */
  doorLocked: boolean;
  slope: boolean;
  slopeDirection: number;
  /** The sides the slope runs down to, written as their names; empty falls back to the direction. */
  slopeSides: string;
  light: TerrainLightSpec;
  images: TerrainFaceImages;
  /** The identifier of the 3D model held in the room it is drawn as, in place of its faces; empty for none. */
  model: string;
  /** How much larger than its box its model is drawn, as the terrain keeps it; empty for its box. */
  modelScale: string;
  /** How far its model is turned from the way it was made, as the terrain keeps it; empty for not at all. */
  modelTurn: string;
  /** Its model's motions standing and walking, its dress, its deeds and its face, each as the terrain keeps it. */
  modelIdle: string;
  modelWalk: string;
  modelLook: string;
  modelMotions: string;
  modelFace: string;
  /** Which look of its kit a wall wears, as a window or a grate, as the terrain keeps it; empty for the plain wall. */
  wallLook: string;
  /** Whether the brush for 3D objects laid it, which a scene painting such objects alone answers for. */
  paintedObject: boolean;
  /** Null where the block sits square on its cells, which is where the brush put it. */
  placement: BlockPlacement | null;
}

/** How the 3D objects of a brush are set out over the cells it paints. */
export const OBJECT_ARRANGEMENTS = ['scatter', 'cell'] as const;

/**
 * One in the middle of every cell, all turned alike, as furniture, fences and crops stand; or
 * scattered, a share of the cells taking one each, a little off the middle and turned and sized a
 * little apart, as trees and rocks stand.
 */
export type ObjectArrangement = (typeof OBJECT_ARRANGEMENTS)[number];

/** Everything a brush that sets 3D objects out is: one model, and how it stands wherever it is painted. */
export interface ObjectPaintSpec {
  /** A bundled model's name, or the identifier of one held in the room; empty lays nothing. */
  model: string;
  /** What each is called on the table. */
  name: string;
  arrangement: ObjectArrangement;
  /** The share of the cells painted that take a scattered one. */
  density: number;
  /** How many cells across each stands. */
  size: number;
  /** How tall each stands, in cells, for a model held in the room, whose proportions are not known here. */
  height: number;
  /** How far a scattered one's size strays either way, as a share of it. */
  sizeJitter: number;
  /** How far each is turned, in degrees clockwise. */
  turn: number;
  /** Whether each scattered one is turned any way at all, rather than as `turn` says. */
  turnRandom: boolean;
  /** Whether a piece walks round each rather than over it. */
  blocksMove: boolean;
  /**
   * Whether a piece walks through one at the height of the floor rather than stepping up onto it;
   * only one that does not stand in the way can.
   */
  passesThrough: boolean;
  /** Whether nobody sees past one; only one that stands in the way can. */
  blocksSight: boolean;
  /** What the scattering is drawn from, so that the same cells painted set them out the same way. */
  seed: number;
}

export interface TerrainLightSpec {
  enabled: boolean;
  preset: string;
  brightRadius: number;
  dimRadius: number;
  color: string;
  angle: number;
  direction: number;
  pitch: number;
  animation: string;
}

export interface MaskPaintSpec {
  name: string;
  color: string;
  opacity: number;
  altitude: number;
  locked: boolean;
  showsLockMark: boolean;
  owner: string;
  /** How far it has been scratched away, and how far a scratch in hand has got. */
  scratchedGrids: string;
  scratchingGrids: string;
  preview: boolean;
  placement: BlockPlacement | null;
}

/** Everything painted ground that goes off under a piece is, which the table carries as it is. */
export interface TriggerPaintSpec {
  name: string;
  /** When it goes off: as a walk ends on it, or the moment it is stepped on. */
  moment: TriggerMoment;
  /** Whose pieces it has anything to say to. */
  targets: TriggerTarget;
  /** Whether going off once is the end of it. The older, coarser form of {@link repeat}. */
  once: boolean;
  /** How often it has another go in it, as one of TRIGGER_REPEATS. Empty falls back to `once`. */
  repeat: string;
  /** Whether the room sees the ground, or only the master does. The coarser form of `shownTo`. */
  open: boolean;
  /** Who it is drawn for, as one of SHOWN_TO. Empty falls back to `open`. */
  shownTo: string;
  /** Whether going off shows it to the room, so a sprung trap gives itself away. */
  reveals: boolean;
  /** A line to write in the room as it goes off, in place of saying only that it did. */
  say: string;
  /** The state to leave a piece in, by the name the room keeps it under. Empty leaves none. */
  ailment: string;
  /** How long that state lasts. Nought leaves it however long the room says. */
  ailmentRounds: number;
  /** The roll the ground asks whoever walks into it for. Empty asks for none. */
  check: string;
  /** What that roll has to reach. Empty asks for the roll without naming a number. */
  checkTarget: string;
  /** The dice the ground throws itself, instead of asking. Empty asks. */
  checkRoll: string;
  /** What it takes from somebody who made that roll. Empty takes nothing, `half` takes half. */
  passAmount: string;
  /** Whether what it says is kept back from the room, for the master to read alone. */
  silent: boolean;
  color: string;
  /** The name of the resource it takes from, and how much. A number or a handful of dice. */
  element: string;
  amount: string;
  /** The effect to play on whoever set it off, by name. Empty plays nothing. */
  effect: string;
  /** The sound to make as it goes off, by name. Empty makes none. */
  sound: string;
  /** The cut-in to play as it goes off, by name. Empty plays none. */
  cutIn: string;
  /** Whether it carries whoever ends a walk on it away to another cell. */
  warps: boolean;
  /** The cell it carries them to, counted from the top left of the board. */
  warpCol: number;
  warpRow: number;
  /**
   * The table it carries them onto, by identifier. Empty keeps them on the one they are on.
   *
   * A piece stands on every table at once, so carrying one to another floor is carrying the
   * room to it: the table the room is looking at changes with the piece.
   */
  warpTable: string;
  /** How high it sets them down, in cells, as text; empty for on top of whatever stands there. */
  warpHeight: string;
  /** The line said in place of the room's own when it takes or gives back; empty for the room's own. */
  tookSay: string;
  /** What it weighs about the piece it goes off under, as `encodeTriggerRules` writes it. */
  rules: string;
  /**
   * What pressing the ground does, as `encodeSwitchDefinition` writes it, for ground that is
   * pressed rather than walked on. Empty for every other moment.
   */
  press: string;
  /** Which storey of its map it lies on, as `Terrain.storey` tells it; empty where it is of the ground, or of no map of storeys. */
  storey: string;
}

/**
 * Everything painted ground that is dear to cross is, which is what it charges and how it looks.
 *
 * Shut ground is the far end of the same question rather than a thing of its own: a cell nobody
 * may enter is a cell that costs more than anybody has, so one brush paints both.
 */
export interface MoveCostPaintSpec {
  /** Whether nothing gets through it at all, whatever it would otherwise charge. */
  blocks: boolean;
  /**
   * Whether it is a road: crossed in half a step rather than in one.
   *
   * The far end of the same brush. Shut ground costs more than anybody has, plain ground costs
   * one, and a road costs half, so the one picker runs the whole way from one to the other.
   */
  halves: boolean;
  /** What entering it costs on top of the one step the ground is worth. */
  extraCost: number;
  color: string;
}

/**
 * Dangerous ground laid in one stroke: a look, a going and a thing that happens.
 *
 * Only the kind and what it takes from are painted. What each kind comes to is a table of its
 * own, so that a bog is the same bog in every room and adding another is a line there rather
 * than a new brush here.
 */
export interface HazardPaintSpec {
  /** Which of HAZARD_KINDS it is. */
  kind: string;
  /** The resource it takes from, by name. Empty takes nothing whatever the kind says. */
  element: string;
  /** How many cells the water stands over the floor. Only water reads it. */
  depth: number;
  /** How murky the water is, from 0 for clear to 1. Only water reads it. */
  turbidity: number;
  /** How dirty the water is, from 0 for clean to 1. Only water reads it. */
  dirt: number;
  /** The colour of the water, empty for the colour of water itself. Only water reads it. */
  color: string;
  /** How much of the water floating leaves cover, from 0 to 1. Only water reads it. */
  leaves: number;
  /** How fast the water flows, from 0 for still to 1. Only water reads it. */
  flowSpeed: number;
  /** Which way the water flows, in degrees clockwise from the top of the table. Only water reads it. */
  flowDirection: number;
  /** How much of the water is frozen over, from 0 for open water to 1 for ice. Only water reads it. */
  ice: number;
  /** What crossing it costs over plain footing, nought laying no move cost at all; null leaves it to the kind. */
  extraCost: number | null;
}

/** What a role lays on the table, the same for every cell the layer holds. */
export interface FunctionSpec {
  moveCost: MoveCostPaintSpec;
  hazard: HazardPaintSpec;
  terrain: TerrainPaintSpec;
  object: ObjectPaintSpec;
  mask: MaskPaintSpec;
  trigger: TriggerPaintSpec;
  ambience: AmbiencePaintSpec;
}

/** The look the brush that lays looks over the ground starts with. */
const DEFAULT_LOOK: AmbienceKind = 'water';

/** The model a brush that sets 3D objects out starts with. */
const DEFAULT_OBJECT_MODEL = 'tree_oak';

export const NO_FACE_IMAGES: TerrainFaceImages = {
  wall: '',
  floor: '',
  top: '',
  bottom: '',
  north: '',
  south: '',
  east: '',
  west: '',
};

export const TERRAIN_FACE_KEYS: readonly (keyof TerrainFaceImages)[] = [
  'wall',
  'floor',
  'top',
  'bottom',
  'north',
  'south',
  'east',
  'west',
];

export const DEFAULT_FUNCTION_SPEC: FunctionSpec = {
  moveCost: {
    blocks: false,
    halves: false,
    extraCost: DEFAULT_MOVE_COST_EXTRA,
    color: DEFAULT_MOVE_COST_COLOR,
  },
  hazard: {
    kind: DEFAULT_HAZARD_KIND,
    element: DEFAULT_HAZARD_ELEMENT,
    depth: DEFAULT_SURFACE_CELLS,
    turbidity: DEFAULT_TURBIDITY,
    dirt: DEFAULT_DIRT,
    color: '',
    leaves: DEFAULT_LEAVES,
    flowSpeed: 0,
    flowDirection: 0,
    ice: DEFAULT_ICE,
    extraCost: null,
  },
  terrain: {
    name: '',
    imageIdentifier: '',
    altitude: 0,
    storey: '',
    showsAltitude: false,
    height: 1,
    mode: 3,
    blocksSight: true,
    blocksLight: true,
    blocksClimb: false,
    passage: 'auto',
    tiledTexture: false,
    tileCellsWide: 1,
    tileCellsHigh: 1,
    showsGrid: false,
    dropShadow: true,
    surfaceShading: true,
    locked: false,
    doorStyle: 'none',
    doorOpen: false,
    doorMirrored: false,
    doorLocked: false,
    slope: false,
    slopeDirection: 0,
    slopeSides: '',
    light: {
      enabled: false,
      preset: 'custom',
      brightRadius: 0,
      dimRadius: 0,
      color: '#ffd9a0',
      angle: 360,
      direction: 0,
      pitch: 0,
      animation: 'none',
    },
    images: { ...NO_FACE_IMAGES },
    model: '',
    modelScale: '',
    modelTurn: '',
    modelIdle: '',
    modelWalk: '',
    modelLook: '',
    modelMotions: '',
    modelFace: '',
    wallLook: '',
    paintedObject: false,
    placement: null,
  },
  object: {
    model: DEFAULT_OBJECT_MODEL,
    name: '',
    arrangement: 'scatter',
    density: 0.5,
    size: placeableModelOf(DEFAULT_OBJECT_MODEL)?.size ?? 1,
    height: 1,
    sizeJitter: 0.2,
    turn: 0,
    turnRandom: true,
    blocksMove: true,
    passesThrough: false,
    blocksSight: true,
    seed: 1,
  },
  mask: {
    name: '',
    color: '#555555',
    opacity: 0.6,
    altitude: 0,
    locked: false,
    showsLockMark: true,
    owner: '',
    scratchedGrids: '',
    scratchingGrids: '',
    preview: false,
    placement: null,
  },
  trigger: {
    name: '',
    moment: DEFAULT_TRIGGER_MOMENT,
    targets: DEFAULT_TRIGGER_TARGET,
    once: false,
    repeat: '',
    open: false,
    shownTo: '',
    reveals: false,
    say: '',
    ailment: '',
    ailmentRounds: 0,
    check: '',
    checkTarget: '',
    checkRoll: '',
    passAmount: '',
    silent: false,
    color: DEFAULT_TRIGGER_COLOR,
    element: '',
    amount: '',
    effect: '',
    sound: '',
    cutIn: '',
    warps: false,
    warpCol: 0,
    warpRow: 0,
    warpTable: '',
    warpHeight: '',
    tookSay: '',
    rules: '',
    press: '',
    storey: '',
  },
  ambience: {
    kind: DEFAULT_LOOK,
    color: '',
    density: DEFAULT_AMBIENCE_DENSITY,
    blocksSight: false,
    surfaceHeight: DEFAULT_SURFACE_CELLS,
    turbidity: DEFAULT_TURBIDITY,
    dirt: DEFAULT_DIRT,
    leaves: DEFAULT_LEAVES,
    flowSpeed: 0,
    flowDirection: 0,
    ice: DEFAULT_ICE,
  },
};

function sanitizePlacement(value: unknown): BlockPlacement | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const held = value as Record<string, unknown>;
  const number = (key: string): number => {
    const amount = Number(held[key]);
    return Number.isFinite(amount) ? amount : 0;
  };
  return {
    x: number('x'),
    y: number('y'),
    width: Math.max(0, number('width')),
    depth: Math.max(0, number('depth')),
    rotate: number('rotate'),
  };
}

function countIn(held: Record<string, unknown>, key: string, fallback: number, least: number, most: number): number {
  const amount = Number(held[key]);
  if (!Number.isFinite(amount)) return fallback;
  return clamp(amount, least, most);
}

function flagIn(held: Record<string, unknown>, key: string, fallback: boolean): boolean {
  return typeof held[key] === 'boolean' ? (held[key] as boolean) : fallback;
}

function textIn(held: Record<string, unknown>, key: string, fallback: string): string {
  return typeof held[key] === 'string' ? (held[key] as string) : fallback;
}

/** Reads how a brush's 3D objects are set out, scattering them for anything unknown. */
export function asObjectArrangement(value: unknown): ObjectArrangement {
  return (OBJECT_ARRANGEMENTS as readonly unknown[]).includes(value) ? (value as ObjectArrangement) : 'scatter';
}

/**
 * A number read from loose saved data, or the fallback where there is none: nothing written and an
 * empty text are no number, which reading them as nought would make one.
 */
function amountIn(held: Record<string, unknown>, key: string, fallback: number, least: number, most: number): number {
  const raw = held[key];
  if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) return fallback;
  return countIn(held, key, fallback, least, most);
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/**
 * Reads the face pictures of a painted wall from loose saved data. A face that is missing or not
 * text comes back empty.
 */
export function sanitizeFaceImages(value: unknown): TerrainFaceImages {
  const held = asRecord(value);
  const images = { ...NO_FACE_IMAGES };
  for (const face of TERRAIN_FACE_KEYS) images[face] = textIn(held, face, '');
  return images;
}

function sanitizeLight(value: unknown): TerrainLightSpec {
  const held = asRecord(value);
  const fallback = DEFAULT_FUNCTION_SPEC.terrain.light;
  const number = (key: string, miss: number): number => {
    const amount = Number(held[key]);
    return Number.isFinite(amount) ? amount : miss;
  };
  return {
    enabled: flagIn(held, 'enabled', fallback.enabled),
    preset: textIn(held, 'preset', fallback.preset),
    brightRadius: number('brightRadius', fallback.brightRadius),
    dimRadius: number('dimRadius', fallback.dimRadius),
    color: textIn(held, 'color', fallback.color),
    angle: number('angle', fallback.angle),
    direction: number('direction', fallback.direction),
    pitch: number('pitch', fallback.pitch),
    animation: textIn(held, 'animation', fallback.animation),
  };
}

/**
 * Reads a function spec from loose saved data, such as a stored map editor scene.
 *
 * Every field that is missing or of the wrong type takes its default, and numbers are held to their
 * allowed ranges, so the result is always complete.
 */
export function sanitizeFunctionSpec(value: unknown): FunctionSpec {
  const held = asRecord(value);
  return {
    hazard: sanitizeHazard(held['hazard']),
    moveCost: sanitizeMoveCost(held['moveCost']),
    terrain: sanitizeTerrain(held['terrain']),
    object: sanitizeObject(held['object']),
    mask: sanitizeMask(held['mask']),
    trigger: sanitizeTrigger(held['trigger']),
    ambience: ambienceLaid(sanitizeAmbience(held['ambience'])),
  };
}

function sanitizeAmbience(value: unknown): AmbiencePaintSpec {
  const ambience = asRecord(value);
  const fallback = DEFAULT_FUNCTION_SPEC.ambience;
  return {
    kind: textIn(ambience, 'kind', fallback.kind),
    color: textIn(ambience, 'color', fallback.color),
    density: amountIn(ambience, 'density', fallback.density, 0, 1),
    blocksSight: flagIn(ambience, 'blocksSight', fallback.blocksSight),
    surfaceHeight: waterDepthOf(ambience['surfaceHeight']),
    turbidity: waterTurbidityOf(ambience['turbidity']),
    dirt: waterDirtOf(ambience['dirt']),
    leaves: waterLeavesOf(ambience['leaves']),
    flowSpeed: waterFlowSpeedOf(ambience['flowSpeed']),
    flowDirection: waterFlowDirectionOf(ambience['flowDirection']),
    ice: waterIceOf(ambience['ice']),
  };
}

function sanitizeHazard(value: unknown): FunctionSpec['hazard'] {
  const hazard = asRecord(value);
  const fallback = DEFAULT_FUNCTION_SPEC.hazard;
  return {
    kind: asHazardKind(hazard['kind']),
    element: textIn(hazard, 'element', fallback.element),
    depth: waterDepthOf(hazard['depth']),
    turbidity: waterTurbidityOf(hazard['turbidity']),
    dirt: waterDirtOf(hazard['dirt']),
    color: textIn(hazard, 'color', fallback.color),
    leaves: waterLeavesOf(hazard['leaves']),
    flowSpeed: waterFlowSpeedOf(hazard['flowSpeed']),
    flowDirection: waterFlowDirectionOf(hazard['flowDirection']),
    ice: waterIceOf(hazard['ice']),
    extraCost: asHazardExtraCost(hazard['extraCost']),
  };
}

function sanitizeMoveCost(value: unknown): FunctionSpec['moveCost'] {
  const moveCost = asRecord(value);
  const fallback = DEFAULT_FUNCTION_SPEC.moveCost;
  return {
    blocks: flagIn(moveCost, 'blocks', fallback.blocks),
    halves: flagIn(moveCost, 'halves', fallback.halves),
    extraCost: asMoveCostExtra(moveCost['extraCost']),
    color: textIn(moveCost, 'color', fallback.color),
  };
}

function sanitizeTerrain(value: unknown): TerrainPaintSpec {
  const terrain = asRecord(value);
  const fallback = DEFAULT_FUNCTION_SPEC.terrain;
  return {
    name: textIn(terrain, 'name', fallback.name),
    imageIdentifier: textIn(terrain, 'imageIdentifier', fallback.imageIdentifier),
    altitude: countIn(terrain, 'altitude', fallback.altitude, -999, 999),
    storey: textIn(terrain, 'storey', fallback.storey),
    showsAltitude: flagIn(terrain, 'showsAltitude', fallback.showsAltitude),
    height: countIn(terrain, 'height', fallback.height, 0, 99),
    mode: countIn(terrain, 'mode', fallback.mode, 0, 3),
    blocksSight: flagIn(terrain, 'blocksSight', fallback.blocksSight),
    blocksLight: flagIn(terrain, 'blocksLight', fallback.blocksLight),
    blocksClimb: flagIn(terrain, 'blocksClimb', fallback.blocksClimb),
    passage: asTerrainPassage(terrain['passage']),
    tiledTexture: flagIn(terrain, 'tiledTexture', fallback.tiledTexture),
    tileCellsWide: readTileCells(terrain['tileCellsWide']),
    tileCellsHigh: readTileCells(terrain['tileCellsHigh']),
    showsGrid: flagIn(terrain, 'showsGrid', fallback.showsGrid),
    dropShadow: flagIn(terrain, 'dropShadow', fallback.dropShadow),
    surfaceShading: flagIn(terrain, 'surfaceShading', fallback.surfaceShading),
    locked: flagIn(terrain, 'locked', fallback.locked),
    doorStyle: textIn(terrain, 'doorStyle', fallback.doorStyle),
    doorOpen: flagIn(terrain, 'doorOpen', fallback.doorOpen),
    doorMirrored: flagIn(terrain, 'doorMirrored', fallback.doorMirrored),
    doorLocked: flagIn(terrain, 'doorLocked', fallback.doorLocked),
    slope: flagIn(terrain, 'slope', fallback.slope),
    slopeDirection: countIn(terrain, 'slopeDirection', fallback.slopeDirection, 0, 4),
    slopeSides: encodeSlopeSides(parseSlopeSides(textIn(terrain, 'slopeSides', fallback.slopeSides))),
    light: sanitizeLight(terrain['light']),
    images: sanitizeFaceImages(terrain['images']),
    model: textIn(terrain, 'model', fallback.model),
    modelScale: textIn(terrain, 'modelScale', fallback.modelScale),
    modelTurn: textIn(terrain, 'modelTurn', fallback.modelTurn),
    modelIdle: textIn(terrain, 'modelIdle', fallback.modelIdle),
    modelWalk: textIn(terrain, 'modelWalk', fallback.modelWalk),
    modelLook: textIn(terrain, 'modelLook', fallback.modelLook),
    modelMotions: textIn(terrain, 'modelMotions', fallback.modelMotions),
    modelFace: textIn(terrain, 'modelFace', fallback.modelFace),
    wallLook: textIn(terrain, 'wallLook', fallback.wallLook),
    paintedObject: flagIn(terrain, 'paintedObject', fallback.paintedObject),
    placement: sanitizePlacement(terrain['placement']),
  };
}

function sanitizeObject(value: unknown): FunctionSpec['object'] {
  const object = asRecord(value);
  const fallback = DEFAULT_FUNCTION_SPEC.object;
  return {
    model: textIn(object, 'model', fallback.model),
    name: textIn(object, 'name', fallback.name),
    arrangement: asObjectArrangement(object['arrangement']),
    density: amountIn(object, 'density', fallback.density, 0.05, 1),
    size: amountIn(object, 'size', fallback.size, 0.1, 20),
    height: amountIn(object, 'height', fallback.height, 0, 20),
    sizeJitter: amountIn(object, 'sizeJitter', fallback.sizeJitter, 0, 0.5),
    turn: amountIn(object, 'turn', fallback.turn, 0, 359),
    turnRandom: flagIn(object, 'turnRandom', fallback.turnRandom),
    blocksMove: flagIn(object, 'blocksMove', fallback.blocksMove),
    passesThrough: flagIn(object, 'passesThrough', fallback.passesThrough),
    blocksSight: flagIn(object, 'blocksSight', fallback.blocksSight),
    seed: Math.round(amountIn(object, 'seed', fallback.seed, 0, 2 ** 31 - 1)),
  };
}

function sanitizeMask(value: unknown): MaskPaintSpec {
  const mask = asRecord(value);
  const fallback = DEFAULT_FUNCTION_SPEC.mask;
  return {
    name: textIn(mask, 'name', fallback.name),
    color: textIn(mask, 'color', fallback.color),
    opacity: countIn(mask, 'opacity', fallback.opacity, 0, 1),
    altitude: countIn(mask, 'altitude', fallback.altitude, -999, 999),
    locked: flagIn(mask, 'locked', fallback.locked),
    showsLockMark: flagIn(mask, 'showsLockMark', fallback.showsLockMark),
    owner: textIn(mask, 'owner', fallback.owner),
    scratchedGrids: textIn(mask, 'scratchedGrids', fallback.scratchedGrids),
    scratchingGrids: textIn(mask, 'scratchingGrids', fallback.scratchingGrids),
    preview: flagIn(mask, 'preview', fallback.preview),
    placement: sanitizePlacement(mask['placement']),
  };
}

function sanitizeTrigger(value: unknown): TriggerPaintSpec {
  const trigger = asRecord(value);
  const fallback = DEFAULT_FUNCTION_SPEC.trigger;
  return {
    name: textIn(trigger, 'name', fallback.name),
    moment: asTriggerMoment(trigger['moment']),
    targets: asTriggerTarget(trigger['targets']),
    once: flagIn(trigger, 'once', fallback.once),
    repeat: textIn(trigger, 'repeat', fallback.repeat),
    open: flagIn(trigger, 'open', fallback.open),
    shownTo: textIn(trigger, 'shownTo', fallback.shownTo),
    reveals: flagIn(trigger, 'reveals', fallback.reveals),
    say: textIn(trigger, 'say', fallback.say),
    ailment: textIn(trigger, 'ailment', fallback.ailment),
    ailmentRounds: countIn(trigger, 'ailmentRounds', fallback.ailmentRounds, 0, 999),
    check: textIn(trigger, 'check', fallback.check),
    checkTarget: textIn(trigger, 'checkTarget', fallback.checkTarget),
    checkRoll: textIn(trigger, 'checkRoll', fallback.checkRoll),
    passAmount: textIn(trigger, 'passAmount', fallback.passAmount),
    silent: flagIn(trigger, 'silent', fallback.silent),
    color: textIn(trigger, 'color', fallback.color),
    element: textIn(trigger, 'element', fallback.element),
    amount: textIn(trigger, 'amount', fallback.amount),
    effect: textIn(trigger, 'effect', fallback.effect),
    sound: textIn(trigger, 'sound', fallback.sound),
    cutIn: textIn(trigger, 'cutIn', fallback.cutIn),
    warps: flagIn(trigger, 'warps', fallback.warps),
    warpCol: countIn(trigger, 'warpCol', fallback.warpCol, 0, 999),
    warpRow: countIn(trigger, 'warpRow', fallback.warpRow, 0, 999),
    warpTable: textIn(trigger, 'warpTable', fallback.warpTable),
    warpHeight: writeCarryHeight(readCarryHeight(textIn(trigger, 'warpHeight', fallback.warpHeight))),
    tookSay: textIn(trigger, 'tookSay', fallback.tookSay),
    rules: encodeTriggerRules(parseTriggerRules(textIn(trigger, 'rules', fallback.rules))),
    storey: textIn(trigger, 'storey', fallback.storey),
    ...pressFields(trigger, fallback),
  };
}

/**
 * What a brush for pressed ground carries of its count, and what pressing it does.
 *
 * Pressed ground keeps its count in its switch, so the trap's own count is left at nothing for it;
 * written otherwise, ground laid and read back again would read as a different painting and be
 * laid afresh, forgetting it had been pressed. Every other moment carries nothing to press.
 */
function pressFields(
  trigger: Record<string, unknown>,
  fallback: TriggerPaintSpec
): Pick<TriggerPaintSpec, 'press'> & Partial<Pick<TriggerPaintSpec, 'once' | 'repeat'>> {
  if (!isPressMoment(asTriggerMoment(trigger['moment']))) return { press: '' };
  return { press: textIn(trigger, 'press', fallback.press), once: false, repeat: '' };
}

/** A block of wall, and the look it wears. Every block carries its own. */
export interface TerrainBlock extends CellRect {
  spec: TerrainPaintSpec;
  /** The block on the table it was read from; left out for one that is only to be laid. */
  identifier?: string;
  /** The wall of the table it is put on; left out for one on the floor. */
  surface?: string;
}

export interface MaskBlock extends CellRect {
  spec: MaskPaintSpec;
}

export interface TriggerBlock extends CellRect {
  spec: TriggerPaintSpec;
}

export interface MoveCostBlock extends CellRect {
  spec: MoveCostPaintSpec;
}

/** The look of dangerous ground as the table carries it, apart from what it does. */
export interface AmbienceBlock extends CellRect {
  spec: AmbiencePaintSpec;
}

/** Everything the look of a stretch of dangerous ground is. */
export interface AmbiencePaintSpec {
  /** Which of the ground-clinging AmbienceKinds it is drawn as. */
  kind: string;
  color: string;
  density: number;
  /** Whether nobody sees through it, which is what makes a bank of fog worth walking round. */
  blocksSight: boolean;
  /** How many cells water stands over the floor, held at the default for every other kind. */
  surfaceHeight: number;
  /** How murky water is, held at the default for every other kind. */
  turbidity: number;
  /** How dirty water is, held at clean for every other kind. */
  dirt: number;
  /** How much of the water floating leaves cover, held at none for every other kind. */
  leaves: number;
  /** How fast water flows, held still for every other kind. */
  flowSpeed: number;
  /** Which way water flows, held at the top of the table for every other kind. */
  flowDirection: number;
  /** How much of the water is frozen over, held at open water for every other kind. */
  ice: number;
}

/**
 * How deep water is painted, in tenths of a cell, as the brush and the table both read it. The
 * same value read either way is what lets the editor see that a pond it laid has not changed.
 */
export function waterDepthOf(value: unknown): number {
  return Math.round(surfaceCellsOf(value) * 10) / 10;
}

/** How murky water is painted, in hundredths, as the brush and the table both read it. */
export function waterTurbidityOf(value: unknown): number {
  return Math.round(turbidityOf(value) * 100) / 100;
}

/** How dirty water is painted, in hundredths, as the brush and the table both read it. */
export function waterDirtOf(value: unknown): number {
  return Math.round(dirtOf(value) * 100) / 100;
}

/** How much of the water floating leaves are painted to cover, in hundredths, as the brush and the table both read it. */
export function waterLeavesOf(value: unknown): number {
  return Math.round(leavesOf(value) * 100) / 100;
}

/** How fast water is painted to flow, in hundredths, as the brush and the table both read it. */
export function waterFlowSpeedOf(value: unknown): number {
  return Math.round(flowSpeedOf(value) * 100) / 100;
}

/** How much of the water is painted frozen over, in hundredths, as the brush and the table both read it. */
export function waterIceOf(value: unknown): number {
  return Math.round(iceOf(value) * 100) / 100;
}

/** Which way water is painted to flow, in whole degrees, as the brush and the table both read it. */
export function waterFlowDirectionOf(value: unknown): number {
  return Math.round(flowDirectionOf(value)) % 360;
}

/** A look over the ground as it is laid: what only water reads is held at its default for every other kind. */
export function ambienceLaid(spec: AmbiencePaintSpec): AmbiencePaintSpec {
  const kind = ambienceKindOf(spec.kind, DEFAULT_LOOK);
  if (kind === DEFAULT_LOOK) return { ...spec, kind };
  return {
    ...{ kind, color: spec.color, density: spec.density, blocksSight: spec.blocksSight },
    ...{ surfaceHeight: DEFAULT_SURFACE_CELLS, turbidity: DEFAULT_TURBIDITY, dirt: DEFAULT_DIRT },
    ...{ leaves: DEFAULT_LEAVES, flowSpeed: 0, flowDirection: 0, ice: DEFAULT_ICE },
  };
}

/** The look a spec stands for, so that two alike share one layer. */
export function lookKey(spec: unknown): string {
  return JSON.stringify(spec);
}

/** What one block is known by, which is where it stands and what it looks like. */
export function blockKey(block: CellRect, spec: unknown): string {
  return `${block.col},${block.row},${block.width},${block.height}|${lookKey(spec)}`;
}

export interface BlockChange<T extends CellRect> {
  add: T[];
  /**
   * The blocks to pull down, each with the look it was found wearing.
   *
   * Where it stands is not enough to know it by: a floor and a wall can share a footprint,
   * and pulling down by footprint alone takes the one nobody touched with it.
   */
  remove: T[];
}

/**
 * What has to be done to blocks known one by one, by the block each is on the table: one that changed
 * is dressed and moved where it is rather than built again, so that whatever hangs on it stays on it.
 */
export interface KnownBlocksPlan {
  /** The blocks to build, each under the key it is asked for by. */
  readonly add: readonly { readonly key: string; readonly block: TerrainBlock }[];
  readonly change: readonly { readonly identifier: string; readonly block: TerrainBlock }[];
  readonly remove: readonly string[];
}

/** What has to change on the table for it to match what was painted. */
export interface FunctionPaintPlan {
  /**
   * Every cell the table should be closed on, which replaces whatever it held before.
   *
   * Painted with the same brush as the ground that merely costs more, and kept apart here only
   * because the table carries the two differently: one map of shut cells, and a block apiece for
   * everything with a price on it.
   */
  blocked: string[];
  moveCost: BlockChange<MoveCostBlock>;
  /** The looks of dangerous ground, which only the hazard brush ever lays. */
  ambience: BlockChange<AmbienceBlock>;
  terrain: BlockChange<TerrainBlock>;
  mask: BlockChange<MaskBlock>;
  trigger: BlockChange<TriggerBlock>;
  /** The chunks of the raised ground to write, each in place of the one the table keeps there. */
  ground?: GroundChunkData[];
  /** What becomes of the things set down one by one; left out where the map holds none. */
  things?: KnownBlocksPlan;
}

/**
 * What has to be built and pulled down for one set of blocks to become another.
 *
 * A block whose look changed is pulled down and built again rather than dressed in place:
 * one rule covers both, and the table ends up with exactly what was painted either way.
 */
export function blockChange<T extends CellRect & { spec: unknown }>(
  wanted: readonly T[],
  held: readonly T[]
): BlockChange<T> {
  const wantedKeys = new Set(wanted.map((block) => blockKey(block, block.spec)));
  const heldKeys = new Set(held.map((block) => blockKey(block, block.spec)));
  return {
    add: wanted.filter((block) => !heldKeys.has(blockKey(block, block.spec))),
    remove: held.filter((block) => !wantedKeys.has(blockKey(block, block.spec))),
  };
}
