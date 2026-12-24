import { clamp } from '@axe/core/util/clamp';
import { seededRandom } from '@axe/core/util/seeded-random';
import type { AmbienceKind } from '@axe/domain/effect/ambience/ambience-kind';
import type { FieldSeason } from '@axe/domain/tabletop/field/field-models';
import { fbm, makeValueNoise } from '@axe/domain/tabletop/field/field-noise';
import { layoutPointOf } from '@axe/domain/tabletop/field/field-sample-points';
import { areasOver } from '@axe/domain/tabletop/field/water-areas';
import type { GridType } from '@axe/domain/tabletop/grid-type';
import { type GroundShares, mixShares, sharesInSeason } from '@axe/domain/tabletop/ground/ground-shares';
import type { MapAmbience, MapSize } from '@axe/domain/tabletop/map-blocks';

/** Patches of the land that wear something else than the rest of it. */
export interface FieldMottle {
  readonly wears: GroundShares;
  /** How much of the land they come to, from none of it to 1. */
  readonly share: number;
  /** About how far across one is, in cells. */
  readonly across: number;
  /** Which bands of ground they lie in. Left out, all of the dry ones. */
  readonly bands?: readonly number[];
}

/** A way worn across the land from one side of the board to the other, wherever there is dry ground for it. */
export interface FieldTrail {
  readonly wears: GroundShares;
  /** How wide it is worn, in cells. */
  readonly wide: number;
}

/** What the land of open country wears, painted over the pictures of its bands so that they run into one another. */
export interface FieldWear {
  /** What each band of ground wears, the lowest first. */
  readonly bands: readonly GroundShares[];
  readonly mottles?: readonly FieldMottle[];
  readonly trail?: FieldTrail;
}

/** An effect laid over patches of the land: tall grass, flowers, toadstools. It hurts nobody and slows nobody. */
export interface FieldDressing {
  readonly kind: AmbienceKind;
  readonly bands: readonly number[];
  /** How much of those bands it lies over at a middling density, from none of it to 1. */
  readonly share: number;
  /** About how far across a patch of it is, in cells. */
  readonly across: number;
  readonly density: number;
  /** The colour it is, where it is not the one an effect of its kind usually is. */
  readonly color?: string;
  /** The most areas it is laid in, the smallest being left out past that. */
  readonly most: number;
}

/** What grows or flies, of which there is none under the snow, and what is past its flower by autumn. */
const GROWING: ReadonlySet<AmbienceKind> = new Set(['grass', 'flowers', 'mushrooms', 'insects', 'briar', 'bloom']);
const FLOWERING: ReadonlySet<AmbienceKind> = new Set(['flowers', 'bloom']);
/** The colour of grass gone to straw. */
const STRAW = '#b8963e';

/** The effects laid over the land in a season: nothing that grows in winter, no flowers in autumn, and its grass dry. */
export function dressingsInSeason(dressings: readonly FieldDressing[], season: FieldSeason): readonly FieldDressing[] {
  if (season === 'winter') return dressings.filter(({ kind }) => !GROWING.has(kind));
  if (season === 'autumn') {
    return dressings
      .filter(({ kind }) => !FLOWERING.has(kind))
      .map((dressing) => (dressing.kind === 'grass' ? { ...dressing, color: STRAW } : dressing));
  }
  return dressings;
}

/** How high the land lies at every point of the layout, and where one band of it gives way to the next. */
export interface FieldHeights {
  readonly heightAt: (x: number, y: number) => number;
  /** The height each band ends at, the lowest first. */
  readonly cuts: readonly number[];
  /** How far it is from the lowest ground to the highest. */
  readonly span: number;
}

/** Where a trail runs, as how far a point of the layout lies from the middle of it, in cells. */
export type TrailLine = (x: number, y: number) => number;

/** How far either side of where a band ends it is mixed with the next, as a share of the land's height. */
const EDGE = 0.045;
/** How ragged that line is, as a share of the same, and the size of its folds, in cells. */
const RAGGED = 0.05;
const FOLD = 1.7;
/** How far the edges of a patch and of a trail take to fade out: over a share of its noise, and in cells. */
const PATCH_EDGE = 0.09;
const TRAIL_EDGE = 0.9;
/** How many lines a trail is looked for along before it is given up. */
const TRAIL_TRIES = 60;

/**
 * What the ground wears at every point of the board, in cells from its top left: what its band wears, mixed
 * into the next along a ragged line, patches of whatever else lies in it, and a trail worn over all of it.
 */
export function fieldPaint(
  wear: FieldWear,
  { heightAt, cuts, span }: FieldHeights,
  trail: TrailLine | null,
  gridType: GridType,
  seed: number,
  season: FieldSeason
): (x: number, y: number) => GroundShares {
  const folds = makeValueNoise(seed + 6151);
  const mottles = (wear.mottles ?? []).map((mottle, at) => ({
    ...mottle,
    noise: makeValueNoise(seed + 8209 + at * 97),
    from: levelOfShare(mottle.share),
  }));
  const edge = Math.max(1e-6, EDGE * span);
  return (x, y) => {
    const at = layoutPointOf(gridType, x, y);
    const height = heightAt(at.x, at.y) + (fbm(folds, at.x / FOLD, at.y / FOLD, 2) - 0.5) * RAGGED * 2 * span;
    let band = cuts.findIndex((cut) => height <= cut);
    if (band < 0) band = cuts.length - 1;
    let worn = wear.bands[band];
    if (band + 1 < cuts.length && cuts[band] - height < edge) {
      worn = mixShares(worn, wear.bands[band + 1], 0.5 - (cuts[band] - height) / edge / 2);
    } else if (band > 0 && height - cuts[band - 1] < edge) {
      worn = mixShares(worn, wear.bands[band - 1], 0.5 - (height - cuts[band - 1]) / edge / 2);
    }
    for (const { bands, noise, from, across, wears } of mottles) {
      if (bands && !bands.includes(band)) continue;
      const thick = fbm(noise, at.x / across, at.y / across, 2);
      worn = mixShares(worn, wears, clamp((thick - from) / PATCH_EDGE, 0, 1));
    }
    if (trail && wear.trail) {
      const past = trail(at.x, at.y) - wear.trail.wide / 2;
      worn = mixShares(worn, wear.trail.wears, clamp(0.5 - past / TRAIL_EDGE, 0, 0.92));
    }
    return sharesInSeason(worn, season);
  };
}

/** The height noise of two octaves stands over so much of the board, which lies about its middle as a bell does. */
function levelOfShare(share: number): number {
  const over = clamp(share, 0.001, 0.999);
  return 0.5 + 0.145 * 1.7 * Math.log((1 - over) / over) * 0.62;
}

/**
 * Finds where a trail runs across the board: from one side to the one over against it, wandering, along the
 * first of a few such lines that keeps to dry ground, or nowhere where none does.
 */
export function layTrail(
  { width, height }: MapSize,
  wide: number,
  seed: number,
  isDry: (x: number, y: number) => boolean
): TrailLine | null {
  const rng = seededRandom(seed + 5381);
  for (let turn = 0; turn < TRAIL_TRIES; turn++) {
    const down = rng() < 0.4;
    const long = down ? height : width;
    const deep = down ? width : height;
    const middle = deep * (0.28 + rng() * 0.44);
    const bend = makeValueNoise(Math.floor(rng() * 1e6));
    const across = (along: number) => middle + (fbm(bend, along / 11, 0.5, 2) - 0.5) * deep * 0.62;
    let dry = true;
    for (let along = 0; along < long && dry; along++) {
      const at = Math.round(across(along));
      for (let off = -Math.ceil(wide); off <= Math.ceil(wide) && dry; off++) {
        if (at + off < 0 || at + off >= deep) dry = false;
        else dry = down ? isDry(at + off, along) : isDry(along, at + off);
      }
    }
    if (!dry) continue;
    return (x, y) => {
      const [along, off] = down ? [y, x] : [x, y];
      const lean = across(along + 0.5) - across(along - 0.5);
      return Math.abs(off - across(along)) / Math.sqrt(1 + lean * lean);
    };
  }
  return null;
}

/**
 * The effects laid over patches of the land, each over the cells of its bands where a noise of its own runs
 * highest, `isOpen` saying which cells may be laid over at all. The more is asked to grow, the more of them.
 */
export function dressField(
  dressings: readonly FieldDressing[],
  { width, height }: MapSize,
  bandOf: (index: number) => number,
  isOpen: (index: number) => boolean,
  growth: number,
  gridType: GridType,
  seed: number
): MapAmbience[] {
  return dressings.flatMap(({ kind, bands, share, across, density, color, most }, at) => {
    const noise = makeValueNoise(seed + 9973 + at * 131);
    const cells = Array.from({ length: width * height }, (_, index) => index).filter(
      (index) => bands.includes(bandOf(index)) && isOpen(index)
    );
    const thick = new Map(
      cells.map((index) => [index, fbm(noise, (index % width) / across, Math.floor(index / width) / across, 2)])
    );
    const wanted = Math.round(cells.length * clamp(share * growth, 0, 1));
    const mask = new Uint8Array(width * height);
    for (const index of [...cells].sort((a, b) => thick.get(b)! - thick.get(a)!).slice(0, wanted)) mask[index] = 1;
    return areasOver(mask, width, height, gridType)
      .sort((a, b) => b.w * b.h - a.w * a.h)
      .slice(0, most)
      .map((rect): MapAmbience => ({ rect, kind, density, name: kind, ...(color ? { color } : {}) }));
  });
}
