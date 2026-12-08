/**
 * The colours a piece's marks are given by name: a buff's badge and the effects kept on its picture.
 *
 * Kept apart from what reads a buff, which loads the synchronised objects, so that what draws apart
 * from the page, as the replay video's worker does, can read a colour by name too.
 */

export interface BuffColor {
  id: string;
  hex: string;
}

export const BUFF_COLORS: readonly BuffColor[] = [
  { id: 'red', hex: '#c62828' },
  { id: 'orange', hex: '#ef6c00' },
  { id: 'yellow', hex: '#f9a825' },
  { id: 'green', hex: '#2e7d32' },
  { id: 'blue', hex: '#1565c0' },
  { id: 'purple', hex: '#6a1b9a' },
  { id: 'pink', hex: '#ad1457' },
  { id: 'gray', hex: '#455a64' },
];

const COLOR_ALIASES: Record<string, string> = {
  赤: 'red',
  橙: 'orange',
  黄: 'yellow',
  緑: 'green',
  青: 'blue',
  紫: 'purple',
  桃: 'pink',
  灰: 'gray',
  grey: 'gray',
};

/**
 * The words that put a buff's colour back to the default. `none` and `なし` are not among them: they
 * name the timing that never runs out.
 */
const DEFAULT_TOKENS = ['default', '既定', '黒'];
const HEX_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Turns a colour token into a css colour. Empty for a reset and for anything unknown. */
export function resolveBuffColor(token: string): string {
  const normalized = (token ?? '').trim();
  if (normalized.length < 1) return '';
  if (HEX_PATTERN.test(normalized)) return normalized.toLowerCase();

  const lowered = normalized.toLowerCase();
  if (DEFAULT_TOKENS.includes(lowered)) return '';

  const id = COLOR_ALIASES[normalized] ?? COLOR_ALIASES[lowered] ?? lowered;
  return BUFF_COLORS.find((color) => color.id === id)?.hex ?? '';
}

/**
 * Whether a chat token names a buff colour: a hex, a known colour name or alias, or a word asking
 * for the default one. Blank text never does.
 */
export function isBuffColorToken(token: string): boolean {
  const normalized = (token ?? '').trim().toLowerCase();
  if (normalized.length < 1) return false;
  return DEFAULT_TOKENS.includes(normalized) || resolveBuffColor(normalized).length > 0;
}
