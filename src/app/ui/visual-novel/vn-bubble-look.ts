import type { VnBubbleAnimation, VnBubbleShape } from '@axe/domain/visual-novel/vn-emote';

/**
 * The classes a balloon of novel mode's look is drawn with, for the shape a line asks for: the box
 * of a normal balloon and its tail, the cloud of a thought and its dots, the plain box a shout's
 * spikes stand behind (`vn-bubble-shout-bg`), and the dashed box of a whisper. The shapes themselves
 * are in `styles/visual-novel.css`.
 */
export function vnBubbleBoxClass(shape: VnBubbleShape): string {
  switch (shape) {
    case 'thought':
      return 'vn-bubble-thought bg-white/92 px-6 py-4 shadow-xl';
    case 'shout':
      return 'px-8 py-6 font-bold';
    case 'whisper':
      return 'vn-bubble-whisper px-5 py-3 shadow-xl';
    default:
      return 'vn-bubble-normal rounded-2xl bg-white/92 px-5 py-3 shadow-xl';
  }
}

/**
 * The class a balloon comes up with: popping where the line asks for it, and otherwise as its shape
 * comes up. None while motion is held still.
 */
export function vnBubbleEnterClass(shape: VnBubbleShape, animation: VnBubbleAnimation, still: boolean): string {
  if (still) return '';
  if (animation === 'pop') return 'animate-vn-pop';
  switch (shape) {
    case 'thought':
      return 'vn-enter-thought';
    case 'shout':
      return 'vn-enter-shout';
    case 'whisper':
      return 'vn-enter-whisper';
    default:
      return 'vn-enter-normal';
  }
}

/** The class a balloon keeps moving with while it stands, as the line asks; none while motion is held still. */
export function vnBubbleMotionClass(animation: VnBubbleAnimation, still: boolean): string {
  if (still) return '';
  switch (animation) {
    case 'shake':
      return 'animate-vn-shake';
    case 'pulse':
      return 'animate-vn-pulse';
    case 'float':
      return 'animate-vn-float';
    default:
      return '';
  }
}
