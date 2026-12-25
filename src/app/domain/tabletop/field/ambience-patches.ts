import { clamp } from '@axe/core/util/clamp';
import type { AmbienceKind } from '@axe/domain/effect/ambience/ambience-kind';
import { fbm, makeValueNoise } from '@axe/domain/tabletop/field/field-noise';
import { areasOver } from '@axe/domain/tabletop/field/water-areas';
import type { GridType } from '@axe/domain/tabletop/grid-type';
import type { MapAmbience, MapSize } from '@axe/domain/tabletop/map-blocks';

/** An effect laid over patches of a generated map, to be looked at: it hurts nobody and slows nobody. */
export interface AmbiencePatches {
  readonly kind: AmbienceKind;
  /** How much of the ground it may lie on it lies over at a middling density, from none of it to 1. */
  readonly share: number;
  /** About how far across a patch of it is, in cells. */
  readonly across: number;
  readonly density: number;
  /** The colour it is, where it is not the one an effect of its kind usually is. */
  readonly color?: string;
  /** The most areas it is laid in, the smallest being left out past that. */
  readonly most: number;
}

/**
 * Lays an effect over the cells given where a noise of its own runs highest, so that it lies in patches, in as
 * few areas as cover them. The more is asked to grow, the more of them.
 */
export function patchesOver(
  { kind, share, across, density, color, most }: AmbiencePatches,
  cells: readonly number[],
  { width, height }: MapSize,
  growth: number,
  gridType: GridType,
  seed: number
): MapAmbience[] {
  const noise = makeValueNoise(seed);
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
}
