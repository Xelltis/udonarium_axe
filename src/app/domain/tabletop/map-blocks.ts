import { DungeonPropId } from '@axe/domain/media/texture-catalog';
import type { Side } from '@axe/domain/tabletop/cell-steps';
import { HazardKind } from '@axe/domain/tabletop/hazard-presets';
import type { TerrainPassage } from '@axe/domain/tabletop/move/terrain-passage';
import { TrapKind } from '@axe/domain/tabletop/trap-presets';
import type { TriggerMoment } from '@axe/domain/tabletop/trigger-event';
import type { WallLook } from '@axe/domain/tabletop/wall-look';

/** What a thing is made of: one of the bundled pictures, or one out of the image storage. */
export type MapMaterial = { kind: 'texture'; id: string } | { kind: 'library'; identifier: string };

export interface MapRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MapPoint {
  x: number;
  y: number;
}

/** How big a board the table is given, in cells. */
export interface MapSize {
  width: number;
  height: number;
}

/** What a table looks and feels like, apart from what stands on it. */
export interface MapMood {
  /** Zero leaves the table lit. Anything else is how deep the dark goes. */
  darkness: number;
  ambientColor: string;
  weatherKind: string;
  weatherDensity: number;
  gridShow: boolean;
  torches: number;
}

export type MapBlockKind = 'wall' | 'door' | 'stairUp' | 'stairDown' | 'prop';

export interface MapBlock {
  kind: MapBlockKind;
  rect: MapRect;
  blocksSight: boolean;
  /** Whether a piece walks around it rather than up onto it. Left out, it may be climbed. */
  blocksClimb?: boolean;
  /** How it takes a piece walking at it (see `TerrainPassage`). Left out, as its walls and faces say. */
  passage?: TerrainPassage;
  locked: boolean;
  rooms: number[];
  /** For a door, the axis it bars. A slab thin along x stands across an east-west passage. */
  across?: 'x' | 'y';
  /** A bundled picture for a piece that wears one of its own: a door, a stair, a tree. */
  prop?: DungeonPropId;
  /** What a prop is built from, when it is not made of the walls of the place. */
  skin?: { side: MapMaterial; top: MapMaterial };
  /** How tall it stands, in cells. Walls take the height the panel asks for. */
  height?: number;
  /** For what is left of a wall that fell, how high it still stands, of the height the walls take. Left out, all of it. */
  wallShare?: number;
  /**
   * How much of its cell it actually fills, in cells, when it is thinner than the ground it
   * stands on. A trunk is a post in the middle of its square, not the whole square.
   */
  footprint?: { w: number; d: number };
  /** How far off the ground it floats, in cells. A canopy hangs over what walks beneath it. */
  altitude?: number;
  /**
   * How far it is turned from the grid, in degrees.
   *
   * A boulder square to the board is a block of tofu. Nothing in open country is square to
   * anything, and a few degrees of turn is most of what tells one from a built thing.
   */
  rotate?: number;
  /** How far it sits from the middle of its cell, in cells. */
  offset?: { x: number; y: number };
  /**
   * On a board of hexes, the cell of its rectangle the middle of a block of several cells stands on
   * (see `blockCorner`); the one nearest its middle where left out. A watermill stands on the cell of
   * its house that brings its wheel over the stream.
   */
  standsOn?: MapPoint;
  /** How a door moves when it opens. */
  doorStyle?: string;
  /** Whether this one opens the other way round, which is what makes a pair of doors a pair. */
  doorMirrored?: boolean;
  /** Whether a door is dressed as the wall it stands in rather than as a door. */
  disguised?: boolean;
  name?: string;
  /**
   * What it is - a tree, a counter, a building - which is what it is called on the table.
   *
   * Left out, it is called after its kind: a wall, a door, a stair.
   */
  thing?: string;
  /**
   * A bundled 3D model it is drawn as, on a table drawn on a canvas, in place of its faces: a tree, a
   * rock, a piece of furniture. Left out, it is drawn as its faces.
   */
  model?: string;
  /** How far its model is turned from the way it was made, in degrees clockwise: a quarter for one lying north to south. */
  modelTurn?: number;
  /** Which side the steps of a stair run down to. Left out, the north for a way in and the south for a way out. */
  slopeTo?: Side;
  /** Which look of its model it wears, where its model is a wall made of parts. Left out, the plain wall. */
  look?: WallLook;
  /** Whether it goes up from where it hangs to as high as the walls stand, as an arch carried over a gap in one does. */
  upToWalls?: boolean;
  /**
   * Whether it is built as its top alone, ground a piece walks onto and on over rather than a thing
   * standing in its way, as a field's crop is: its model drawn over a floor with no walls.
   */
  floorOnly?: boolean;
}

/**
 * Ground that is painted rather than built.
 *
 * A floor holds nothing up and stops no one seeing, so a slab of terrain per patch buys
 * only sync traffic. These go into the picture the table wears instead.
 */
export interface MapPaint {
  kind: 'floor' | 'hazard';
  rect: MapRect;
  /** The ground of a field changes from patch to patch, so a patch may name its own. */
  material?: MapMaterial;
  /**
   * What the patch is, where it is dangerous ground rather than only a picture of it.
   *
   * A pool of lava that merely looks like lava costs nothing to wade and burns nobody. Named
   * here, the table is given the going and the burning as well as the look.
   */
  hazard?: HazardKind;
  /** Whether it is the ground a preset calls its own, which a ground chosen by the master is laid in place of. */
  isOwnGround?: boolean;
}

/** A trap set on one cell of the board, which the table is given as ground that goes off. */
export interface MapTrap extends MapPoint {
  kind: TrapKind;
}

export type MapLightKind =
  'sconce' | 'campfire' | 'brazier' | 'stand' | 'lantern' | 'neon' | 'streetlamp' | 'fluorescent' | 'neonpole';

/** The lamps that burn one steady colour unless asked to move: a tube is no sign, which goes from one colour to the next. */
export const STEADY_LIGHTS: readonly MapLightKind[] = ['fluorescent'];

export interface MapLight extends MapPoint {
  kind: MapLightKind;
  room: number;
  /** Which way it throws its light, measured away from whatever it is fixed to. */
  facing: number;
  /** The colour it burns, where it is not the colour a light of its kind usually is. */
  color?: string;
}

/**
 * Which lights a place is lit by, where it is not lit by fire.
 *
 * A dungeon puts a bracket on the wall where a room is cramped and a fire in the middle where
 * it is roomy; a bar is lit by tubes on the wall whatever the size of the room.
 */
export interface MapLighting {
  /** What is fixed to a wall, taken in turn. */
  wall: readonly MapLightKind[];
  /** What stands out in the open, taken in turn. Left empty, the wall lights go everywhere. */
  open: readonly MapLightKind[];
  /** The colours they burn, taken in turn. Left out, each burns the colour of its kind. */
  colors?: readonly string[];
}

/** An effect laid over a patch of the board and left there: a poisoned pool, a vent, a mire. */
export interface MapAmbience {
  rect: MapRect;
  kind: string;
  density: number;
  name: string;
  /** The colour it is, where it is not the one an effect of its kind usually is. */
  color?: string;
  /** How the water looks, for an effect that is water. */
  water?: MapWater;
}

/** How a body of water laid by a generator looks: the settings of water, as its settings name them. */
export interface MapWater {
  /** How many cells the surface stands over the floor it lies on. */
  surface: number;
  /** Empty for the colour of water itself. */
  color: string;
  turbidity: number;
  dirt: number;
  leaves: number;
  /** How much of it is frozen over, from 0 for open water to 1 for ice. */
  ice: number;
  /** How fast it flows, from 0 for still water to 1 for a racing river. Left out, it lies still. */
  flowSpeed?: number;
  /** Which way it flows, in degrees clockwise from the top of the table. Left out, towards the top. */
  flowDirection?: number;
}

/**
 * Ground that hurts whoever is caught in it, laid open for the room to see: the foul water of a sewer.
 *
 * What it looks like is laid as an area of its own, and what it costs to wade as slow ground; this is
 * the harm alone.
 */
export interface MapHarm {
  rect: MapRect;
  /** What it is called on the table, as one of the pieces the generator names. */
  thing: string;
  /** What it takes from whoever it catches, as a number or a handful of dice. Empty takes nothing. */
  amount: string;
  /** The state it leaves a piece in, by the name the room keeps it under. Empty leaves none. */
  ailment: string;
  /** When it takes it. */
  moment: TriggerMoment;
  /** The colour the ground is drawn in on the table. */
  color: string;
}

/** Ground that is slow to cross and nothing worse: a field of wheat, a flooded paddy. */
export interface MapSlowGround {
  rect: MapRect;
  /** What crossing it costs over plain footing. */
  extraCost: number;
  /** The colour the dear ground is drawn in on the table. */
  color: string;
}

/** A colour laid thinly over the painted ground, cell by cell: snow, or the ground a side comes up on. */
export interface MapTint {
  readonly rect: MapRect;
  readonly color: string;
  /** How much of the ground it hides, from none of it to 1. */
  readonly opacity: number;
}

export interface MapBlocks {
  blocks: MapBlock[];
  paint: MapPaint[];
  /** What is laid thinly over the painted ground, the first of them undermost. Left out, there is none. */
  tints?: readonly MapTint[];
  ambiences: MapAmbience[];
  /** Ground slow to cross, as a field of tall crops is. Left out, there is none. */
  slows?: MapSlowGround[];
  /** Ground that hurts whoever is caught in it, as foul water does. Left out, there is none. */
  harms?: MapHarm[];
  traps: MapTrap[];
  torchRooms: number[];
  torchSpots: MapPoint[];
  lights: MapLight[];
  /**
   * For a place whose walls are drawn thinner than the cells they stand on, so that the ground is painted
   * under them, in cells and parts of them: what of that ground lies past the outer walls, which is left
   * black, and where the walls stand, which it is darkened round. Left out, the ground is as painted.
   */
  wallGround?: { readonly past: readonly GroundPatch[]; readonly feet: readonly GroundPatch[] };
  /**
   * Floors laid over the painted cells and whatever lies on them, in cells and parts of them: those of the
   * houses of a settlement, carried in under walls thinner than their cells. Left out, there are none.
   */
  inlays?: readonly MapInlay[];
}

/** A floor laid in patches that need not fill their cells, and what it is made of. */
export interface MapInlay {
  readonly patches: readonly GroundPatch[];
  /** What it is of: a material, or a plain colour, as the lines on a road are. */
  readonly of: { readonly material: MapMaterial } | { readonly color: string };
}

/** A patch of the ground in cells and parts of them, as a rectangle or by its corners in order round it. */
export type GroundPatch = MapRect | { readonly corners: readonly MapPoint[] };

/**
 * How many pieces one table will carry.
 *
 * A maze fills the rock between the rooms, which buys a dungeon worth walking through at
 * roughly twice the pieces a straight corridor would cost. A wood is dearer again: a tree
 * that reads as a tree is a post and a crown in three tapering layers, and a wood is a
 * hundred of them. The ceiling is set where a thick wood on a middling board fits under it.
 */
export const MAP_MAX_TERRAINS = 700;
export const MAP_HEAVY_TERRAINS = 350;

/** What one terrain costs to sync: itself, the five it is built from, and its six values. */
export const SYNC_OBJECTS_PER_TERRAIN = 12;

/**
 * How many synced objects laying these blocks on a table would make, so the generator can warn
 * before a map gets too heavy.
 */
export function syncObjectCount(blocks: readonly MapBlock[]): number {
  return blocks.length * SYNC_OBJECTS_PER_TERRAIN;
}
