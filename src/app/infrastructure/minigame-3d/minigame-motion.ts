/**
 * How things move on a minigame's table, whatever the game: where a thing stands and how it is
 * turned, where the camera stands, the easings the games' moves are drawn with, and the turn that
 * brings each number of a die up. In the table's own units, the cloth's top at y = 0; times in
 * milliseconds.
 */

/** Where a thing stands and how it is turned about x, then y, then z, in radians. */
export interface MinigamePose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rx: number;
  readonly ry: number;
  readonly rz: number;
}

/** Where the camera stands and what it looks at, and how wide it sees, in degrees upright. */
export interface MinigameView {
  readonly at: readonly [number, number, number];
  readonly look: readonly [number, number, number];
  readonly fov: number;
}

/** A stretch of the cloth's top, from x0 to x1 across and from z0 at the dealer's side to z1 at the seats'. */
export interface MinigameRegion {
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
}

/** How much of the canvas a fitted stretch may reach to, from its middle, leaving the rest as a margin. */
const FIT_REACH = 0.97;

/**
 * The view that fits a stretch of the cloth into a canvas of an aspect (its width against its height),
 * looked down on from the seats' side at an elevation through an upright angle of view, both in degrees:
 * the camera over the stretch's middle, as near as it may stand with every corner of the stretch in
 * sight, so that the stretch fills the canvas across or upright, whichever it meets first.
 */
export function fitView(region: MinigameRegion, aspect: number, elevation: number, fov: number): MinigameView {
  const middle = { x: (region.x0 + region.x1) / 2, z: (region.z0 + region.z1) / 2 };
  const rise = (elevation * Math.PI) / 180;
  const up = Math.sin(rise);
  const back = Math.cos(rise);
  const half = Math.tan((fov * Math.PI) / 360);
  const corners = [
    [region.x0, region.z0],
    [region.x1, region.z0],
    [region.x0, region.z1],
    [region.x1, region.z1],
  ] as const;
  const inSight = (distance: number): boolean =>
    corners.every(([x, z]) => {
      const dx = x - middle.x;
      const dy = -distance * up;
      const dz = z - (middle.z + distance * back);
      const depth = -dy * up - dz * back;
      if (depth <= 0) return false;
      const across = dx / (depth * half * aspect);
      const upright = (dy * back - dz * up) / (depth * half);
      return Math.abs(across) <= FIT_REACH && Math.abs(upright) <= FIT_REACH;
    });
  let near = 0.1;
  let far = 60;
  for (let i = 0; i < 40; i++) {
    const distance = (near + far) / 2;
    if (inSight(distance)) far = distance;
    else near = distance;
  }
  return {
    at: [middle.x, far * up, middle.z + far * back],
    look: [middle.x, 0, middle.z],
    fov,
  };
}

/** The turn that brings each number of a die up, the die made with 1 up, 2 towards +z and 3 towards +x. */
const FACE_UP: Readonly<Record<number, readonly [number, number, number]>> = {
  1: [0, 0, 0],
  2: [-Math.PI / 2, 0, 0],
  3: [0, 0, Math.PI / 2],
  4: [0, 0, -Math.PI / 2],
  5: [Math.PI / 2, 0, 0],
  6: [Math.PI, 0, 0],
};

export function clamp01(t: number): number {
  return Math.min(1, Math.max(0, t));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function easeOut(t: number): number {
  return 1 - (1 - clamp01(t)) ** 3;
}

export function easeIn(t: number): number {
  return clamp01(t) ** 3;
}

export function easeInOut(t: number): number {
  const u = clamp01(t);
  return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
}

/** How far along a stretch of time a moment is, 0 before it and 1 after. */
export function along(t: number, from: number, to: number): number {
  return clamp01((t - from) / (to - from));
}

/** The pose a share of the way from one to another. */
export function poseBetween(a: MinigamePose, b: MinigamePose, t: number): MinigamePose {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
    rx: lerp(a.rx, b.rx, t),
    ry: lerp(a.ry, b.ry, t),
    rz: lerp(a.rz, b.rz, t),
  };
}

/** The view a share of the way from one to another. */
export function viewBetween(a: MinigameView, b: MinigameView, t: number): MinigameView {
  return {
    at: [lerp(a.at[0], b.at[0], t), lerp(a.at[1], b.at[1], t), lerp(a.at[2], b.at[2], t)],
    look: [lerp(a.look[0], b.look[0], t), lerp(a.look[1], b.look[1], t), lerp(a.look[2], b.look[2], t)],
    fov: lerp(a.fov, b.fov, t),
  };
}

/** The turn that shows a number on top, then a turn about the upright of the die's own. */
export function dieTurnFor(
  face: number,
  yaw: number
): { readonly face: readonly [number, number, number]; readonly yaw: number } {
  return { face: FACE_UP[face] ?? FACE_UP[1], yaw };
}

/**
 * How a stamp dropped at a moment lands a while after: its size against its own, coming down from
 * large with a little bounce, and how solid; null before it drops.
 */
export function stampDropAt(t: number, at: number): { readonly scale: number; readonly opacity: number } | null {
  if (t < at) return null;
  const s = (t - at) / 1000;
  const drop = clamp01(s / 0.16);
  const bounce = s > 0.16 ? 0.08 * Math.exp(-14 * (s - 0.16)) * Math.sin((s - 0.16) * 40) : 0;
  return { scale: lerp(2.4, 1, easeIn(drop)) + bounce, opacity: clamp01(s / 0.08) };
}

/** How far the ink thrown by a stamp dropped at a moment has spread a while after, 0 to 1; null before. */
export function splashAfter(t: number, at: number): number | null {
  if (t < at + 140) return null;
  return easeOut((t - at - 140) / 260);
}

/** How many chips stand in the stack of a bet, more for a larger one, never past a dozen. */
export function chipsFor(amount: number): number {
  return Math.min(12, Math.max(1, 1 + Math.floor(Math.log10(Math.max(1, amount)) * 2.2)));
}

/** A small number of its own drawn from a round's name, for the dice of the round to lie turned alike everywhere. */
export function turnOf(round: string, index: number): number {
  let hash = 7 + index * 31;
  for (const c of round) hash = (hash * 33 + c.charCodeAt(0)) % 100003;
  return ((hash % 1000) / 1000 - 0.5) * 0.9;
}

/** How far the camera is jolted a share of the way through a slam's aftermath, sideways and upright. */
export function joltAt(u: number | null): { readonly dx: number; readonly dy: number } {
  if (u === null) return { dx: 0, dy: 0 };
  const fade = (1 - u) ** 2;
  return { dx: 0.05 * fade * Math.sin(u * Math.PI * 9), dy: 0.07 * fade * Math.sin(u * Math.PI * 7 + 1) };
}

/** How far the stacks on the cloth hop a share of the way through a slam's aftermath. */
export function hopAt(u: number | null): number {
  if (u === null) return 0;
  return 0.05 * (1 - u) ** 2 * Math.abs(Math.sin(u * Math.PI * 4));
}
