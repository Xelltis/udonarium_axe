import type { PortraitMotion } from '@axe/domain/visual-novel/portrait-motion';
import { VN_EMOTION_MARK_CHARS, type VnEmotionMark } from '@axe/domain/visual-novel/vn-emote';

/**
 * The classes a portrait moves with, for the motion a line asks of it; the motions themselves are in
 * `styles/visual-novel.css`. The hop goes once, the rest go round for as long as the class stays.
 */
export function vnPortraitMotionClass(motion: PortraitMotion): string {
  switch (motion) {
    case 'hop':
      return 'animate-vn-hop';
    case 'jump':
      return 'animate-vn-jump';
    case 'tremble':
      return 'animate-vn-tremble';
    case 'zoom':
      return 'animate-vn-zoom';
    case 'nod':
      return 'animate-vn-nod';
    case 'sway':
      return 'animate-vn-sway origin-bottom';
    case 'droop':
      return 'animate-vn-droop';
    default:
      return '';
  }
}

const EMOTION_MARK_COLORS: Record<Exclude<VnEmotionMark, 'none'>, string> = {
  surprise: 'text-red-500',
  question: 'text-sky-500',
  anger: 'text-red-600',
  sweat: 'text-sky-500',
  heart: 'text-pink-500',
  note: 'text-amber-500',
  silence: 'text-gray-500',
};

/** A mark as it is drawn over a speaker: its character and the class of its colour. */
export interface EmotionMarkLook {
  readonly char: string;
  readonly colorClass: string;
}

/** How a mark is drawn over a speaker, or null for no mark. */
export function vnEmotionMarkLook(mark: VnEmotionMark): EmotionMarkLook | null {
  if (mark === 'none') return null;
  return { char: VN_EMOTION_MARK_CHARS[mark], colorClass: EMOTION_MARK_COLORS[mark] };
}
