import type { VnEmotionMark, VnPortraitEmote } from '@axe/domain/visual-novel/vn-emote';

/**
 * How a portrait moves as its line comes up: the motion the line asks for, a start where it asks for
 * none but carries the sudden ！？, a small hop where it asks for neither and the reader has the hop on,
 * or none at all.
 */
export type PortraitMotion = VnPortraitEmote | 'hop' | 'jolt';

/**
 * The motion a portrait makes for a line: the one the line asks for wins; a line that asks for none
 * but carries the ！？ starts once, whatever the reader's hop; and the rest hop where the reader has
 * the hop on and stand still otherwise.
 */
export function portraitMotionOf(asked: VnPortraitEmote, hops: boolean, mark: VnEmotionMark = 'none'): PortraitMotion {
  if (asked !== 'none') return asked;
  if (mark === 'shock') return 'jolt';
  return hops ? 'hop' : 'none';
}
