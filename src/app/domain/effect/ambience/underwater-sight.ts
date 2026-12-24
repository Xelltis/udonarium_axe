import { clamp } from '@axe/core/util/clamp';
import { withAlpha } from '@axe/core/util/hex-color';
import { PERF_AMBIENCE_LAYER, perfCounters } from '@axe/core/util/perf-counters';
import { ambienceDensityOf, ambiencePalette } from '@axe/domain/effect/ambience/ambience-kind';
import {
  clamp01,
  type EffectParticle,
  type EffectParticleLayer,
  seededRandom,
} from '@axe/domain/effect/particles/shared';

/**
 * Water flowing past an eye inside it: how far it has carried what drifts in it so far, and how
 * fast it runs now, across the view to the right and toward the eye, in cells and cells a second.
 */
export interface SkyCurrent {
  readonly carriedAcross: number;
  readonly carriedToward: number;
  readonly across: number;
  readonly toward: number;
}

/** What drifts in the water before an eye under its surface, at one moment, over a view this large. */
export interface UnderwaterSpec {
  /** The colour of the light coming down through the water, as `#rrggbb`. */
  readonly color: string;
  /** How murky the water is, from none to all. At none nothing is made. */
  readonly density: number;
  /** The elapsed time. The wrapping happens inside, so it may be passed as it is. */
  readonly elapsed: number;
  readonly width: number;
  readonly height: number;
  /** The water flowing past the eye, which carries what drifts in it; left out for still water. */
  readonly current?: SkyCurrent | null;
}

const SEED = 7717;
const MAX_PARTICLES = 700;
/** How many particles a megapixel holds at full density. */
const DENSITY_PER_AREA = 150;

/**
 * The bubbles, the motes and the shafts of light before an eye under water, ready to draw across the
 * view. Every one comes from a fixed seed and the elapsed time and wraps at the edges, so a dropped
 * frame does not disturb them.
 */
export function underwaterLayer(spec: UnderwaterSpec): EffectParticleLayer {
  perfCounters.bump(PERF_AMBIENCE_LAYER);
  const width = Math.max(spec.width, 0);
  const height = Math.max(spec.height, 0);
  const layer: EffectParticleLayer = { width, height, originX: 0, originY: 0, particles: [] };
  const current = spec.current ?? null;
  const area = (width * height) / 1_000_000;
  const held = Math.round(DENSITY_PER_AREA * area * ambienceDensityOf(spec.density));
  const count = Math.min(Math.round(held * currentCrowding(current)), MAX_PARTICLES);
  const random = seededRandom(SEED);
  const elapsed = Number.isFinite(spec.elapsed) ? spec.elapsed : 0;
  for (let index = 0; index < count; index++) {
    const particle = drifting(
      { a: random(), b: random(), c: random(), d: random() },
      elapsed,
      width,
      height,
      spec.color,
      current
    );
    if (particle) layer.particles.push(particle);
  }
  return layer;
}

/** The colour of the water before the eye: the depths thicken with the distance, and what light there is comes down from the surface overhead. */
export function underwaterWash(color: string, density: number): string {
  const level = ambienceDensityOf(density);
  if (level <= 0) return '';
  const shade = ambiencePalette('underwater').secondary;
  const deep = (share: number) => withAlpha(shade, round(share * level));
  return (
    `radial-gradient(ellipse 80% 55% at 50% -12%, ${withAlpha(color, round(0.22 * level))}, transparent 70%),` +
    ` linear-gradient(to bottom, ${deep(0.66)} 0%, ${deep(0.46)} 45%, ${deep(0.26)} 100%)`
  );
}

interface Randoms {
  a: number;
  b: number;
  c: number;
  d: number;
}

/**
 * Under water: bubbles rising, motes drifting, and now and then a shaft of light from the surface.
 *
 * Bubbles alone read as a fish tank, and motes alone as dust in a dark room; the shafts swaying
 * slowly are what put a surface overhead.
 */
function drifting(
  r: Randoms,
  elapsed: number,
  width: number,
  height: number,
  color: string,
  current: SkyCurrent | null
): EffectParticle | null {
  if (r.c > 0.93) {
    const size = 40 + r.d * 70;
    return {
      x: r.a * width,
      y: height * (0.15 + r.b * 0.2),
      size,
      angle: 1.38 + 0.07 * Math.sin(elapsed * 0.00025 + r.a * TAU),
      stretch: (height * 0.9) / size,
      color,
      alpha: clamp01((0.035 + 0.04 * r.d) * (0.6 + 0.4 * Math.sin(elapsed * 0.0004 + r.b * TAU))),
      shape: 'streak',
    };
  }
  if (r.c > 0.5) {
    const speed = 0.03 + r.d * 0.05;
    const span = height + 60;
    const carried = current ? current.carriedAcross * width * CARRIED_BUBBLE_SHARE : 0;
    return {
      x: wrap(r.a * width + Math.sin(elapsed * 0.002 + r.a * TAU) * 6 + carried, width),
      y: height + 30 - wrap(r.b * span + elapsed * speed, span),
      size: 4 + r.d * 9,
      angle: 0,
      stretch: 1,
      color,
      alpha: 0.5 + r.a * 0.4,
      shape: 'bubble',
    };
  }
  if (current) return carriedMote(r, elapsed, width, height, color, current);
  const span = height + 40;
  return {
    x: wrap(r.a * width + Math.sin(elapsed * 0.0003 + r.b * TAU) * 30 + elapsed * 0.004, width),
    y: wrap(r.b * span + elapsed * (0.006 + r.d * 0.01), span) - 20,
    size: 1.6 + r.d * 2.4,
    angle: 0,
    stretch: 1,
    color,
    alpha: 0.25 + r.d * 0.3,
    shape: 'glow',
  };
}

/** How far across the view a cell carried moves a bubble, as a share of the view's width: as if a few cells off. */
const CARRIED_BUBBLE_SHARE = 0.18;
/** How wide and how tall the water the motes drift in stands about the eye, in cells. */
const MOTE_FIELD_WIDE_CELLS = 12;
const MOTE_FIELD_TALL_CELLS = 8;
/** How near and how far from the eye the motes drift, in cells. */
const MOTE_NEAREST_CELLS = 0.6;
const MOTE_FARTHEST_CELLS = 7;
/** How far the view's middle is from its picture, as a share of its width. */
const MOTE_FOCAL_SHARE = 0.55;
/** How fast the current has to look before it draws a mote as a streak, in pixels a second. */
const STREAK_FROM_PX_PER_SECOND = 40;
/** How long a streak draws a mote's path, in seconds of it: a glimpse of it moving, as an eye catches it. */
const STREAK_SECONDS = 0.18;
/** How fast a current runs at the top of the scale, in cells a second, which stirs up the most. */
const FASTEST_CURRENT_CELLS_PER_SECOND = 2.2;
/** How many times as much drifts in the fastest water as in still water. */
const MOST_CROWDING = 2.5;

/**
 * How many times as much drifts in the water for how fast it runs past the eye: flowing water
 * stirs up the bottom and carries more along, and a few motes passing do not read as a current.
 */
function currentCrowding(current: SkyCurrent | null): number {
  if (!current) return 1;
  const pace = Math.min(Math.hypot(current.across, current.toward) / FASTEST_CURRENT_CELLS_PER_SECOND, 1);
  return 1 + (MOST_CROWDING - 1) * pace;
}

/**
 * A mote in flowing water, seen from inside it. The water about the eye is a box the motes
 * drift in, carried across it and toward the eye or away; seen through the view, the near ones
 * pass quickly and the far ones slowly, and water coming at the eye spreads them out from the
 * middle as they near. Fast water draws a share of them as streaks along the way they move.
 */
function carriedMote(
  r: Randoms,
  elapsed: number,
  width: number,
  height: number,
  color: string,
  current: SkyCurrent
): EffectParticle | null {
  const deep = MOTE_FARTHEST_CELLS - MOTE_NEAREST_CELLS;
  const z = MOTE_NEAREST_CELLS + wrap((r.c / 0.5) * deep - current.carriedToward, deep);
  const sway = Math.sin(elapsed * 0.0003 + r.b * TAU) * 0.12;
  const x3 = wrap(r.a * MOTE_FIELD_WIDE_CELLS + current.carriedAcross + sway, MOTE_FIELD_WIDE_CELLS);
  const across = x3 - MOTE_FIELD_WIDE_CELLS / 2;
  const up = (r.b - 0.5) * MOTE_FIELD_TALL_CELLS + Math.sin(elapsed * 0.0004 + r.a * TAU) * 0.08;
  const focal = width * MOTE_FOCAL_SHARE;
  const x = width / 2 + (across / z) * focal;
  const y = height / 2 + (up / z) * focal;
  if (x < -20 || x > width + 20 || y < -20 || y > height + 20) return null;

  // Faded in from the far end and out as it comes near, so none appears or vanishes at a stroke.
  const fade = clamp01((z - MOTE_NEAREST_CELLS) / 0.8) * clamp01((MOTE_FARTHEST_CELLS - z) / 1.5);
  const near = 3 / z;
  const vx = (current.across / z + (across * current.toward) / (z * z)) * focal;
  const vy = ((up * current.toward) / (z * z)) * focal;
  const pace = Math.hypot(vx, vy);
  if (r.d < 0.55 && pace > STREAK_FROM_PX_PER_SECOND) {
    // A streak is a disc drawn long, whose bright core is a fraction of its width; thinner than this, it is not seen.
    const size = (5 + 3 * r.a) * clamp(near, 0.8, 2);
    const length = clamp(pace * STREAK_SECONDS, 3 * size, 180);
    return {
      x,
      y,
      size,
      angle: Math.atan2(vy, vx),
      stretch: length / size,
      color,
      alpha: clamp01((0.24 + 0.2 * r.b) * fade),
      shape: 'streak',
    };
  }
  return {
    x,
    y,
    size: Math.min((3 + r.d * 4) * near, 18),
    angle: 0,
    stretch: 1,
    color,
    alpha: clamp01((0.25 + r.d * 0.3) * fade),
    shape: 'glow',
  };
}

const TAU = Math.PI * 2;

function wrap(value: number, span: number): number {
  if (span <= 0) return 0;
  const remainder = value % span;
  return remainder < 0 ? remainder + span : remainder;
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
