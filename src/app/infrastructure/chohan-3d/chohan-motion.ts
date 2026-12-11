import type { ChohanDice, ChohanSide } from '@axe/domain/chohan/chohan-rules';
import type { ChohanCueKind } from '@axe/infrastructure/chohan-3d/chohan-scene-port';

/**
 * Where things stand on the chō-han table and how they move, in the table's own units: the cloth's top
 * at y = 0, across x from -2.15 to 2.15 and z from -1.3 to 1.3, the dealer at -z and the seats at +z.
 * Times are in milliseconds from the start of what is played.
 */

/** Where a thing stands and how it is turned about x, then y, then z, in radians. */
export interface ChohanPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rx: number;
  readonly ry: number;
  readonly rz: number;
}

/** Where the camera stands and what it looks at, and how wide it sees, in degrees upright. */
export interface ChohanView {
  readonly at: readonly [number, number, number];
  readonly look: readonly [number, number, number];
  readonly fov: number;
}

/** How large a die is drawn, edge to edge. */
export const DIE_SIZE = 0.34;
/** The cloth's half width and half depth. */
export const CLOTH_HALF = { x: 2.15, z: 1.3 } as const;

/** How long the cup is shaken, from the dice tossed in to the cup still on the cloth. */
export const SHAKE_MS = 1400;
/** When the cup comes down on the cloth, and how long what that sets off lasts. */
export const SLAM_AT = 1080;
export const IMPACT_MS = 420;
/** How long the cup is lifted off the throw, from the grip to the bets settled. */
export const REVEAL_MS = 1900;
/** When the stamp of the side drops, and when the bets go to who won them. */
export const STAMP_AT = 950;
export const SETTLE_AT = 1250;
const SETTLE_MS = 520;
/** How long a bet slides from the seat's edge of the cloth to its stack. */
export const SLIDE_MS = 480;

const TOSS_END = 320;
const FLIP_END = 540;
const SHAKE_END = 1000;
const LIFT_START = 180;
const LIFT_END = 650;
const ASIDE_END = 1150;
const HELD_HIGH = 0.8;

/** When each moment a sound goes with comes in the shake and in the reveal, in milliseconds from its start. */
export const SHAKE_CUES: readonly { readonly kind: ChohanCueKind; readonly at: number }[] = [
  { kind: 'toss', at: 0 },
  { kind: 'rattle', at: FLIP_END },
  { kind: 'slam', at: SLAM_AT },
];
export const REVEAL_CUES: readonly { readonly kind: ChohanCueKind; readonly at: number }[] = [
  { kind: 'lift', at: LIFT_START },
  { kind: 'stamp', at: STAMP_AT },
  { kind: 'settle', at: SETTLE_AT },
];

/** The view from the seats over the whole cloth, and nearer the throw once it is shown. */
export const PANEL_VIEW: ChohanView = { at: [0, 3.55, 4.85], look: [0, 0.45, -0.28], fov: 31 };
export const NEAR_VIEW: ChohanView = { at: [0, 3.25, 4.4], look: [0, 0.38, -0.36], fov: 31 };
/** The view of the scene floated over the play table, standing back far enough for the whole table to show. */
export const OVERLAY_VIEW: ChohanView = { at: [0, 5.0, 6.6], look: [0, 0.3, -0.3], fov: 32 };

/** Where the dice lie once the throw is shown, and where the throw before lies by the upright cup. */
export const DICE_SHOWN: readonly [readonly [number, number], readonly [number, number]] = [
  [-0.22, -0.42],
  [0.24, -0.36],
];
export const DICE_LYING: readonly [readonly [number, number], readonly [number, number]] = [
  [-0.55, -0.85],
  [-0.15, -0.95],
];
/** Where the bets that lost are drawn to, before the dealer, behind the throw. */
export const DEALER_PILE = { x: 0.05, z: -1.05 } as const;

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
function along(t: number, from: number, to: number): number {
  return clamp01((t - from) / (to - from));
}

function between(a: ChohanPose, b: ChohanPose, t: number): ChohanPose {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
    rx: lerp(a.rx, b.rx, t),
    ry: lerp(a.ry, b.ry, t),
    rz: lerp(a.rz, b.rz, t),
  };
}

/** The turn that shows a number on top, then a turn about the upright of the die's own. */
export function dieTurnFor(
  face: number,
  yaw: number
): { readonly face: readonly [number, number, number]; readonly yaw: number } {
  return { face: FACE_UP[face] ?? FACE_UP[1], yaw };
}

/** The cup upright, mouth up, by the dealer while no round is open; `height` is the cup's own. */
export function cupResting(height: number): ChohanPose {
  return { x: 1.3, y: height, z: -0.78, rx: Math.PI, ry: 0, rz: 0 };
}

/** The cup down over the dice while the round is open. */
export const CUP_DOWN: ChohanPose = { x: 0, y: 0, z: -0.4, rx: 0, ry: 0, rz: 0 };

/**
 * The cup lying on its side at the back of the even side once the throw is shown, its mouth turned to
 * the throw and a little to the seats; `radius` is its mouth's.
 */
export function cupAside(radius: number): ChohanPose {
  return { x: -1.3, y: radius, z: -0.6, rx: 0, ry: -0.5, rz: Math.PI / 2 };
}

/** The cup lifted and tipped towards the seats, showing it empty, on its way off the throw. */
const CUP_LIFTED: ChohanPose = { x: -0.55, y: 1.0, z: -0.25, rx: -1.05, ry: 0, rz: -0.15 };

/** Where the cup is a moment into the shake: tossed into, flipped over, shaken twice, slammed down. */
export function cupInShake(t: number, height: number): ChohanPose {
  const rest = cupResting(height);
  if (t < TOSS_END) return rest;
  const high: ChohanPose = { x: 0, y: HELD_HIGH, z: -0.25, rx: 0, ry: 0, rz: 0 };
  if (t < FLIP_END) return between(rest, high, easeInOut(along(t, TOSS_END, FLIP_END)));
  if (t < SHAKE_END) {
    const u = along(t, FLIP_END, SHAKE_END);
    const wave = Math.sin(u * Math.PI * 4);
    return { ...high, x: 0.34 * wave, y: HELD_HIGH + 0.1 * Math.abs(wave), rz: -0.2 * wave };
  }
  if (t < SLAM_AT) {
    const u = easeIn(along(t, SHAKE_END, SLAM_AT));
    return between(high, CUP_DOWN, u);
  }
  const s = (t - SLAM_AT) / 1000;
  return { ...CUP_DOWN, y: 0.035 * Math.exp(-12 * s) * Math.abs(Math.sin(22 * s)) };
}

/** Where a die is a moment into the shake, tossed from where it lay into the cup, or null once in it. */
export function dieInShake(t: number, index: 0 | 1, height: number): { x: number; y: number; z: number } | null {
  if (t >= TOSS_END) return null;
  const [x0, z0] = DICE_LYING[index];
  const rest = cupResting(height);
  const u = easeOut(along(t, 0, TOSS_END));
  return {
    x: lerp(x0, rest.x, u),
    y: DIE_SIZE / 2 + lerp(0, height, u) + Math.sin(u * Math.PI) * 0.7,
    z: lerp(z0, rest.z, u),
  };
}

/** How far through the slam's aftermath a moment is, 0 to 1, or null outside it. */
export function impactAt(t: number): number | null {
  if (t < SLAM_AT || t > SLAM_AT + IMPACT_MS) return null;
  return (t - SLAM_AT) / IMPACT_MS;
}

/** How far the camera is jolted at a moment of the shake, sideways and upright. */
export function cameraJolt(t: number): { readonly dx: number; readonly dy: number } {
  const u = impactAt(t);
  if (u === null) return { dx: 0, dy: 0 };
  const fade = (1 - u) ** 2;
  return { dx: 0.05 * fade * Math.sin(u * Math.PI * 9), dy: 0.07 * fade * Math.sin(u * Math.PI * 7 + 1) };
}

/** How far a stack hops when the cup comes down, at a moment of the shake. */
export function stackHop(t: number): number {
  const u = impactAt(t);
  if (u === null) return 0;
  return 0.05 * (1 - u) ** 2 * Math.abs(Math.sin(u * Math.PI * 4));
}

/** Where the cup is a moment into the reveal: gripped, lifted and tipped to the seats, laid aside. */
export function cupInReveal(t: number, radius: number): ChohanPose {
  if (t < LIFT_START) return CUP_DOWN;
  if (t < LIFT_END) return between(CUP_DOWN, CUP_LIFTED, easeOut(along(t, LIFT_START, LIFT_END)));
  if (t < ASIDE_END) return between(CUP_LIFTED, cupAside(radius), easeInOut(along(t, LIFT_END, ASIDE_END)));
  return cupAside(radius);
}

/** The view a moment into the reveal, closing in on the throw. */
export function viewInReveal(t: number): ChohanView {
  return viewBetween(PANEL_VIEW, NEAR_VIEW, easeInOut(along(t, 300, 900)));
}

/** The view a moment into the shake, drawing back from the throw shown before. */
export function viewInShake(t: number, from: ChohanView): ChohanView {
  return viewBetween(from, PANEL_VIEW, easeInOut(along(t, 0, FLIP_END)));
}

export function viewBetween(a: ChohanView, b: ChohanView, t: number): ChohanView {
  return {
    at: [lerp(a.at[0], b.at[0], t), lerp(a.at[1], b.at[1], t), lerp(a.at[2], b.at[2], t)],
    look: [lerp(a.look[0], b.look[0], t), lerp(a.look[1], b.look[1], t), lerp(a.look[2], b.look[2], t)],
    fov: lerp(a.fov, b.fov, t),
  };
}

/** How the stamp drops at a moment of the reveal: its size against its own, and how solid; null before. */
export function stampAt(t: number): { readonly scale: number; readonly opacity: number } | null {
  if (t < STAMP_AT) return null;
  const s = (t - STAMP_AT) / 1000;
  const drop = clamp01(s / 0.16);
  const bounce = s > 0.16 ? 0.08 * Math.exp(-14 * (s - 0.16)) * Math.sin((s - 0.16) * 40) : 0;
  return { scale: lerp(2.4, 1, easeIn(drop)) + bounce, opacity: clamp01(s / 0.08) };
}

/** How far the ink thrown by the stamp has spread at a moment of the reveal, 0 to 1; null before. */
export function splashAt(t: number): number | null {
  if (t < STAMP_AT + 140) return null;
  return easeOut((t - STAMP_AT - 140) / 260);
}

/** How far the bets have gone to who won them at a moment of the reveal, 0 to 1. */
export function settleAt(t: number): number {
  return easeInOut(along(t, SETTLE_AT, SETTLE_AT + SETTLE_MS));
}

/** How many chips stand in the stack of a bet, more for a larger one, never past a dozen. */
export function chipsFor(amount: number): number {
  return Math.min(12, Math.max(1, 1 + Math.floor(Math.log10(Math.max(1, amount)) * 2.2)));
}

/** Where the stacks of a side's bets stand, in the order they were put down, nine to a side and then over again. */
export function stakeSpot(side: ChohanSide, index: number): { readonly x: number; readonly z: number } {
  const slot = index % 9;
  const round = Math.floor(index / 9);
  const column = [-0.42, 0, 0.42][slot % 3];
  const row = [0, 0.38, -0.38][Math.floor(slot / 3)];
  const centre = side === 'cho' ? -1.3 : 1.3;
  return { x: centre + column + round * 0.12, z: 0.5 + row + round * 0.1 };
}

/** Where a bet is a moment into its slide from the seats' edge of the cloth to its stack. */
export function stakeSliding(
  t: number,
  spot: { readonly x: number; readonly z: number }
): { x: number; y: number; z: number } {
  const u = easeOut(t / SLIDE_MS);
  return { x: spot.x, y: 0.18 * Math.sin(Math.PI * clamp01(t / SLIDE_MS)), z: lerp(CLOTH_HALF.z + 0.6, spot.z, u) };
}

/** The faces the throw shows, the throw before while none is, or none. */
export function diceToLay(
  phase: 'idle' | 'open' | 'shown',
  dice: ChohanDice | null,
  lastDice: ChohanDice | null
): ChohanDice | null {
  if (phase === 'shown') return dice;
  return phase === 'idle' ? lastDice : null;
}
