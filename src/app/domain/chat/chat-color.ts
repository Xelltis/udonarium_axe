import { contrastRatio, parseHexColor, relativeLuminance } from '@axe/core/util/tonal-color';

/** The colour a line is written in when nobody has chosen one. */
export const DEFAULT_CHAT_COLOR = '#000000';

/**
 * Anything that can speak in the chat: a character, or the reader's own cursor.
 *
 * Each keeps three colours to speak in and, for each of those, the bubble it wants on a
 * light and on a dark page. What is asked of them is the same either way, so the lookup is
 * written once rather than in every panel that offers the three swatches.
 */
export interface ChatColorSource {
  readonly chatColorCode: readonly string[];
  readonly chatBubbleLight?: readonly string[];
  readonly chatBubbleDark?: readonly string[];
  /** Which of the three it speaks in now. */
  readonly chatColorSlot?: number;
}

export interface ChatBubbleColors {
  light: string;
  dark: string;
}

/** Which of its three colours a speaker speaks in, from 0; the first for one that has never chosen, or no such one. */
export function chatColorSlotOf(source: ChatColorSource | null | undefined): number {
  const slot = Number(source?.chatColorSlot ?? 0);
  return slot === 1 || slot === 2 ? slot : 0;
}

/** The colour a speaker writes in with one of its swatches, or black when it has none there. */
export function chatColorOf(source: ChatColorSource | null | undefined, index: number): string {
  return source?.chatColorCode?.[index] ?? DEFAULT_CHAT_COLOR;
}

/** No bubble asked for is an empty string, which is how a line says to use the page's own. */
export function chatBubbleOf(source: ChatColorSource | null | undefined, index: number): ChatBubbleColors {
  return { light: source?.chatBubbleLight?.[index] ?? '', dark: source?.chatBubbleDark?.[index] ?? '' };
}

/**
 * The colour a speaker speaks in, by which of its three it has chosen: what everything said as it goes out in, and
 * what it is told by where it has no picture, unless a colour is asked for by itself.
 */
export function chatInkOf(source: ChatColorSource | null | undefined): string {
  return chatColorOf(source, chatColorSlotOf(source));
}

/** The bubble that goes with the colour a speaker speaks in; see {@link chatInkOf}. */
export function chatInkBubbleOf(source: ChatColorSource | null | undefined): ChatBubbleColors {
  return chatBubbleOf(source, chatColorSlotOf(source));
}

/** The colours a line wears: the text it is written in and the bubble it sits in. */
export interface ChatLineColors {
  messColor?: string;
  messBubbleLight?: string;
  messBubbleDark?: string;
}

/**
 * The bubble a line asked for on a page of the shade it is looked at on, or an empty string where it asked
 * for none there and sits in the page's own.
 */
export function chatBubbleShown(line: Readonly<ChatLineColors>, dark: boolean): string {
  return (dark ? line.messBubbleDark : line.messBubbleLight) ?? '';
}

/**
 * The ground a line is laid on for the bubble it asked for on the shade of page it is looked at on, as
 * `#rrggbb`: empty, for the page's or the balloon's own, where it asked for none there or for what is not
 * a colour written `#rgb` or `#rrggbb`. Everything that draws a line in its bubble reads this, the log on
 * the screen, the balloons and the log saved to a file alike.
 */
export function bubbleGroundOf(line: Readonly<ChatLineColors>, dark: boolean): string {
  return hexOf(chatBubbleShown(line, dark));
}

/** A colour written `#rgb` or `#rrggbb` as `#rrggbb`, or an empty string for anything else. */
function hexOf(color: string | undefined): string {
  const written = (color ?? '').trim();
  const rgb = written.startsWith('#') ? parseHexColor(written) : null;
  if (!rgb) return '';
  return `#${rgb
    .map((channel) =>
      Math.round(channel * 255)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;
}

/** How far a colour has to stand out from what it is written on to be made out at all. */
const MADE_OUT_RATIO = 3;

/**
 * The colour of the words of a line laid on a ground it asked for, where they have to be read whatever
 * was chosen: the line's own colour where it can be made out there, and {@link inkOnGround} where it cannot.
 */
export function inkOfLineOn(line: Readonly<ChatLineColors>, ground: string): string {
  const own = hexOf(line.messColor);
  const rgb = parseHexColor(own);
  const under = parseHexColor(ground);
  const reads = rgb && under && contrastRatio(relativeLuminance(rgb), relativeLuminance(under)) >= MADE_OUT_RATIO;
  return reads ? own : (inkOnGround(ground) ?? '');
}

/**
 * The colour of words laid on a ground a line asked for where they are not written in the line's own
 * colour: black or white, whichever stands out the more from it, which is never by less than 4.5 to 1.
 * Null for no ground.
 */
export function inkOnGround(ground: string): string | null {
  const rgb = ground ? parseHexColor(ground) : null;
  if (!rgb) return null;
  const luminance = relativeLuminance(rgb);
  return contrastRatio(luminance, 0) >= contrastRatio(luminance, 1) ? '#000000' : '#ffffff';
}

/**
 * The colours a line takes from the one it answers.
 *
 * A dice result is the system speaking, but the roll was somebody's, and the answer stands
 * under their name. Wearing their colours - the bubble as well as the text - is what says
 * whose roll it was without reading a word of it.
 */
export function answerColorsOf(asked: ChatLineColors): ChatLineColors {
  return {
    messColor: asked.messColor,
    messBubbleLight: asked.messBubbleLight,
    messBubbleDark: asked.messBubbleDark,
  };
}
