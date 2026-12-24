import { chatColorNamed, type ChatTagLanguage } from '@axe/domain/chat/chat-decoration';

/**
 * The colour of a line's bubble, written anywhere in the line as a name in square brackets with a colour
 * after it, `[吹き出し:桃]`, and needing nothing to close it. A second colour after a slash is the one
 * everything in the bubble is written in, who speaks and when as well as the words: `[吹き出し:桃/白]`.
 * A colour is a name the colour tags of the chat take, or `#rgb` or `#rrggbb`, and the name of the
 * notation may be written in any of the three languages whatever the screen is in.
 *
 * It is read as the line goes out, which takes it out of the words and gives the line its colours on a
 * light and on a dark page alike, so a version that does not know it shows the colours and none of the
 * notation. A colour the chat does not know leaves the notation as the words it is, and a backslash
 * before one naming a colour it knows, `\[吹き出し:桃]`, writes it as words and goes out without the
 * backslash; anywhere else a backslash is only a backslash.
 */

/** The name the notation is written with, in each language, the first being the one a button writes. */
export const BUBBLE_NOTATION_NAMES: Readonly<Record<ChatTagLanguage, readonly string[]>> = {
  ja: ['吹き出し'],
  en: ['bubble'],
  ko: ['말풍선'],
};

const NAMES = Object.values(BUBBLE_NOTATION_NAMES).flat();

/** A bracket, the name, a colon, the colour and the closing bracket, half-width or full-width alike. */
const NOTATION = new RegExp(
  String.raw`(\\?)[[［]\s*(${NAMES.join('|')})\s*[:：]\s*([^\]］\[［\n]{1,24}?)\s*[\]］]`,
  'giu'
);

/** One bubble notation written in a line, with where it stands. */
export interface BubbleNotationSite {
  readonly from: number;
  readonly to: number;
  /** The colour of the bubble it names as `#rrggbb`, or null for a colour the chat does not know. */
  readonly color: string | null;
  /** The colour of the bubble as written. */
  readonly written: string;
  /** The colour of the writing it names as `#rrggbb`, or null for none and for one the chat does not know. */
  readonly ink: string | null;
  /** The colour of the writing as written, or null where no slash stands for one. */
  readonly inkWritten: string | null;
  /** The first colour in it, as written, that the chat does not know, which leaves it as words; null for none. */
  readonly unknown: string | null;
  /** Whether a backslash before it writes it as words, the backslash being where it starts. */
  readonly escaped: boolean;
}

/** Every bubble notation written in a line, in the order it comes. */
export function bubbleNotationSites(text: string): BubbleNotationSite[] {
  return [...text.matchAll(NOTATION)].map((found) => {
    const slash = found[3].search(/[/／]/);
    const written = (slash < 0 ? found[3] : found[3].slice(0, slash)).trim();
    const inkWritten = slash < 0 ? null : found[3].slice(slash + 1).trim();
    const color = chatColorNamed(written);
    const ink = inkWritten === null ? null : chatColorNamed(inkWritten);
    return {
      from: found.index,
      to: found.index + found[0].length,
      color,
      written,
      ink,
      inkWritten,
      unknown: color === null ? written : ink === null ? inkWritten : null,
      escaped: found[1].length > 0,
    };
  });
}

/** The bubble a line goes out in as it is written: the last notation in it the chat can read, or null for none. */
export function bubbleWrittenIn(text: string): BubbleNotationSite | null {
  return (
    bubbleNotationSites(text)
      .filter((site) => !site.escaped && site.unknown === null)
      .at(-1) ?? null
  );
}

/**
 * A line with the bubble's colours taken out of it, and the colours: the bubble's, and that of the writing
 * in it, each null where none is written.
 */
export interface TakenBubble {
  readonly text: string;
  readonly color: string | null;
  readonly ink: string | null;
}

/**
 * Takes the bubble's colour out of a line as it goes out: every notation naming a colour the chat knows
 * leaves the words, the last of them giving the colours, and one written as words loses its backslash. A
 * notation naming a colour the chat does not know stays as it was written, a backslash before it too.
 * The space between a notation at either end of the line and the words goes with it, and a line that
 * says nothing but the notation goes out as it was written, as words, with no colour.
 */
export function takeBubbleNotation(text: string): TakenBubble {
  return withoutNotation(text, true);
}

/**
 * Lifts the bubble's colour out of a line before the rest of it is read, for a command at its start to
 * be read wherever the notation was written: as {@link takeBubbleNotation} takes it, but leaving one
 * written as words as it was, for the line to lose its backslash as it goes out.
 */
export function liftBubbleNotation(text: string): TakenBubble {
  return withoutNotation(text, false);
}

function withoutNotation(text: string, unescape: boolean): TakenBubble {
  let color: string | null = null;
  let ink: string | null = null;
  let out = '';
  let at = 0;
  let opens = false;
  let closes = false;
  for (const site of bubbleNotationSites(text)) {
    if (site.unknown !== null || (site.escaped && !unescape)) continue;
    out += text.slice(at, site.from);
    if (site.escaped) {
      out += text.slice(site.from + 1, site.to);
    } else {
      color = site.color;
      ink = site.ink;
      opens ||= out.trim().length < 1;
      closes = text.slice(site.to).trim().length < 1;
    }
    at = site.to;
  }
  if (color === null) return { text: out + text.slice(at), color: null, ink: null };
  let said = out + text.slice(at);
  if (opens) said = said.trimStart();
  if (closes) said = said.trimEnd();
  return said.length > 0 ? { text: said, color, ink } : { text, color: null, ink: null };
}

/** The notation a button writes for a bubble and, where one is given, the writing in it, in the language the screen is in. */
export function bubbleNotationOf(color: string, language: ChatTagLanguage, ink: string | null = null): string {
  return `[${BUBBLE_NOTATION_NAMES[language][0]}:${color}${ink ? `/${ink}` : ''}]`;
}

/** A line rewritten, and where a place in the line as it was stands in it now. */
export interface RewrittenLine {
  readonly text: string;
  readonly moved: (index: number) => number;
}

/**
 * A line given another bubble by a button: every notation written in it taken out, those naming a
 * colour the chat does not know too, and `notation`, the one for the colour picked, put at its start, or
 * none for a line taken back to its own bubble. One written as words is left as it is.
 */
export function rewriteBubbleNotation(text: string, notation: string): RewrittenLine {
  const sites = bubbleNotationSites(text).filter((site) => !site.escaped);
  let out = '';
  let at = 0;
  for (const site of sites) {
    out += text.slice(at, site.from);
    at = site.to;
  }
  const gone = (index: number) =>
    sites.reduce((sum, site) => sum + Math.max(0, Math.min(index, site.to) - site.from), 0);
  return { text: notation + out + text.slice(at), moved: (index) => notation.length + index - gone(index) };
}
