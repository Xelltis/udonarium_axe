import type { PictureEffectSample } from '@axe/domain/character/picture-effect';
import type { WaterCurrent } from '@axe/domain/tabletop/water/water-current';
import type { WaterSpout } from '@axe/domain/tabletop/water/water-falls';
import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import type { WallJoinCell } from '@axe/domain/tabletop/world/wall-joins';
import { Box3, Matrix4, Mesh, type Object3D, Vector3 } from 'three/webgpu';

/**
 * One mesh of a model, where it stands within the model measured from the model's foot, and for a leaf
 * of a door that swings on a hinge of its own, as a saloon's do, the point it turns about, measured the
 * same way, and how far it turns open, in degrees about the upright as the model was made.
 */
export interface ModelPart {
  readonly mesh: Mesh;
  readonly within: Matrix4;
  readonly swing?: { readonly hinge: Vector3; readonly deg: number };
  /**
   * For a part that turns for as long as it is drawn, as the sails of a windmill do: the point its axis
   * runs through and the axis, measured from the model's foot as the rest is, how many degrees a
   * second it turns about it, and how far it and every part turning with it reach out from the axis,
   * measured the same way.
   */
  readonly spin?: {
    readonly at: Vector3;
    readonly axis: Vector3;
    readonly degPerSecond: number;
    readonly reach: number;
  };
  /** Which part of a building's kit it is, as its node says in its extras as `{ "part": ... }`; a wall if it says none. */
  readonly role?: KitRole;
  /** Whether it is the hub of a joined wall, as its node says in its extras as `{ "part": "hub" }`, rather than its arm. */
  readonly hub?: boolean;
}

/** The parts of a building's kit: its wall, its roof and its parapet. */
export type KitRole = 'wall' | 'roof' | 'cap';

/** What a model's placement is worked out from: its size as made, whether it is stretched, and its leaves. */
export interface ModelMeasure {
  readonly size: Vector3;
  readonly stretch?: boolean;
  readonly facade?: boolean;
  readonly tile?: boolean;
  readonly madeHeight?: boolean;
  readonly joined?: boolean;
  readonly parts?: readonly Pick<ModelPart, 'within' | 'swing' | 'spin' | 'role' | 'hub'>[];
}

/** How many radians a degree is. */
const RADIANS = Math.PI / 180;

/** How wide the water pouring from a spout is, in the units its model was made in. */
const SPOUT_WIDTH = 0.24;

const EFFECT_STEP = new Matrix4();
const EFFECT_BACK = new Matrix4();

/**
 * How the effects on a piece's picture move its model at a moment, as they move the picture standing
 * up, before anything else moves it, in the frame its model stands in for its piece (`frame`, as
 * `placementPartsOf` gives it: at its foot, its up its own up, tipped over with the piece, and facing
 * the way the model faces): grown about its foot, turned clockwise as one looking at it from the front
 * sees it, and moved to the right of that one by so many of the width of its box (`widthPx`) and up by
 * so many of its height (`heightPx`). Written into `into`, in the scene, to be laid over where it is
 * placed.
 */
export function effectMotionOf(
  sample: Pick<PictureEffectSample, 'dx' | 'dy' | 'scale' | 'turn'>,
  frame: Matrix4,
  widthPx: number,
  heightPx: number,
  into = new Matrix4()
): Matrix4 {
  into.copy(frame).multiply(EFFECT_STEP.makeTranslation(sample.dx * widthPx, sample.dy * heightPx, 0));
  into.multiply(EFFECT_STEP.makeRotationZ(-sample.turn * RADIANS));
  into.multiply(EFFECT_STEP.makeScale(sample.scale, sample.scale, sample.scale));
  return into.multiply(EFFECT_BACK.copy(frame).invert());
}

/**
 * The way across the floor a model acts, of unit length in the scene, written into `into`: towards
 * the other in its act where its piece is told of one, else the way it faces as it is placed.
 */
export function towardOf(model: TableWorldModel, placed: Matrix4, into: Vector3): Vector3 {
  const other = model.act?.toward;
  if (other) into.set(other.x, 0, other.y);
  else into.set(0, 0, 1).transformDirection(placed).setY(0);
  return into.lengthSq() > 1e-9 ? into.normalize() : into.set(0, 0, 1);
}

/**
 * Where a model stands for its piece, from its foot as it was made: at the piece's foot and as high
 * as it floats, fitted inside the piece's box, turned by the model's own turn and as the piece is,
 * and tipped over as the piece's picture is, about the point its picture is tipped over about: its
 * head to the east for a piece not turned, tipped over by a right angle.
 */
export function placementOf(model: TableWorldModel, loaded: ModelMeasure): Matrix4 {
  const { frame, scaling } = placementPartsOf(model, loaded);
  return frame.multiply(scaling);
}

/**
 * A model's placement in two: where it stands, turned and tipped, and how it is scaled as it was made;
 * a leaf that swings on a hinge of its own is swung between the two. An open door whose model has no
 * such leaves is moved whole, as its faces are.
 */
export function placementPartsOf(model: TableWorldModel, loaded: ModelMeasure): { frame: Matrix4; scaling: Matrix4 } {
  const pivot = model.pivotPx;
  const turned = Math.round(model.model.turnDeg / 90) % 2 !== 0;
  const scaling =
    loaded.stretch && model.boxPx && model.heightPx > 0
      ? new Matrix4().makeScale(
          (turned ? model.boxPx.depthPx : model.boxPx.widthPx) / Math.max(loaded.size.x, 1e-6),
          model.heightPx / Math.max(loaded.size.y, 1e-6),
          (turned ? model.boxPx.widthPx : model.boxPx.depthPx) / Math.max(loaded.size.z, 1e-6)
        )
      : uniformScale(model, loaded);
  const door = model.door?.open && !(loaded.parts ?? []).some((part) => part.swing) ? model.door : null;
  const frame = new Matrix4()
    .makeTranslation(
      model.foot.x + (door?.shiftX ?? 0),
      model.foot.z + model.altitudePx + pivot + (door?.liftPx ?? 0),
      model.foot.y + (door?.shiftY ?? 0)
    )
    .multiply(new Matrix4().makeRotationY(-(model.rotateDeg + (door?.turnDeg ?? 0)) * RADIANS))
    .multiply(new Matrix4().makeRotationZ(-model.rollDeg * RADIANS))
    .multiply(new Matrix4().makeTranslation(0, -pivot, 0))
    .multiply(new Matrix4().makeRotationY(-model.model.turnDeg * RADIANS));
  return { frame, scaling };
}

/**
 * Where each mesh of a model is drawn for a piece or block at a moment: placed with the model, a leaf
 * that swings on a hinge of its own swung open about it while its door stands open, and a part made
 * to turn turned as far as it has by then.
 */
export function partPlacementsOf(model: TableWorldModel, loaded: ModelMeasure, timeMs = 0): Matrix4[][] {
  return placedPartsOf(model, loaded, timeMs).placements;
}

/**
 * Where each mesh of a model is drawn for a piece or block at a moment, with what of the place of
 * each part that turns stays while it turns: worked out once for the copy, the frame it stands in
 * and its scaling with it, for whoever lays the copy and has its parts turn after. A part that turns
 * is drawn from what is handed back of it, so a copy turned as time goes stands where placing it
 * afresh at that moment would stand it. None turns in a model laid out of a kit, whose parts are
 * placed by the block, or while it swings open as a leaf.
 */
export function placedPartsOf(
  model: TableWorldModel,
  loaded: ModelMeasure,
  timeMs = 0
): { readonly placements: Matrix4[][]; readonly spins: SpinPlacement[] } {
  if (!placedPartByPart(model, loaded)) {
    const kit = loaded.facade ? facadePlacementsOf : loaded.tile ? tilePlacementsOf : joinedPlacementsOf;
    return { placements: kit(model, loaded), spins: [] };
  }
  const { frame, scaling } = placementPartsOf(model, loaded);
  const placement = frame.clone().multiply(scaling);
  const spins: SpinPlacement[] = [];
  const placements = (loaded.parts ?? []).map((part, index) => {
    if (swingsOpen(model, part)) {
      return [frame.clone().multiply(swungAbout(scaling, part.swing!)).multiply(scaling).multiply(part.within)];
    }
    if (!part.spin) return [placement.clone().multiply(part.within)];
    const spin = spinPlacementOf(frame, scaling, part.within, part.spin, index, model.current);
    spins.push(spin);
    return [spinPlacedAt(spin, timeMs)];
  });
  return { placements, spins };
}

/**
 * A part made to turn, as one copy of its model draws it: what stays as it is while it turns, on
 * either side of the turn, so that where it is drawn at a moment is worked out from the moment alone.
 */
export interface SpinPlacement {
  /** Which of its model's parts it is. */
  readonly part: number;
  readonly before: Matrix4;
  readonly axis: Vector3;
  readonly degPerSecond: number;
  readonly after: Matrix4;
}

const TURN = new Matrix4();

/**
 * Where a part made to turn is drawn at a moment, in milliseconds: so many degrees a second from how
 * it was made, about its axis, worked out from the moment alone, so that it stands the same whenever
 * that moment is drawn. Written into the matrix given, where one is.
 */
export function spinPlacedAt(spin: SpinPlacement, timeMs: number, into = new Matrix4()): Matrix4 {
  const turn = (((spin.degPerSecond * timeMs) / 1000) % 360) * RADIANS;
  return into.copy(spin.before).multiply(TURN.makeRotationAxis(spin.axis, turn)).multiply(spin.after);
}

/** Whether a model is drawn one mesh to a part where it stands, rather than laid out of a kit over its block. */
function placedPartByPart(model: TableWorldModel, loaded: ModelMeasure): boolean {
  return !((loaded.facade || loaded.tile || loaded.joined) && model.boxPx);
}

function swingsOpen(model: TableWorldModel, part: Pick<ModelPart, 'swing'>): boolean {
  return model.door?.open === true && part.swing !== undefined;
}

/**
 * The turn of a part about the point its axis runs through where the scaling puts it, so that it
 * turns unstretched, the way `senseInCurrent` says the water flowing under its model turns it.
 */
function spinPlacementOf(
  frame: Matrix4,
  scaling: Matrix4,
  within: Matrix4,
  spin: NonNullable<ModelPart['spin']>,
  part: number,
  current: WaterCurrent | undefined
): SpinPlacement {
  const at = spin.at.clone().applyMatrix4(scaling);
  const sense = current
    ? senseInCurrent(
        current,
        at.clone().applyMatrix4(frame),
        spin.axis.clone().transformDirection(frame),
        spin.reach * new Vector3().setFromMatrixColumn(scaling, 1).length(),
        spin.degPerSecond
      )
    : 1;
  return {
    part,
    before: frame.clone().multiply(new Matrix4().makeTranslation(at.x, at.y, at.z)),
    axis: spin.axis,
    degPerSecond: spin.degPerSecond * sense,
    after: new Matrix4().makeTranslation(-at.x, -at.y, -at.z).multiply(scaling).multiply(within),
  };
}

/** How squarely the water has to run across the way a part turns, from 0 to 1, to turn it one way rather than the other. */
const LEAST_DRIVE = 0.05;

/**
 * Which way a part made to turn turns in the water flowing under its model: 1 the way it was made,
 * -1 the other way round, so that where it dips into the water its lowest point runs the way the
 * water runs, as a watermill's wheel does on whichever bank it stands. A part whose lowest point
 * stays over the surface, that turns about an upright, or about an axis the water runs along, turns
 * as it was made. The point its axis runs through and the axis are as placed on the table (x east, y
 * up and z south, in table pixels), with how far the part reaches out from the axis. Its lowest
 * point runs along the axis crossed with the way down as it turns the way the axis points, which
 * across the table is the axis's own z and minus its x, over how level it lies.
 */
export function senseInCurrent(
  current: WaterCurrent,
  at: Vector3,
  axis: Vector3,
  reach: number,
  degPerSecond: number
): 1 | -1 {
  const level = Math.sqrt(Math.max(0, 1 - axis.y * axis.y));
  if (level < LEAST_DRIVE || at.y - reach * level >= current.surfacePx) return 1;
  const along = (axis.z * current.towardX - axis.x * current.towardY) / level;
  return Math.sign(degPerSecond) * along < -LEAST_DRIVE ? -1 : 1;
}

/** The four sides of a block, each as the turn that faces a part made facing south out of it. */
const SIDES = [
  { turn: 0, along: 'x', out: [0, 1] },
  { turn: Math.PI, along: 'x', out: [0, -1] },
  { turn: Math.PI / 2, along: 'z', out: [1, 0] },
  { turn: -Math.PI / 2, along: 'z', out: [-1, 0] },
] as const;

/**
 * Where the parts of a building's kit stand to make the building of a block: its wall, one cell wide
 * and one storey tall facing out, repeated round all four sides and up every storey; its roof, one
 * cell square, laid over the top; its parapet, one cell long, along every edge of the roof. Each side
 * takes as many whole cells as fit it and each storey as much of the height as its share, so the kit
 * fills the block however many cells it is and however tall.
 */
function facadePlacementsOf(model: TableWorldModel, loaded: ModelMeasure): Matrix4[][] {
  const box = model.boxPx!;
  const cell = Math.max(1, box.cellPx ?? box.widthPx);
  const { frame } = placementPartsOf(model, loaded);
  const width = box.widthPx;
  const depth = box.depthPx;
  const height = Math.max(1e-6, model.heightPx);
  const storeys = Math.max(1, Math.round(height / cell));
  const storey = height / storeys;
  const along = (length: number) => Math.max(1, Math.round(length / cell));
  const placed = (x: number, y: number, z: number, turn: number, sx: number, sy: number, sz: number, within: Matrix4) =>
    frame
      .clone()
      .multiply(new Matrix4().makeTranslation(x, y, z))
      .multiply(new Matrix4().makeRotationY(turn))
      .multiply(new Matrix4().makeScale(sx, sy, sz))
      .multiply(within);
  return (loaded.parts ?? []).map(({ within, role }) => {
    const matrices: Matrix4[] = [];
    if (role === 'roof') {
      const across = along(width);
      const deep = along(depth);
      for (let i = 0; i < across; i++) {
        for (let j = 0; j < deep; j++) {
          const x = -width / 2 + (width / across) * (i + 0.5);
          const z = -depth / 2 + (depth / deep) * (j + 0.5);
          matrices.push(placed(x, height, z, 0, width / across, cell, depth / deep, within));
        }
      }
      return matrices;
    }
    for (const side of SIDES) {
      const length = side.along === 'x' ? width : depth;
      const count = along(length);
      const step = length / count;
      const outX = (side.out[0] * width) / 2;
      const outZ = (side.out[1] * depth) / 2;
      for (let i = 0; i < count; i++) {
        const offset = -length / 2 + step * (i + 0.5);
        const x = side.along === 'x' ? (side.out[1] > 0 ? offset : -offset) : outX;
        const z = side.along === 'z' ? (side.out[0] > 0 ? -offset : offset) : outZ;
        if (role === 'cap') matrices.push(placed(x, height, z, side.turn, step, cell, cell, within));
        else
          for (let k = 0; k < storeys; k++)
            matrices.push(placed(x, storey * k, z, side.turn, step, storey, cell, within));
      }
    }
    return matrices;
  });
}

/**
 * Where a tile stands on every cell of a block: one to each whole cell it is across and deep, as the
 * block is turned, each stretched to its cell across and to the block's height up, or for a tile that
 * keeps the height it was made at, as tall as it was made in cells.
 */
function tilePlacementsOf(model: TableWorldModel, loaded: ModelMeasure): Matrix4[][] {
  const box = model.boxPx!;
  const cell = Math.max(1, box.cellPx ?? box.widthPx);
  const { frame } = placementPartsOf(model, loaded);
  const turned = Math.round(model.model.turnDeg / 90) % 2 !== 0;
  const width = turned ? box.depthPx : box.widthPx;
  const depth = turned ? box.widthPx : box.depthPx;
  const across = Math.max(1, Math.round(width / cell));
  const deep = Math.max(1, Math.round(depth / cell));
  const height = loaded.madeHeight ? cell : Math.max(1e-6, model.heightPx);
  return (loaded.parts ?? []).map(({ within }) => {
    const matrices: Matrix4[] = [];
    for (let i = 0; i < across; i++) {
      for (let j = 0; j < deep; j++) {
        const x = -width / 2 + (width / across) * (i + 0.5);
        const z = -depth / 2 + (depth / deep) * (j + 0.5);
        matrices.push(
          frame
            .clone()
            .multiply(new Matrix4().makeTranslation(x, 0, z))
            .multiply(new Matrix4().makeScale(width / across, height, depth / deep))
            .multiply(within)
        );
      }
    }
    return matrices;
  });
}

/**
 * Where a joined wall stands on every cell of a block: its hub in the middle of each cell, and its arm
 * from there out to each side the cell reaches out to, as far as that side and turned to it, all
 * stretched to the block's height. A block that reaches out to nothing runs along its longer side, as
 * a tile does, from one end of each cell to the other.
 */
function joinedPlacementsOf(model: TableWorldModel, loaded: ModelMeasure): Matrix4[][] {
  const box = model.boxPx!;
  const cell = Math.max(1, box.cellPx ?? box.widthPx);
  const height = Math.max(1e-6, model.heightPx);
  const base = model.foot.z + model.altitudePx;
  const cells = model.joins ?? runningCellsOf(model, cell);
  return (loaded.parts ?? []).map(({ within, hub }) => {
    const matrices: Matrix4[] = [];
    for (const { x, y, arms } of cells) {
      const middle = new Matrix4().makeTranslation(x, base, y);
      if (hub) {
        matrices.push(middle.multiply(new Matrix4().makeScale(cell, height, cell)).multiply(within));
        continue;
      }
      for (const arm of arms)
        matrices.push(
          middle
            .clone()
            .multiply(new Matrix4().makeRotationY(-arm.deg * RADIANS))
            .multiply(new Matrix4().makeScale(arm.lengthPx * 2, height, cell))
            .multiply(within)
        );
    }
    return matrices;
  });
}

/**
 * The cells of a block that reaches out to no wall beside it, each running from end to end along the
 * block's longer side, as it is turned, or for a block as deep as it is wide, the way its model is
 * turned.
 */
function runningCellsOf(model: TableWorldModel, cell: number): WallJoinCell[] {
  const box = model.boxPx!;
  const across = Math.max(1, Math.round(box.widthPx / cell));
  const deep = Math.max(1, Math.round(box.depthPx / cell));
  const turn = model.rotateDeg * RADIANS;
  const along =
    model.rotateDeg + (box.depthPx > box.widthPx ? 90 : box.depthPx < box.widthPx ? 0 : model.model.turnDeg);
  const arms = [
    { deg: along, lengthPx: cell / 2 },
    { deg: along + 180, lengthPx: cell / 2 },
  ];
  const cells: WallJoinCell[] = [];
  for (let i = 0; i < across; i++) {
    for (let j = 0; j < deep; j++) {
      const dx = -box.widthPx / 2 + (box.widthPx / across) * (i + 0.5);
      const dy = -box.depthPx / 2 + (box.depthPx / deep) * (j + 0.5);
      cells.push({
        x: model.foot.x + dx * Math.cos(turn) - dy * Math.sin(turn),
        y: model.foot.y + dx * Math.sin(turn) + dy * Math.cos(turn),
        arms,
      });
    }
  }
  return cells;
}

/** The turn a leaf swings open by, about its hinge where the scaling puts it, so that it swings unstretched. */
function swungAbout(scaling: Matrix4, swing: NonNullable<ModelPart['swing']>): Matrix4 {
  const hinge = swing.hinge.clone().applyMatrix4(scaling);
  return new Matrix4()
    .makeTranslation(hinge.x, hinge.y, hinge.z)
    .multiply(new Matrix4().makeRotationY(swing.deg * RADIANS))
    .multiply(new Matrix4().makeTranslation(-hinge.x, -hinge.y, -hinge.z));
}

/** Which part of a building's kit a mesh is, as its node (or one it hangs from) says: a wall if none says. */
function kitRoleOf(object: Object3D): KitRole {
  return partOf(object, ['roof', 'cap', 'wall']) ?? 'wall';
}

/**
 * Which of the parts asked about a mesh is, as the nearest of its node and those it hangs from that
 * names one of them says, passing over any that names another; null where none does.
 */
function partOf<Part extends string>(object: Object3D, parts: readonly Part[]): Part | null {
  for (let node: Object3D | null = object; node; node = node.parent) {
    const part = (node.userData as { part?: unknown }).part;
    if ((parts as readonly unknown[]).includes(part)) return part as Part;
  }
  return null;
}

/** Whether a mesh is the hub of a joined wall, as its node (or one it hangs from) says. */
function isHub(object: Object3D): boolean {
  return partOf(object, ['hub']) === 'hub';
}

/**
 * The hinge a mesh of a door swings on and how far, as its node (or one it hangs from) says in its
 * extras: `{ "hinge": [x, y, z], "swing": degrees }`, the hinge where it stands in the model as made.
 */
function swingOf(object: Object3D): { hinge: Vector3; deg: number } | null {
  for (let node: Object3D | null = object; node; node = node.parent) {
    const data = node.userData as { hinge?: unknown; swing?: unknown };
    const hinge = data.hinge;
    if (
      Array.isArray(hinge) &&
      hinge.length === 3 &&
      hinge.every((value) => typeof value === 'number' && Number.isFinite(value)) &&
      typeof data.swing === 'number' &&
      Number.isFinite(data.swing)
    ) {
      return { hinge: new Vector3(hinge[0], hinge[1], hinge[2]), deg: data.swing };
    }
  }
  return null;
}

/**
 * The box a model stands in, which it is fitted to its piece or block by: round all of it that does
 * not turn. A part made to turn, as the sails of a windmill are, sweeps past the body it turns on, so
 * it may reach out of the box, and below the model's foot as a mill wheel dips into its stream. A
 * model all of which turns stands in the box round all of it.
 */
export function standingBoxOf(scene: Object3D): Box3 {
  const box = new Box3();
  scene.updateWorldMatrix(true, true);
  scene.traverse((object) => {
    if (!(object instanceof Mesh) || spinOf(object)) return;
    // By the mesh's own shape alone, as its kind keeps it (a mesh on a skeleton keeps the box of its
    // pose): a part that turns may hang from one that does not, and is not to be counted with it.
    const posed = object as Mesh & { boundingBox?: Box3 | null; computeBoundingBox?: () => void };
    if (posed.boundingBox !== undefined) {
      if (posed.boundingBox === null) posed.computeBoundingBox?.();
      if (posed.boundingBox) box.union(posed.boundingBox.clone().applyMatrix4(object.matrixWorld));
      return;
    }
    const geometry = object.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (geometry.boundingBox) box.union(geometry.boundingBox.clone().applyMatrix4(object.matrixWorld));
  });
  return box.isEmpty() ? new Box3().setFromObject(scene) : box;
}

/**
 * How a mesh is made to turn, as its node, or one it hangs from, says in its extras: `spin` naming the
 * axis and how many degrees a second, `[x, y, z, degrees]`, and `spinAt` the point the axis runs
 * through, the node's own origin where it names none, both as the node was made. The node that says
 * so is answered with them. Null where none says, or where what is said names no axis or no turning.
 */
export function spinOf(object: Object3D): { node: Object3D; at: Vector3; axis: Vector3; degPerSecond: number } | null {
  for (let node: Object3D | null = object; node; node = node.parent) {
    const data = node.userData as { spin?: unknown; spinAt?: unknown };
    if (!Array.isArray(data.spin)) continue;
    const spin = data.spin as unknown[];
    if (spin.length !== 4 || !spin.every((value) => Number.isFinite(value))) return null;
    const [x, y, z, degPerSecond] = spin as number[];
    const axis = new Vector3(x, y, z);
    if (axis.lengthSq() <= 0 || degPerSecond === 0) return null;
    const point = data.spinAt;
    const named = Array.isArray(point) && point.length === 3 && point.every((value) => Number.isFinite(value));
    const at = named ? new Vector3(...(point as [number, number, number])) : new Vector3();
    return { node, at, axis: axis.normalize(), degPerSecond };
  }
  return null;
}

/**
 * The meshes of a model's scene, its matrices worked out, as its parts, and the mouths its nodes say
 * water pours from, both measured from its foot. The parts of a building's kit, as `fit` names one,
 * are placed as they were made, by the block, and pour nothing; the parts of any other model are
 * placed from its foot, with the hinges they swing on and the axes they turn about.
 */
export function modelPartsOf(
  scene: Object3D,
  fromFoot: Matrix4,
  fit: unknown
): { readonly parts: ModelPart[]; readonly spouts: Vector3[] } {
  const facade = fit === 'facade';
  const joined = fit === 'joined';
  const kit = facade || joined || fit === 'tile';
  const parts: ModelPart[] = [];
  const spouts: Vector3[] = [];
  const turningWith = new Map<number, Object3D>();
  scene.traverse((object) => {
    const spout = kit ? null : spoutOf(object);
    if (spout) spouts.push(spout.applyMatrix4(object.matrixWorld).applyMatrix4(fromFoot));
    if (!(object instanceof Mesh)) return;
    if (kit) {
      parts.push({
        mesh: object,
        within: object.matrixWorld.clone(),
        ...(facade ? { role: kitRoleOf(object) } : {}),
        ...(joined && isHub(object) ? { hub: true } : {}),
      });
      return;
    }
    const swing = swingOf(object);
    const spin = spinOf(object);
    const within = fromFoot.clone().multiply(object.matrixWorld);
    if (spin) turningWith.set(parts.length, spin.node);
    parts.push({
      mesh: object,
      within,
      ...(swing ? { swing: { hinge: swing.hinge.applyMatrix4(fromFoot), deg: swing.deg } } : {}),
      ...(spin ? { spin: turnOf(object, within, spin, fromFoot) } : {}),
    });
  });
  reachTogether(parts, turningWith);
  return { parts, spouts };
}

/**
 * How a mesh of a model turns, measured from the model's foot: about the point and the axis its node
 * says, as far as the mesh reaches out from the axis. Where other meshes hang from the same node,
 * `reachTogether` makes the reach theirs too.
 */
function turnOf(
  mesh: Mesh,
  within: Matrix4,
  spin: NonNullable<ReturnType<typeof spinOf>>,
  fromFoot: Matrix4
): NonNullable<ModelPart['spin']> {
  const at = spin.at.applyMatrix4(spin.node.matrixWorld).applyMatrix4(fromFoot);
  const axis = spin.axis.transformDirection(spin.node.matrixWorld);
  return { at, axis, degPerSecond: spin.degPerSecond, reach: reachFromAxis(mesh, within, at, axis) };
}

/** How far the farthest point of a mesh, placed within its model, lies from an axis through a point. */
function reachFromAxis(mesh: Mesh, within: Matrix4, at: Vector3, axis: Vector3): number {
  const points = mesh.geometry.getAttribute('position');
  if (!points) return 0;
  const point = new Vector3();
  let reach = 0;
  for (let index = 0; index < points.count; index++) {
    point.fromBufferAttribute(points, index).applyMatrix4(within).sub(at);
    reach = Math.max(reach, point.addScaledVector(axis, -point.dot(axis)).length());
  }
  return reach;
}

/**
 * Gives every part turning with others, hung from the same node, the reach of the farthest of them,
 * so that the parts of a wheel are all turned the same way by the water it dips into.
 */
function reachTogether(parts: ModelPart[], turningWith: ReadonlyMap<number, Object3D>): void {
  const reaches = new Map<Object3D, number>();
  for (const [index, node] of turningWith) {
    reaches.set(node, Math.max(reaches.get(node) ?? 0, parts[index].spin?.reach ?? 0));
  }
  for (const [index, node] of turningWith) {
    const part = parts[index];
    if (part.spin) parts[index] = { ...part, spin: { ...part.spin, reach: reaches.get(node) ?? 0 } };
  }
}

/** The mouth a node of a model says water pours from, where it was made, or null for a node that says none. */
function spoutOf(object: Object3D): Vector3 | null {
  const spout = (object.userData as { spout?: unknown }).spout;
  if (!Array.isArray(spout) || spout.length !== 3 || !spout.every((value) => Number.isFinite(value))) return null;
  return new Vector3(spout[0] as number, spout[1] as number, spout[2] as number);
}

/**
 * Where the spouts of a model stand once it is placed for its piece or block, in table pixels: each
 * mouth, how high it is, the way it faces across the floor and how wide its water pours. A model not
 * read yet, or with no spout, has none.
 */
export function spoutsOf(
  model: TableWorldModel,
  loaded: (ModelMeasure & { readonly spouts?: readonly Vector3[] }) | null
): WaterSpout[] {
  if (!loaded?.spouts?.length) return [];
  const placement = placementOf(model, loaded);
  const facing = new Vector3(0, 0, 1).transformDirection(placement);
  const across = Math.hypot(facing.x, facing.z) || 1;
  const widthPx = SPOUT_WIDTH * placement.getMaxScaleOnAxis();
  const rounded = (value: number) => Math.round(value * 100) / 100;
  return loaded.spouts.map((spout, index) => {
    const mouth = spout.clone().applyMatrix4(placement);
    return {
      key: `${model.owner}:${index}`,
      x: rounded(mouth.x),
      y: rounded(mouth.z),
      mouthPx: rounded(mouth.y),
      outX: rounded(facing.x / across),
      outY: rounded(facing.z / across),
      widthPx: rounded(widthPx),
    };
  });
}

/** The scale a model is drawn at to stand as large as it may inside its box, keeping its shape. */
function uniformScale(model: TableWorldModel, loaded: Pick<ModelMeasure, 'size'>): Matrix4 {
  const across = Math.max(loaded.size.x, loaded.size.z, 1e-6);
  const tall = Math.max(loaded.size.y, 1e-6);
  const fitted = Math.min(
    Math.max(1, model.footprintPx) / across,
    model.heightPx > 0 ? model.heightPx / tall : Infinity
  );
  const scale = fitted * model.model.scale;
  return new Matrix4().makeScale(scale, scale, scale);
}
