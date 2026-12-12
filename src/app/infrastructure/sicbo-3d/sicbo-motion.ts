import type { MinigamePhase } from '@axe/domain/minigame/minigame-table';
import type { SicboSpot } from '@axe/domain/sicbo/sicbo-rules';
import {
  along,
  clamp01,
  easeIn,
  easeInOut,
  easeOut,
  fitView,
  hopAt,
  joltAt,
  lerp,
  type MinigamePose,
  type MinigameRegion,
  type MinigameView,
  poseBetween,
  splashAfter,
  stampDropAt,
  viewBetween,
} from '@axe/infrastructure/minigame-3d/minigame-motion';
import { pointOnCloth } from '@axe/infrastructure/sicbo-3d/sicbo-layout';
import type { SicboCueKind } from '@axe/infrastructure/sicbo-3d/sicbo-scene-port';

/**
 * Where things stand on the sic bo table and how they move, in the table's own units: the cloth's top
 * at y = 0, the layout on the seats' half (+z), the dish the dice lie in on the dealer's (-z). The
 * cover and the dice stand where they are against the dish's middle, so that they go with it as it is
 * shaken. Times are in milliseconds from the start of what is played.
 */

/** How large a die is drawn, edge to edge. */
export const DIE_SIZE = 0.24;
/** How large a chip is drawn against its model, smaller than chō-han's for the layout's spots. */
export const CHIP_SCALE = 0.56;
/** Where the dish stands on the cloth. */
export const DISH_AT = { x: 0, z: -0.78 } as const;

/** How long the cover is shaken, from the dice tossed up to the dish still on the cloth. */
export const SHAKE_MS = 1500;
/** When the dish and its cover come down on the cloth, and how long what that sets off lasts. */
export const SLAM_AT = 1180;
export const IMPACT_MS = 420;
/** How long the cover is lifted off the throw, from the grip to the bets settled. */
export const REVEAL_MS = 2900;
/** When each die lights, one after another, once the cover is off. */
export const DIE_LIGHT_AT = [820, 1020, 1220] as const;
/** When the stamp of big, small or the triple drops, the won spots light and the bets go to who won them. */
export const STAMP_AT = 1500;
export const GLOW_AT = 1900;
export const SETTLE_AT = 2300;
const SETTLE_MS = 520;
/** How long a bet slides from the seats' edge of the cloth to its stack. */
export const SLIDE_MS = 480;

const TOSS_END = 320;
const COVER_DOWN_AT = 420;
const LIFT_END = 600;
const SHAKE_END = 1100;
const GRIP_END = 180;
const UP_END = 650;
const ASIDE_END = 1100;
const BACK_START = 1700;
const BACK_END = 2300;

/** When each moment a sound goes with comes in the shake and in the reveal, in milliseconds from its start. */
export const SHAKE_CUES: readonly { readonly kind: SicboCueKind; readonly at: number }[] = [
  { kind: 'toss', at: 0 },
  { kind: 'rattle', at: LIFT_END },
  { kind: 'slam', at: SLAM_AT },
];
export const REVEAL_CUES: readonly { readonly kind: SicboCueKind; readonly at: number }[] = [
  { kind: 'lift', at: GRIP_END },
  { kind: 'stamp', at: STAMP_AT },
  { kind: 'glow', at: GLOW_AT },
  { kind: 'settle', at: SETTLE_AT },
];
/** The moment a triple is told, as its stamp drops. */
export const TRIPLE_AT = STAMP_AT;

/** The view from the seats over the whole cloth, the layout below and the dish beyond it. */
export const PANEL_VIEW: MinigameView = { at: [0, 4.35, 3.85], look: [0, 0, -0.02], fov: 37 };
/** The view close over the dish as the cover comes off, the dish left of the middle to leave the stamp room. */
export const NEAR_VIEW: MinigameView = { at: [0.45, 2.05, 1.35], look: [0.45, 0.3, -0.75], fov: 34 };
/** The view as the dish is shaken, looking up at it held high. */
export const SHAKE_VIEW: MinigameView = { at: [0, 3.2, 3.9], look: [0, 0.75, -0.5], fov: 33 };
/** The view of the scene floated over the play table, standing back far enough for the whole table to show. */
export const OVERLAY_VIEW: MinigameView = { at: [0, 4.4, 3.6], look: [0, 0.1, 0.05], fov: 34 };
/** The stretch of the cloth the layout and the dish take, which the scene fills its canvas with when enlarged. */
export const BOARD_REGION: MinigameRegion = { x0: -2.1, x1: 2.1, z0: -1.25, z1: 1.34 };

/** The view looking steeply down on the layout and the dish, filling a canvas of an aspect with them. */
export function boardView(aspect: number): MinigameView {
  return fitView(BOARD_REGION, aspect, 70, 34);
}

/** Where each die lies in the dish, against its middle, and how it is turned about the upright. */
export const DICE_IN_DISH: readonly (readonly [number, number, number])[] = [
  [-0.25, 0.1, 0.35],
  [0.23, 0.13, -0.25],
  [0.0, -0.2, 0.12],
];
/** Where the bets that lost are drawn to, before the dealer past the stamp. */
export const DEALER_PILE = { x: 1.7, z: -1.02 } as const;
/** Where the stamp hangs beside the dish once the throw is shown, clear of the dice in either view. */
export const STAMP_POINT = { x: 1.08, y: 0.66, z: -0.85 } as const;

const REST: MinigamePose = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };
/** The dish and its cover held high to be shaken, against where the dish stands. */
const HELD: MinigamePose = { x: 0, y: 0.95, z: 0.16, rx: 0.18, ry: 0, rz: 0 };

/** The cover upright on the cloth beside the dish while no round is open; against the dish's middle. */
export const COVER_RESTING: MinigamePose = { x: 1.15, y: 0, z: -0.17, rx: 0, ry: 0, rz: 0 };
/** The cover laid aside on the other side once the throw is shown. */
export const COVER_ASIDE: MinigamePose = { x: -1.25, y: 0, z: -0.14, rx: 0, ry: 0, rz: 0 };
/** The cover lifted off the throw, tipped towards the seats and away. */
const COVER_LIFTED: MinigamePose = { x: -0.62, y: 0.78, z: -0.27, rx: 0.75, ry: 0, rz: 1.05 };

/** The cover down on the dish over the dice, `floor` the height the dice lie at in it. */
export function coverOnDish(floor: number): MinigamePose {
  return { ...REST, y: floor };
}

/** Where the dish stands at a moment of the shake, against where it stands still: lifted, shaken thrice, slammed. */
export function dishInShake(t: number): MinigamePose {
  if (t < COVER_DOWN_AT) return REST;
  if (t < LIFT_END) return poseBetween(REST, HELD, easeInOut(along(t, COVER_DOWN_AT, LIFT_END)));
  if (t < SHAKE_END) {
    const wave = Math.sin(along(t, LIFT_END, SHAKE_END) * Math.PI * 6);
    return { ...HELD, x: 0.32 * wave, y: HELD.y + 0.08 * Math.abs(wave), rz: -0.32 * wave };
  }
  if (t < SLAM_AT) return poseBetween(HELD, REST, easeIn(along(t, SHAKE_END, SLAM_AT)));
  const s = (t - SLAM_AT) / 1000;
  return { ...REST, y: 0.03 * Math.exp(-12 * s) * Math.abs(Math.sin(22 * s)) };
}

/**
 * Where the cover is at a moment of the shake, against the dish: swung over from beside it as the dice
 * are tossed up, and brought down on the dish, then going with it.
 */
export function coverInShake(t: number, floor: number): MinigamePose {
  const above: MinigamePose = { ...REST, y: 0.75 };
  if (t < TOSS_END) {
    const u = easeInOut(along(t, 0, TOSS_END));
    const pose = poseBetween(COVER_RESTING, above, u);
    return { ...pose, y: pose.y + Math.sin(u * Math.PI) * 0.35 };
  }
  if (t < COVER_DOWN_AT) return poseBetween(above, coverOnDish(floor), easeIn(along(t, TOSS_END, COVER_DOWN_AT)));
  return coverOnDish(floor);
}

/** Where a die is at a moment of the shake, tossed up from where it lay in the dish, or null once covered. */
export function dieInShake(t: number, index: number, floor: number): { x: number; y: number; z: number } | null {
  if (t >= COVER_DOWN_AT) return null;
  const [x, z] = DICE_IN_DISH[index] ?? DICE_IN_DISH[0];
  const u = clamp01(t / COVER_DOWN_AT);
  return { x, y: floor + DIE_SIZE / 2 + Math.sin(u * Math.PI) * (0.5 + index * 0.08), z };
}

/** How far through the slam's aftermath a moment is, 0 to 1, or null outside it. */
export function impactAt(t: number): number | null {
  if (t < SLAM_AT || t > SLAM_AT + IMPACT_MS) return null;
  return (t - SLAM_AT) / IMPACT_MS;
}

/** How far the camera is jolted at a moment of the shake, sideways and upright. */
export function cameraJolt(t: number): { readonly dx: number; readonly dy: number } {
  return joltAt(impactAt(t));
}

/** How far a stack hops when the dish comes down, at a moment of the shake. */
export function stackHop(t: number): number {
  return hopAt(impactAt(t));
}

/** Where the cover is a moment into the reveal: gripped, lifted and tipped to the seats, flown aside. */
export function coverInReveal(t: number, floor: number): MinigamePose {
  if (t < GRIP_END) return coverOnDish(floor);
  if (t < UP_END) return poseBetween(coverOnDish(floor), COVER_LIFTED, easeOut(along(t, GRIP_END, UP_END)));
  if (t < ASIDE_END) return poseBetween(COVER_LIFTED, COVER_ASIDE, easeInOut(along(t, UP_END, ASIDE_END)));
  return COVER_ASIDE;
}

/** Where the cover stands while nothing is played, as the round stands. */
export function coverStill(phase: MinigamePhase, floor: number): MinigamePose {
  if (phase === 'open') return coverOnDish(floor);
  return phase === 'shown' ? COVER_ASIDE : COVER_RESTING;
}

/**
 * The view a moment into the shake, drawing back from the throw shown before and up to the dish held
 * high, then down to the view the scene rests in.
 */
export function viewInShake(t: number, from: MinigameView, rest: MinigameView = PANEL_VIEW): MinigameView {
  if (t < LIFT_END) return viewBetween(from, SHAKE_VIEW, easeInOut(along(t, 0, LIFT_END)));
  return viewBetween(SHAKE_VIEW, rest, easeInOut(along(t, SHAKE_END, SLAM_AT + 200)));
}

/** The view a moment into the reveal: closing in on the dish, then back to the view the scene rests in as the layout lights. */
export function viewInReveal(t: number, rest: MinigameView = PANEL_VIEW): MinigameView {
  if (t < BACK_START) return viewBetween(rest, NEAR_VIEW, easeInOut(along(t, 300, 900)));
  return viewBetween(NEAR_VIEW, rest, easeInOut(along(t, BACK_START, BACK_END)));
}

/** How bright a die's light stays once it has flashed. */
const KEPT_LIGHT = 0.35;

/**
 * How bright a die's light is at a moment of the reveal, 0 to 1: dark before it lights, a flash as it
 * does, fading to a glow it keeps; the kept glow where nothing is played.
 */
export function dieLightAt(t: number | null, index: number): number {
  if (t === null) return KEPT_LIGHT;
  const at = DIE_LIGHT_AT[index] ?? DIE_LIGHT_AT[0];
  if (t < at) return 0;
  return lerp(1, KEPT_LIGHT, clamp01((t - at) / 300));
}

/** How the stamp drops at a moment of the reveal: its size against its own, and how solid; null before. */
export function stampAt(t: number): { readonly scale: number; readonly opacity: number } | null {
  return stampDropAt(t, STAMP_AT);
}

/** How far the ink thrown by the stamp has spread at a moment of the reveal, 0 to 1; null before. */
export function splashAt(t: number): number | null {
  return splashAfter(t, STAMP_AT);
}

/** How brightly the won spots are lit at a moment of the reveal, 0 to 1. */
export function glowAt(t: number): number {
  return easeOut(along(t, GLOW_AT, GLOW_AT + 300));
}

/** How tall the light standing on a won spot has risen at a moment of the reveal, 0 to 1. */
export function pillarAt(t: number): number {
  return easeOut(along(t, GLOW_AT, GLOW_AT + 400));
}

/**
 * How far the golden rings a triple sends out from the dish have spread at a moment of the reveal, 0 to
 * 1, and how strong the golden flash over the whole view is; null outside them.
 */
export function tripleAt(t: number): { readonly spread: number; readonly flash: number } | null {
  if (t < TRIPLE_AT || t > TRIPLE_AT + 900) return null;
  const u = (t - TRIPLE_AT) / 900;
  return { spread: easeOut(u), flash: Math.max(0, 1 - u * 3) * 0.55 };
}

/** How far the bets have gone to who won them at a moment of the reveal, 0 to 1. */
export function settleAt(t: number): number {
  return easeInOut(along(t, SETTLE_AT, SETTLE_AT + SETTLE_MS));
}

/** The shares across and down a spot that its stacks stand at, in the order they were put down. */
const STACK_PLACES: readonly (readonly [number, number])[] = [
  [0.5, 0.58],
  [0.27, 0.58],
  [0.73, 0.58],
  [0.38, 0.32],
  [0.62, 0.32],
];

/** Where the stacks on a spot stand, in the order they were put down, five to a spot and then over again. */
export function stackSpot(spot: SicboSpot, index: number): { readonly x: number; readonly z: number } {
  const [across, down] = STACK_PLACES[index % STACK_PLACES.length];
  const point = pointOnCloth(spot, across, down);
  const round = Math.floor(index / STACK_PLACES.length);
  return { x: point.x + round * 0.03, z: point.z + round * 0.03 };
}

/** Where a bet is a moment into its slide from the seats' edge of the cloth to its stack. */
export function stakeSliding(
  t: number,
  spot: { readonly x: number; readonly z: number }
): { x: number; y: number; z: number } {
  const u = easeOut(t / SLIDE_MS);
  return { x: spot.x, y: 0.18 * Math.sin(Math.PI * clamp01(t / SLIDE_MS)), z: lerp(1.9, spot.z, u) };
}
