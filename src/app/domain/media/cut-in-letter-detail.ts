import { clamp } from '@axe/core/util/clamp';
import { CUT_IN_EASING_NAMES, type CutInEasingName } from '@axe/domain/media/cubic-bezier';

/**
 * The finer settings of a text layer's letters: the order they come on in, which way and how far
 * they come from, how they lean, how they go off, and where they start from when they come on
 * freely.
 *
 * A layer keeps them together in one field, as JSON holding only the settings that differ from
 * their defaults, so a layer nobody has set any on carries nothing. A setting is read here and
 * nowhere else: a missing, empty, unreadable or out-of-range value reads as its default, and a key
 * this version does not know is kept when the others are written, so a later version's settings
 * survive a seat that has not heard of them.
 */

/** Which letter comes on first: the first, the last, or the middle one, working outwards. */
export const LETTER_ORDERS = ['forward', 'reverse', 'center'] as const;
export type LetterOrder = (typeof LETTER_ORDERS)[number];

/**
 * Which way on the screen the letters travel as they come on, whichever way the words run; empty for
 * the motion's own, which is upwards.
 */
export const LETTER_DIRECTIONS = ['', 'up', 'down', 'left', 'right'] as const;
export type LetterDirection = (typeof LETTER_DIRECTIONS)[number];

/** Whether neighbouring letters lean opposite ways or all the same way. */
export const LETTER_TILT_MODES = ['alternate', 'uniform'] as const;
export type LetterTiltMode = (typeof LETTER_TILT_MODES)[number];

/**
 * How each letter goes off before its layer does: not at all, fading, shrinking away, rising as it
 * fades, or going back the way it came.
 */
export const LETTER_EXITS = ['none', 'fade', 'shrink', 'rise', 'back'] as const;
export type LetterExit = (typeof LETTER_EXITS)[number];

/** The finer settings of a text layer's letters, every one of them read. */
export interface LetterDetail {
  readonly order: LetterOrder;
  readonly dir: LetterDirection;
  /** How far a letter travels, as a percentage of the letter size; 0 for the motion's own. */
  readonly dist: number;
  /** How far the letters lean, in degrees; negative leans them the other way. */
  readonly tilt: number;
  readonly tiltMode: LetterTiltMode;
  readonly exit: LetterExit;
  /** How long one letter takes to go off, in ms; 0 for the usual 300. */
  readonly exitMs: number;
  /** Where a letter coming on freely starts across and down, in letters from where it ends. */
  readonly fromX: number;
  readonly fromY: number;
  /** How big it starts, as a multiple of its size. */
  readonly fromScale: number;
  /** How far round it starts, in degrees. */
  readonly fromRotate: number;
  /** How much of it shows at the start, as a percentage. */
  readonly fromOpacity: number;
  /** How soft it starts, in pixels. */
  readonly fromBlur: number;
  /** The curve it comes on along. */
  readonly curve: CutInEasingName;
}

/**
 * What every setting reads as where it has not been set. A letter coming on freely starts bold:
 * three letters above where it lands, three times its size, a quarter turn round, unseen and soft.
 */
export const LETTER_DETAIL_DEFAULTS: LetterDetail = Object.freeze({
  order: 'forward',
  dir: '',
  dist: 0,
  tilt: 0,
  tiltMode: 'alternate',
  exit: 'none',
  exitMs: 0,
  fromX: 0,
  fromY: -3,
  fromScale: 3,
  fromRotate: -90,
  fromOpacity: 0,
  fromBlur: 6,
  curve: 'outBack',
});

type DetailKey = keyof LetterDetail;

/** The settings in the order they are listed. */
export const LETTER_DETAIL_KEYS = Object.keys(LETTER_DETAIL_DEFAULTS) as readonly DetailKey[];

/** The settings that hold a number. */
export type LetterNumberKey = {
  readonly [K in DetailKey]: LetterDetail[K] extends number ? K : never;
}[DetailKey];

/** A number setting's bounds. Where `orZero` is set, 0 is allowed below `min` and means the default. */
export interface LetterBounds {
  readonly min: number;
  readonly max: number;
  readonly orZero?: true;
}

/** The bounds each number setting is held to, which every screen and tool that sets one shows and keeps to. */
export const LETTER_DETAIL_BOUNDS: { readonly [K in LetterNumberKey]: LetterBounds } = Object.freeze({
  dist: { min: 10, max: 2000, orZero: true },
  tilt: { min: -45, max: 45 },
  exitMs: { min: 50, max: 3000, orZero: true },
  fromX: { min: -20, max: 20 },
  fromY: { min: -20, max: 20 },
  fromScale: { min: 0, max: 10 },
  fromRotate: { min: -1080, max: 1080 },
  fromOpacity: { min: 0, max: 100 },
  fromBlur: { min: 0, max: 40 },
});

/** The bounds each number setting is held to, and the values each named setting may take. */
const RULES: { readonly [K in DetailKey]: LetterBounds | readonly string[] } = {
  ...LETTER_DETAIL_BOUNDS,
  order: LETTER_ORDERS,
  dir: LETTER_DIRECTIONS,
  tiltMode: LETTER_TILT_MODES,
  exit: LETTER_EXITS,
  curve: CUT_IN_EASING_NAMES,
};

/** The most readings kept at once, which is more than any one cut-in has text layers. */
const KEPT_READINGS = 64;
const readings = new Map<string, LetterDetail>();

/**
 * The finer settings a layer's stored field holds, with every one that is missing, empty,
 * unreadable, of the wrong kind or out of its bounds read as its default.
 */
export function readLetterDetail(stored: unknown): LetterDetail {
  if (typeof stored !== 'string' || stored.length < 1) return LETTER_DETAIL_DEFAULTS;
  const kept = readings.get(stored);
  if (kept) return kept;

  const written = parseStored(stored);
  const read: Record<string, unknown> = {};
  for (const key of LETTER_DETAIL_KEYS) {
    const value = written[key];
    read[key] = allowed(key, value) ? value : LETTER_DETAIL_DEFAULTS[key];
  }
  const detail = Object.freeze(read) as unknown as LetterDetail;
  if (readings.size >= KEPT_READINGS) readings.clear();
  readings.set(stored, detail);
  return detail;
}

/**
 * The stored field with some settings changed: a number held to its bounds, a name it does not know
 * left as it was, and a setting back at its default left out. Every other key is kept as it was
 * written, including ones this version does not know. Empty once nothing is left to keep.
 */
export function writeLetterDetail(stored: unknown, changes: Partial<LetterDetail>): string {
  const written = typeof stored === 'string' ? parseStored(stored) : emptyRecord();
  for (const key of LETTER_DETAIL_KEYS) {
    if (!(key in changes)) continue;
    const value = heldTo(key, changes[key]);
    if (value === undefined) continue;
    if (value === LETTER_DETAIL_DEFAULTS[key]) delete written[key];
    else written[key] = value;
  }
  return Object.keys(written).length > 0 ? JSON.stringify(written) : '';
}

/** Whether every setting reads as its default, as on a layer nobody has set any on. */
export function isLetterDetailDefault(detail: LetterDetail): boolean {
  return LETTER_DETAIL_KEYS.every((key) => detail[key] === LETTER_DETAIL_DEFAULTS[key]);
}

/** Whether a stored value is one the setting may take, as it stands. */
function allowed(key: DetailKey, value: unknown): boolean {
  const rule = RULES[key];
  if (!isBounds(rule)) return typeof value === 'string' && rule.includes(value);
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  return (rule.orZero === true && value === 0) || (value >= rule.min && value <= rule.max);
}

/** A value asked for, as the setting can take it; undefined for one it cannot take at all. */
function heldTo(key: DetailKey, value: unknown): unknown {
  const rule = RULES[key];
  if (!isBounds(rule)) return allowed(key, value) ? value : undefined;
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  if (rule.orZero && value <= 0) return 0;
  if (rule.orZero && value < rule.min) return rule.min;
  return clamp(value, rule.min, rule.max);
}

function isBounds(rule: LetterBounds | readonly string[]): rule is LetterBounds {
  return !Array.isArray(rule);
}

/** What the stored text holds as keys and values; nothing where it is not a JSON object. */
function parseStored(stored: string): Record<string, unknown> {
  const record = emptyRecord();
  if (stored.length < 1) return record;
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    return record;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return record;
  for (const [key, value] of Object.entries(parsed)) record[key] = value;
  return record;
}

/** A record with no prototype, so a key such as `__proto__` read from the field stays an ordinary key. */
function emptyRecord(): Record<string, unknown> {
  return Object.create(null) as Record<string, unknown>;
}
