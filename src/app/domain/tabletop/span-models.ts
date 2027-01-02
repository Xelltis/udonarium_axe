import type { GroundFace } from '@axe/domain/tabletop/ground/ground-treads';

/**
 * What a bridge is made of, one bundled model to each: the stuffs the drops of the ground are made of, but earth, which
 * bears none.
 */
export const SPAN_FACES = ['rock', 'masonry', 'rampart', 'timber', 'concrete', 'ice', 'plating'] as const;
export type SpanFace = (typeof SPAN_FACES)[number];

/** How thick the slab of a bridge is, from the underside of its deck to what is walked on, in cells. */
export const SPAN_THICK = 0.25;

const SPAN_NAME = /^span_/;

/**
 * The stuff a bridge leading from ground of a stuff is made of: a bridge of earth is one of rock, and one from a floor
 * on posts of boards.
 */
export function spanFaceOf(face: GroundFace): SpanFace {
  if (face === 'underfloor') return 'timber';
  if (face === 'footing' || face === 'mossy') return 'masonry';
  return face === 'earth' ? 'rock' : face;
}

/** The bundled model of a bridge of a stuff, a cell of which lies from west to east. */
export function spanModelOf(face: GroundFace): string {
  return `span_${spanFaceOf(face)}`;
}

/** Whether a bundled model is a bridge, laid a copy to each cell of it, its rails along its two sides alone. */
export function isSpanModel(id: string): boolean {
  return SPAN_NAME.test(id);
}
