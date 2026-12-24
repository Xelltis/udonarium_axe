import { clamp } from '@axe/core/util/clamp';
import { hexChannels } from '@axe/core/util/hex-color';

/** What is drawn for the light and for the dark colour of an effect where one is not written in hex: the usual fire. */
const FIRE_LIGHT: readonly number[] = [255, 210, 127];
const FIRE_DARK: readonly number[] = [255, 90, 51];
const BLACK: readonly number[] = [0, 0, 0];
const GREY: readonly number[] = [128, 128, 128];
const WHITE: readonly number[] = [255, 255, 255];
/** How far up a ramp each of the colours it is laid between stands. */
const STOPS_AT: readonly number[] = [0, 0.22, 0.6, 0.82, 1];
/** Every channel from 0 to 255 as two hex digits. */
const HEX_PAIRS: readonly string[] = Array.from({ length: 256 }, (_unused, channel) =>
  channel.toString(16).padStart(2, '0')
);

/**
 * The steps of colour an effect is drawn in, from its deepest shadow to white: the dark colour taken
 * deeper, the dark colour, the steps between the two, the light colour, the light colour taken
 * lighter, and white. Hard steps rather than a smooth blend: the hottest heart is white, the middles
 * are tinted, and the deep colour is kept for shadow.
 */
export function rampOf(light: string, dark: string, steps = 7): string[] {
  const top = channelsOf(light, FIRE_LIGHT);
  const bottom = channelsOf(dark, FIRE_DARK);
  const deepest = [bottom[0] * 0.35, bottom[1] * 0.35, bottom[2] * 0.35];
  const lighter = [top[0] + (255 - top[0]) * 0.55, top[1] + (255 - top[1]) * 0.55, top[2] + (255 - top[2]) * 0.55];
  const stops = [deepest, bottom, top, lighter, WHITE];
  const ramp: string[] = [];
  let upper = 1;
  for (let index = 0; index < steps; index++) {
    const share = steps < 2 ? 1 : index / (steps - 1);
    while (upper < STOPS_AT.length - 1 && STOPS_AT[upper] < share) upper++;
    const from = STOPS_AT[upper - 1];
    ramp.push(between(stops[upper - 1], stops[upper], (share - from) / (STOPS_AT[upper] - from)));
  }
  return ramp;
}

/**
 * The steps of colour a fire is drawn in. Between a red and a pale yellow the steps of {@link rampOf}
 * pass through salmon and peach, which is no colour of fire; for an effect of the colour of flame its
 * two middle steps are taken instead through a full orange and a golden yellow, the blue kept out of
 * them. An effect of any other colour is drawn in the steps it always is.
 */
export function flameRampOf(light: string, dark: string): string[] {
  const ramp = rampOf(light, dark, 7);
  if (!isFlame(dark)) return ramp;
  const top = channelsOf(light, FIRE_LIGHT);
  const bottom = channelsOf(dark, FIRE_DARK);
  const burning = (share: number, blue: number): string =>
    hexOf(
      bottom[0] + (top[0] - bottom[0]) * share,
      bottom[1] + (top[1] - bottom[1]) * share,
      bottom[2] + (top[2] - bottom[2]) * blue
    );
  ramp[2] = burning(0.42, -0.02);
  ramp[3] = burning(0.8, 0.1);
  return ramp;
}

/** The step of a ramp at a share of the way up it, from its deepest at 0 to white at 1. */
export function stepOf(ramp: readonly string[], share: number): string {
  const index = Math.round(clamp(share, 0, 1) * (ramp.length - 1));
  return ramp[index];
}

/** A colour taken towards another by a share. */
export function mixColor(from: string, to: string, share: number): string {
  return between(channelsOf(from, BLACK), channelsOf(to, BLACK), clamp(share, 0, 1));
}

function channelsOf(color: string, fallback: readonly number[]): readonly number[] {
  return hexChannels(color) ?? fallback;
}

/** The colour a share of the way from one set of channels to another. */
function between(from: readonly number[], to: readonly number[], share: number): string {
  return hexOf(
    from[0] + (to[0] - from[0]) * share,
    from[1] + (to[1] - from[1]) * share,
    from[2] + (to[2] - from[2]) * share
  );
}

function hexOf(red: number, green: number, blue: number): string {
  return `#${pairOf(red)}${pairOf(green)}${pairOf(blue)}`;
}

function pairOf(channel: number): string {
  return HEX_PAIRS[Math.round(clamp(channel, 0, 255))];
}

/**
 * Whether a colour is the colour of fire: red, orange or yellow, and coloured enough to tell; a
 * look of an element is drawn as fire, smoke and all, only for one.
 */
export function isFiery(color: string): boolean {
  const [red, green, blue] = channelsOf(color, GREY);
  const r = red / 255;
  const g = green / 255;
  const b = blue / 255;
  const high = Math.max(r, g, b);
  const low = Math.min(r, g, b);
  if (high - low < 0.25) return false;
  const span = high - low;
  const hue = high === r ? ((g - b) / span + 6) % 6 : high === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return hue * 60 < 60 || hue * 60 > 330;
}

/**
 * Whether a colour is the colour of flame: red or orange, and coloured enough to tell. What goes off
 * in it burns, and cools to soot and smoke; what goes off in gold or in any other colour is light or
 * force, and leaves a haze of its own colour.
 */
export function isFlame(color: string): boolean {
  const [red, green, blue] = channelsOf(color, GREY);
  const r = red / 255;
  const g = green / 255;
  const b = blue / 255;
  const high = Math.max(r, g, b);
  const span = high - Math.min(r, g, b);
  if (span < 0.25 || high !== r) return false;
  const hue = (((g - b) / span + 6) % 6) * 60;
  return hue <= 32 || hue > 330;
}
