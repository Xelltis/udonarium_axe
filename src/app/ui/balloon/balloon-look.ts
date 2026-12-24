import type { BalloonShape } from '@axe/domain/chat/balloon-shape';

/** How many times its usual size the words of a balloon are written, for the shapes that write them otherwise. */
const WORDS_SCALE: Partial<Record<BalloonShape, number>> = { scream: 1.22, whisper: 0.92 };

/** How the words of a balloon are written, for the shapes that write them otherwise than plainly. */
const WORDS_CLASS: Partial<Record<BalloonShape, string>> = {
  shout: 'font-extrabold',
  scream: 'text-[1.22em] font-black',
  flash: 'font-extrabold',
  whisper: 'text-[0.92em]',
  dread: 'font-bold',
  device: 'tracking-[0.04em]',
};

/** The colour of everything written in a balloon, for the shapes whose ground or voice asks for another. */
const INK_CLASS: Partial<Record<BalloonShape, string>> = {
  falter: 'text-[#4d5468]',
  whisper: 'text-[#55607a]',
  love: 'text-[#8e1f4c]',
  dread: 'text-[#f4ecff]',
  device: 'text-[#0a4453]',
};

/** How many times the size of the box's letters the words of a balloon of a shape are written. */
export function balloonWordsScale(shape: BalloonShape): number {
  return WORDS_SCALE[shape] ?? 1;
}

/** The classes the words of a balloon of a shape are written with. */
export function balloonWordsClass(shape: BalloonShape): string {
  return WORDS_CLASS[shape] ?? '';
}

/** The class of the colour everything in a balloon of a shape is written in, the same in either theme. */
export function balloonInkClass(shape: BalloonShape): string {
  return INK_CLASS[shape] ?? 'text-[#1f1f26]';
}
