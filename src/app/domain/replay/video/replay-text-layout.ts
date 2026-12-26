import { clamp } from '@axe/core/util/clamp';
import { breakIntoLines, type LineMeasure } from '@axe/core/util/line-break';

/** How wide a run of text is drawn, in the units the layout is given its width in. */
export type ReplayTextMeasure = LineMeasure;

/** One page of a subtitle: the lines shown together, and how many characters they hold. */
export interface ReplayTextPage {
  lines: string[];
  charCount: number;
}

/**
 * Lays a subtitle out in lines no wider than `maxWidth`, gathered into pages of `maxLines`.
 *
 * Japanese and Chinese may break between any two characters, kept from starting a line with a
 * closing bracket or a stop and from ending one with an opening bracket (kinsoku). Words in
 * alphabetic scripts and in Hangul are kept whole, breaking at spaces, so a mixed line breaks each
 * part its own way. A word wider than a whole line is broken where it must. Line breaks in the text
 * are kept. Nothing is cut off: text beyond one page goes on to the next.
 */
export function layoutReplayText(
  text: string,
  measure: ReplayTextMeasure,
  maxWidth: number,
  maxLines: number
): ReplayTextPage[] {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
    lines.push(...breakIntoLines(paragraph.trimEnd(), measure, maxWidth));
  }
  while (lines.length > 1 && lines[lines.length - 1].length < 1) lines.pop();

  const pages: ReplayTextPage[] = [];
  const perPage = Math.max(1, maxLines);
  for (let start = 0; start < lines.length; start += perPage) {
    const chunk = lines.slice(start, start + perPage);
    pages.push({ lines: chunk, charCount: chunk.reduce((sum, line) => sum + [...line].length, 0) });
  }
  return pages.length > 0 ? pages : [{ lines: [''], charCount: 0 }];
}

/** How fast a language is read, in characters a second, for subtitles that stay long enough. */
const CHARS_PER_SECOND: Readonly<Record<string, number>> = {
  ja: 7,
  ko: 9,
  en: 15,
  'zh-Hans': 7,
  'zh-Hant': 7,
};

export const REPLAY_PAGE_MIN_MS = 1_800;
export const REPLAY_PAGE_MAX_MS = 9_000;
const REPLAY_PAGE_BASE_MS = 800;

/**
 * How long a page of a subtitle stays: a moment to find it, and time to read its characters at
 * the pace of the language, never shorter than a glance nor longer than a long look. `speed`
 * scales the reading pace (2 reads twice as fast).
 */
export function replayPageDurationMs(page: ReplayTextPage, lang: string, speed = 1): number {
  const perSecond = (CHARS_PER_SECOND[lang] ?? CHARS_PER_SECOND['ja']) * Math.max(0.25, speed);
  const ms = REPLAY_PAGE_BASE_MS + (page.charCount / perSecond) * 1000;
  return Math.round(clamp(ms, REPLAY_PAGE_MIN_MS, REPLAY_PAGE_MAX_MS));
}
