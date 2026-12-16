import type { BalloonShape } from '@axe/domain/chat/balloon-shape';
import type { VnBubbleAnimation } from '@axe/domain/visual-novel/vn-emote';

/** How a balloon of each shape comes up; see `styles/visual-novel.css`. */
const ENTERS: Readonly<Record<BalloonShape, string>> = {
  normal: 'vn-enter-normal',
  shout: 'vn-enter-shout',
  scream: 'vn-enter-scream',
  flash: 'vn-enter-flash',
  ask: 'vn-enter-normal',
  falter: 'vn-enter-falter',
  whisper: 'vn-enter-whisper',
  thought: 'vn-enter-thought',
  melody: 'vn-enter-melody',
  love: 'vn-enter-love',
  dread: 'vn-enter-dread',
  device: 'vn-enter-device',
};

/**
 * The class a balloon comes up with: popping where the line asks for it, and otherwise as its shape
 * comes up. None while motion is held still.
 */
export function vnBubbleEnterClass(shape: BalloonShape, animation: VnBubbleAnimation, still: boolean): string {
  if (still) return '';
  return animation === 'pop' ? 'animate-vn-pop' : ENTERS[shape];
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
