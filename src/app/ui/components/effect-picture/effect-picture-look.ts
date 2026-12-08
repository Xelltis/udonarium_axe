import {
  type PictureEffect,
  pictureEffectAt,
  pictureEffectFamilyOf,
  pictureEffectPeriodMs,
  pictureEffectRgb,
  type PictureEffectSample,
  pictureOpacity,
  type PictureRgb,
} from '@axe/domain/character/picture-effect';

/**
 * How the page writes what the effects on a picture do to it, from the samples `pictureEffectAt`
 * gives: the still look as styles, and each effect that moves as keyframes over one of its rounds,
 * for the browser to play. The picture's own colours are changed by its filter and by a layer of
 * colour laid over it, cut to its shape; the rest is done to the picture as a whole, which turns and
 * grows about its foot.
 */

/** How often a moving effect is looked at to make its keyframes: as often as a screen draws. */
const FRAME_MS = 1000 / 60;
/** The fewest keyframes a moving effect is given, so that a short round still turns smoothly. */
const FEWEST_FRAMES = 12;

/** The part of the picture a moving effect moves: the picture as a whole, or the colour laid over it. */
export type PictureTrackPart = 'figure' | 'tint';

/** One effect that moves, as the page plays it: what it moves, and its keyframes over one round. */
export interface PictureTrack {
  readonly part: PictureTrackPart;
  /** How long a round takes, in milliseconds. */
  readonly periodMs: number;
  readonly frames: readonly Keyframe[];
}

/** What the effects look like where nothing may move: each holds its still look. */
export function stillPicture(effects: readonly PictureEffect[]): PictureEffectSample {
  return pictureEffectAt(effects, 0, { still: true });
}

/** A colour as the page writes it, at the opacity given. */
export function rgbCss(rgb: PictureRgb, alpha = 1): string {
  const [red, green, blue] = rgb.map((channel) => Math.round(channel * 255));
  return alpha < 1 ? `rgb(${red} ${green} ${blue} / ${short(alpha)})` : `rgb(${red} ${green} ${blue})`;
}

/**
 * How a sample moves the picture, as a transform about its foot: moved by parts of its own width and
 * height, turned, then grown. Empty where it does not move it.
 */
export function pictureTransform(sample: PictureEffectSample): string {
  if (sample.dx === 0 && sample.dy === 0 && sample.turn === 0 && sample.scale === 1) return '';
  return movedBy(sample);
}

/**
 * The glow round the picture's outline, as the filter that draws it, `sidePx` being the picture's
 * shorter side; empty where it does not glow, or its size is not known yet.
 */
export function glowFilter(sample: PictureEffectSample, sidePx: number): string {
  if (sample.glow <= 0 || sidePx <= 0) return '';
  const reach = sample.glowWidth * sidePx;
  const colour = rgbCss(sample.glowRgb, sample.glow);
  return `drop-shadow(0 0 ${short(reach / 2)}px ${colour}) drop-shadow(0 0 ${short(reach)}px ${colour})`;
}

/**
 * The glow as a ring inside the frame a picture is cut to, as an icon is, its width a part of the
 * frame's shorter side; empty where it does not glow. The frame is to be a size container.
 */
export function glowRing(sample: PictureEffectSample): string {
  if (sample.glow <= 0) return '';
  const reach = sample.glowWidth * 100;
  return `inset 0 0 ${short(reach)}cqmin ${short(reach / 4)}cqmin ${rgbCss(sample.glowRgb, sample.glow)}`;
}

/**
 * The colour a sample changes the picture to, as the values of two SVG colour matrices, the first
 * changing it by the sample's matrix and the second mixing it towards the sample's colour, its
 * opacity left as it is: for what cannot be given a layer of colour cut to its shape, as a canvas
 * cannot. Each is held between 0 and 1 by the filter, as `shadePicture` holds it.
 */
export function colourMatrices(sample: PictureEffectSample): readonly [string, string] {
  const m = sample.matrix;
  const keep = 1 - sample.mix;
  const [red, green, blue] = sample.mixRgb.map((channel) => channel * sample.mix);
  return [
    [m[0], m[1], m[2], 0, m[3], m[4], m[5], m[6], 0, m[7], m[8], m[9], m[10], 0, m[11], 0, 0, 0, 1, 0]
      .map(short)
      .join(' '),
    [keep, 0, 0, 0, red, 0, keep, 0, 0, green, 0, 0, keep, 0, blue, 0, 0, 0, 1, 0].map(short).join(' '),
  ];
}

/**
 * The effects that move, each as keyframes over one of its rounds, looked at as often as a screen
 * draws, starting from nought on the clock every screen shares. `sidePx` is the picture's shorter
 * side, which an edge that glows in and out needs to be drawn, and `filterBefore` the filter the
 * picture as a whole wears beneath it. An edge whose size is not known yet is left out.
 */
export function pictureTracks(effects: readonly PictureEffect[], sidePx: number, filterBefore = ''): PictureTrack[] {
  const tracks: PictureTrack[] = [];
  for (const effect of effects) {
    const periodMs = pictureEffectPeriodMs(effect.kind);
    if (periodMs <= 0 || (effect.kind === 'shine' && sidePx <= 0)) continue;
    const steps = Math.max(FEWEST_FRAMES, Math.ceil(periodMs / FRAME_MS));
    const frames: Keyframe[] = [];
    for (let step = 0; step <= steps; step++) {
      frames.push(frameOf(effect, pictureEffectAt(effects, (periodMs * step) / steps), sidePx, filterBefore));
    }
    tracks.push({ part: effect.kind === 'flash' ? 'tint' : 'figure', periodMs, frames });
  }
  return tracks;
}

function frameOf(effect: PictureEffect, sample: PictureEffectSample, sidePx: number, filterBefore: string): Keyframe {
  if (pictureEffectFamilyOf(effect.kind) === 'motion') return { transform: movedBy(sample) };
  switch (effect.kind) {
    case 'blink':
      return { opacity: short(pictureOpacity(sample)) };
    case 'flash':
      return {
        opacity: short(sample.mix),
        backgroundColor: rgbCss(sample.mix > 0 ? sample.mixRgb : pictureEffectRgb(effect)),
      };
    default:
      return { filter: `${filterBefore} ${glowFilter(sample, sidePx)}`.trim() || 'none' };
  }
}

function movedBy(sample: PictureEffectSample): string {
  return `translate(${short(sample.dx * 100)}%, ${short(-sample.dy * 100)}%) rotate(${short(sample.turn)}deg) scale(${short(sample.scale)})`;
}

function short(value: number): number {
  return Math.round(value * 10000) / 10000 || 0;
}
