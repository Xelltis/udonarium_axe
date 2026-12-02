import {
  pictureEffectFamilyOf,
  pictureEffectPresetCode,
  type PictureEffectPresetId,
  readPictureEffects,
  writePictureEffects,
} from '@axe/domain/character/picture-effect';

/**
 * The words the effects on a piece's picture are asked for by, outside the screens that pick them:
 * in a line of chat, `《見た目:毒》`, and in what a hotbar slot or an AI hands over.
 */

/** A change asked of the effects laid on a piece's picture: every one taken off, or those a code names laid in their place. */
export type PictureEffectChange = { readonly kind: 'clear' } | { readonly kind: 'lay'; readonly code: string };

/**
 * The names each state of `PICTURE_EFFECT_PRESETS` is asked for by, beside its id: the name the menus
 * give it in Japanese, English and Korean, so that a palette written in one language reads alike in a
 * room where the screens speak another.
 */
export const PICTURE_EFFECT_PRESET_WORDS: Readonly<Record<PictureEffectPresetId, readonly string[]>> = {
  poison: ['毒', 'Poison', '독'],
  bleeding: ['出血', 'Bleeding', '출혈'],
  burning: ['燃焼', 'Burning', '연소'],
  paralysis: ['麻痺', 'Paralysis', '마비'],
  sleep: ['睡眠', 'Sleep', '수면'],
  petrified: ['石化', 'Petrified', '석화'],
  confusion: ['混乱', 'Confusion', '혼란'],
  charm: ['魅了', 'Charm', '매료'],
  fear: ['恐怖', 'Fear', '공포'],
  blind: ['暗闇', 'Blind', '암흑'],
  silence: ['沈黙', 'Silence', '침묵'],
  slow: ['鈍足', 'Slow', '둔화'],
  dying: ['瀕死', 'Dying', '빈사'],
  invisible: ['透明化', 'Invisible', '투명화'],
  excited: ['興奮', 'Excited', '흥분'],
  floating: ['浮遊', 'Floating', '부유'],
  unidentified: ['正体不明', 'Unidentified', '정체불명'],
  blessed: ['祝福', 'Blessed', '축복'],
};

/**
 * The words that take every effect off: the name the panel gives having none, and the name the menu
 * gives taking them off, in Japanese, English and Korean.
 */
export const PICTURE_EFFECT_NONE_WORDS: readonly string[] = ['なし', '外す', 'None', 'Remove', '없음', '해제'];

/** Each word a state or having none is asked for by, as it is looked up: in half width and lower case. */
const STATE_OF_WORD = new Map<string, PictureEffectPresetId | 'none'>([
  ...Object.entries(PICTURE_EFFECT_PRESET_WORDS).flatMap(([id, words]) =>
    [id, ...words].map((word) => [keyOf(word), id as PictureEffectPresetId] as const)
  ),
  ...PICTURE_EFFECT_NONE_WORDS.map((word) => [keyOf(word), 'none'] as const),
]);

/** What a code's words come to, word by word. */
export interface PictureEffectCodeReading {
  /** The code of the effects read, each family once, as `writePictureEffects` writes it; empty for none. */
  readonly code: string;
  /** The words that name no effect this version knows, which are passed over. */
  readonly unread: readonly string[];
  /** The words naming an effect of a family a word before them named, which gives way to that one. */
  readonly repeated: readonly string[];
}

/**
 * Reads a code word by word, as `readPictureEffects` reads it, telling besides which words it passes
 * over: those that name nothing it knows, and those of a family an earlier word took, which is what
 * keeps two blinks, or a blink and a flash, from going on one picture together.
 */
export function readPictureEffectCode(code: string): PictureEffectCodeReading {
  const unread: string[] = [];
  const repeated: string[] = [];
  const taken = new Set<string>();
  for (const word of code.split(/\s+/).filter((one) => one.length > 0)) {
    const [effect] = readPictureEffects(word);
    if (!effect) unread.push(word);
    else if (taken.has(pictureEffectFamilyOf(effect.kind))) repeated.push(word);
    else taken.add(pictureEffectFamilyOf(effect.kind));
  }
  return { code: writePictureEffects(readPictureEffects(code)), unread, repeated };
}

/** What the words of a look token ask of a piece's picture, and what of them is passed over. */
export type PictureEffectAsk =
  | { readonly kind: 'clear' }
  | ({ readonly kind: 'lay'; readonly preset: PictureEffectPresetId | null } & PictureEffectCodeReading)
  | { readonly kind: 'unknown' };

/**
 * What the words of a look token, `《見た目:毒》`, ask of a piece's picture: every effect taken off for
 * a word of having none, the state a word names (see {@link PICTURE_EFFECT_PRESET_WORDS}) or the
 * effects a code names laid in place of those laid before, and nothing for words that name none of
 * these. Read in either width and either case.
 */
export function pictureEffectAskedBy(words: string): PictureEffectAsk {
  const read = words.normalize('NFKC').trim();
  const state = STATE_OF_WORD.get(keyOf(read));
  if (state === 'none') return { kind: 'clear' };
  if (state) return { kind: 'lay', preset: state, code: pictureEffectPresetCode(state), unread: [], repeated: [] };
  const reading = readPictureEffectCode(read);
  return reading.code === '' ? { kind: 'unknown' } : { kind: 'lay', preset: null, ...reading };
}

function keyOf(word: string): string {
  return word.normalize('NFKC').trim().toLowerCase();
}
