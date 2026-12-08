import {
  LETTER_DETAIL_DEFAULTS,
  LETTER_DETAIL_KEYS,
  type LetterDetail,
  readLetterDetail,
  writeLetterDetail,
} from '@axe/domain/media/cut-in-letter-detail';
import { type LetterMotion, letterMotionOf } from '@axe/domain/media/cut-in-letter-motion';

/**
 * A ready-made way for a text layer's letters to come on: the motion, its timing and every finer
 * setting, all set at once.
 */
export interface LetterPreset {
  readonly id: string;
  readonly motion: LetterMotion;
  /** How far apart the letters come on, in ms; 0 for the motion's own. */
  readonly staggerMs: number;
  /** How long one letter takes, in ms; 0 for the motion's own. */
  readonly durationMs: number;
  /** The finer settings that differ from their defaults; every other one is set back to its default. */
  readonly detail: Partial<LetterDetail>;
}

/**
 * The ready-made ways offered beside the list of motions: four plain ones, and three bold ones. A
 * dive brings each letter down from above, big, turned and soft; a slam brings each out of the
 * screen from the middle outwards, huge and soft, and drops it hard into place; a decode turns every
 * letter over until it settles, and turns them back to scrambled glyphs before they go.
 */
export const LETTER_PRESETS: readonly LetterPreset[] = [
  { id: 'type', motion: 'type', staggerMs: 0, durationMs: 0, detail: {} },
  { id: 'fade', motion: 'fade', staggerMs: 0, durationMs: 0, detail: {} },
  { id: 'pop', motion: 'pop', staggerMs: 0, durationMs: 0, detail: {} },
  { id: 'wave', motion: 'wave', staggerMs: 0, durationMs: 0, detail: {} },
  { id: 'dive', motion: 'custom', staggerMs: 0, durationMs: 0, detail: {} },
  {
    id: 'slam',
    motion: 'custom',
    staggerMs: 45,
    durationMs: 280,
    detail: {
      order: 'center',
      fromX: 0,
      fromY: 0,
      fromScale: 7,
      fromRotate: 0,
      fromOpacity: 20,
      fromBlur: 14,
      curve: 'inCubic',
    },
  },
  { id: 'decode', motion: 'decode', staggerMs: 0, durationMs: 0, detail: { exit: 'back' } },
];

/** The fields of a layer a preset sets. */
export interface LetterPresetFields {
  letterMotion: string;
  letterStaggerMs: number;
  letterDurationMs: number;
  letterDetail: string;
}

/**
 * Sets a layer's letters as the preset says, every finer setting it does not name back to its
 * default, and keys a later version wrote kept.
 */
export function applyLetterPreset(fields: LetterPresetFields, preset: LetterPreset): void {
  fields.letterMotion = preset.motion;
  fields.letterStaggerMs = preset.staggerMs;
  fields.letterDurationMs = preset.durationMs;
  fields.letterDetail = writeLetterDetail(fields.letterDetail, { ...LETTER_DETAIL_DEFAULTS, ...preset.detail });
}

/** Whether a layer's letters are set just as the preset sets them. */
export function letterPresetMatches(fields: Readonly<LetterPresetFields>, preset: LetterPreset): boolean {
  if (letterMotionOf(fields.letterMotion) !== preset.motion) return false;
  if (Number(fields.letterStaggerMs) !== preset.staggerMs) return false;
  if (Number(fields.letterDurationMs) !== preset.durationMs) return false;
  const detail = readLetterDetail(fields.letterDetail);
  const wanted: LetterDetail = { ...LETTER_DETAIL_DEFAULTS, ...preset.detail };
  return LETTER_DETAIL_KEYS.every((key) => detail[key] === wanted[key]);
}
