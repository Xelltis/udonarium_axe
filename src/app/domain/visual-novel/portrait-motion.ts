import type { VnPortraitEmote } from '@axe/domain/visual-novel/vn-emote';

/**
 * How a portrait moves as its line comes up: the motion the line asks for, or a small hop where it
 * asks for none and the reader has the hop on, or none at all.
 */
export type PortraitMotion = VnPortraitEmote | 'hop';

/**
 * The motion a portrait makes for a line: the one the line asks for wins, and a line that asks for
 * none hops where the reader has the hop on and stands still otherwise.
 */
export function portraitMotionOf(asked: VnPortraitEmote, hops: boolean): PortraitMotion {
  if (asked !== 'none') return asked;
  return hops ? 'hop' : 'none';
}
