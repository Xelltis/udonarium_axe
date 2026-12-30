import { Matrix4, type Object3D, Vector3 } from 'three/webgpu';

/**
 * A flame of a model, painted on its front: the point it burns from, measured from the model's foot, how
 * much it sways, 1 as a small fire does, and how far to the side of the eye it stands off that point,
 * so that it is drawn before or behind what else stands there, in the units the model was made in.
 */
export interface FlamePart {
  readonly at: Vector3;
  readonly sway: number;
  readonly near: number;
}

/** A flame as one copy of its model draws it: all that stays as it is while it sways and the eye goes round it. */
export interface FlamePlacement {
  /** Which of its model's parts it is. */
  readonly part: number;
  /** The point it burns from, in the scene. */
  readonly foot: Vector3;
  /** Its shape about that point, scaled as its model is and facing the way it was made to. */
  readonly shape: Matrix4;
  readonly sway: number;
  /** How far it stands off its foot to the side of the eye, in the scene. */
  readonly near: number;
  /** Where in its swaying it starts, so that two fires side by side do not sway as one. */
  readonly phase: number;
}

/** How high over the floor the eye may look from before a flame leans back to it, in radians. */
const UPRIGHT_BELOW = 0.5;
/** How much of the rest of the way up to the eye a flame leans back: all of it would lay it on the floor for an eye overhead. */
const LEAN = 0.7;

/** How far the top of a flame a unit tall sways aside, and how much it grows and shrinks, for a sway of 1. */
const SWAY_ASIDE = 0.055;
const SWAY_TALL = 0.07;

/** The flame a mesh is drawn as, as its node, or one it hangs from, says in its extras: `{ "flame": [x, y, z], "sway": 1, "near": 0 }`. */
export function flameOf(object: Object3D): FlamePart | null {
  for (let node: Object3D | null = object; node; node = node.parent) {
    const { flame, sway, near } = node.userData as { flame?: unknown; sway?: unknown; near?: unknown };
    if (!Array.isArray(flame) || flame.length !== 3 || !flame.every((value) => Number.isFinite(value))) continue;
    return {
      at: new Vector3(...(flame as [number, number, number])),
      sway: typeof sway === 'number' && Number.isFinite(sway) ? sway : 1,
      near: typeof near === 'number' && Number.isFinite(near) ? near : 0,
    };
  }
  return null;
}

/** A flame of a copy of a model placed in the scene, its shape standing within the model as it was made. */
export function flamePlacementOf(placed: Matrix4, within: Matrix4, flame: FlamePart, part: number): FlamePlacement {
  const { at } = flame;
  const foot = at.clone().applyMatrix4(placed);
  const scale = placed.getMaxScaleOnAxis();
  return {
    part,
    foot,
    shape: new Matrix4()
      .makeScale(scale, scale, scale)
      .multiply(new Matrix4().makeTranslation(-at.x, -at.y, -at.z))
      .multiply(within),
    sway: flame.sway,
    near: flame.near * scale,
    phase: foot.x * 0.037 + foot.z * 0.053 + part * 1.7,
  };
}

/**
 * How a flame is turned to an eye, given where the eye's camera stands: about the upright to face it,
 * and leaning back to one that looks down from high up. Facing south where there is no eye yet.
 */
export function flameTurnTo(camera: Matrix4 | null, into = new Matrix4()): Matrix4 {
  if (!camera) return into.identity();
  const right = new Vector3().setFromMatrixColumn(camera, 0).setY(0);
  if (right.lengthSq() < 1e-9) return into.identity();
  right.normalize();
  const height = Math.asin(Math.min(1, Math.max(-1, new Vector3().setFromMatrixColumn(camera, 2).normalize().y)));
  const up = new Vector3(0, 1, 0);
  into.makeBasis(right, up, new Vector3().crossVectors(right, up));
  return into.multiply(new Matrix4().makeRotationX(-Math.max(0, height - UPRIGHT_BELOW) * LEAN));
}

const SWAYED = new Matrix4();

/**
 * Where a flame is drawn at a moment, in milliseconds, turned as `flameTurnTo` has it: leaning from
 * side to side from its foot and growing and shrinking, worked out from the moment alone, so that it
 * is drawn the same whenever that moment is. Written into the matrix given, where one is.
 */
export function flamePlacedAt(flame: FlamePlacement, turn: Matrix4, timeMs: number, into = new Matrix4()): Matrix4 {
  const beat = (timeMs / 1000) * Math.PI * 2;
  const { phase, sway, foot } = flame;
  const aside = (Math.sin(beat * 0.55 + phase) + 0.5 * Math.sin(beat * 1.35 + phase * 1.7)) * SWAY_ASIDE * sway;
  const tall = 1 + (Math.sin(beat * 0.95 + phase * 0.6) + 0.5 * Math.sin(beat * 2.1 + phase)) * SWAY_TALL * sway;
  const wide = 1 - (tall - 1) * 0.5;
  into.makeTranslation(foot.x, foot.y, foot.z).multiply(turn);
  return into
    .multiply(SWAYED.set(wide, aside, 0, 0, 0, tall, 0, 0, 0, 0, 1, flame.near, 0, 0, 0, 1))
    .multiply(flame.shape);
}
