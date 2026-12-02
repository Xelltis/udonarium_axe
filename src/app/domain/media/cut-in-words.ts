/**
 * The words a cut-in's text layer can write to have something put in their place as it plays: the
 * name of whoever it is played for, and a clock and a timer.
 *
 * The stage that shows a cut-in and the replay video that draws one both read a layer's words
 * through here, so what each word reads, and how it is written out, is the same on both. A word
 * written with its braces doubled stays as itself, for words that mean it; any other word in braces
 * is left as it was typed, which is how a version that does not know a word shows it.
 */

/** Each word a text layer can write, as it is written. */
export const CUT_IN_WORDS = {
  /** The name of whoever the cut-in is played for. */
  character: '{character}',
  /** The time of day, as the hours and minutes of a 24-hour clock. */
  time: '{time}',
  /** How long the cut-in has been up. */
  elapsed: '{elapsed}',
  /** How long until the cut-in closes of itself. */
  remaining: '{remaining}',
} as const;

type CutInWord = keyof typeof CUT_IN_WORDS;

const CLOCK_WORDS: ReadonlySet<string> = new Set<CutInWord>(['time', 'elapsed', 'remaining']);

const WORD_NAMES = Object.keys(CUT_IN_WORDS).join('|');

/** A word as written, or the same with its braces doubled; the first group is the doubled one's name. */
const WORD_PATTERN = new RegExp(`\\{\\{(${WORD_NAMES})\\}\\}|\\{(${WORD_NAMES})\\}`, 'g');

/** What a word telling the time reads where there is no time to tell, as a cut-in that does not close of itself. */
export const CUT_IN_NO_TIME = '--:--';

/** When a cut-in came up and how long it stays, which its words telling the time are read against. */
export interface CutInClockSpan {
  /** When it came up, in ms since the epoch. */
  readonly shownAtMs: number;
  /** How long it stays up, in ms; 0 where it stays until something takes it away. */
  readonly playbackMs: number;
  /**
   * When its time to stay up began to run out, on the same clock: as it came up, or for a video as
   * the video began to play; null while it has not begun.
   */
  readonly countsFromMs: number | null;
}

/** What the words telling the time read at one moment of a cut-in. */
export interface CutInClockReading {
  /** The moment, in ms since the epoch. */
  readonly nowMs: number;
  /** How long the cut-in has been up by then, never below 0. */
  readonly elapsedMs: number;
  /** How long until it closes of itself, never below 0; null where it does not. */
  readonly remainingMs: number | null;
}

/** What the words telling the time read at `nowMs` of a cut-in that came up and stays as `span` says. */
export function cutInClockAt(nowMs: number, span: CutInClockSpan): CutInClockReading {
  const elapsedMs = Math.max(0, finite(nowMs - span.shownAtMs));
  if (!(span.playbackMs > 0) || !Number.isFinite(span.playbackMs)) return { nowMs, elapsedMs, remainingMs: null };
  const usedMs = span.countsFromMs === null ? 0 : Math.max(0, finite(nowMs - span.countsFromMs));
  return { nowMs, elapsedMs, remainingMs: Math.max(0, span.playbackMs - usedMs) };
}

/** The hours and minutes of a moment on a 24-hour clock where it is read, as `21:05`. */
export function formatCutInTimeOfDay(ms: number): string {
  if (!Number.isFinite(ms)) return CUT_IN_NO_TIME;
  const date = new Date(ms);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** A length of time in whole seconds, as `m:ss`, or `h:mm:ss` from an hour on. */
export function formatCutInSpan(seconds: number): string {
  const whole = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${minutes}:${pad(rest)}`;
}

/** What a text layer's words are filled in with. */
export interface CutInWordValues {
  /** The name `{character}` reads as; empty or none for nobody. */
  readonly speakerName: string | null | undefined;
  /** What `{character}` reads as for nobody. */
  readonly unknownSpeaker: string;
  /** What the words telling the time read, asked for only where the words have one. */
  readonly clock: () => CutInClockReading;
}

/**
 * A text layer's words with each word put in: the speaker's name, the time of day, how long the
 * cut-in has been up in whole seconds gone, and how long it has left in seconds rounded up, so the
 * last second reads `0:01` and `0:00` comes as it closes.
 */
export function fillCutInWords(text: string, values: CutInWordValues): string {
  if (!text.includes('{')) return text;
  let reading: CutInClockReading | null = null;
  const clock = () => (reading ??= values.clock());
  return text.replace(WORD_PATTERN, (_written: string, doubled: string | undefined, word: string | undefined) => {
    if (doubled) return CUT_IN_WORDS[doubled as CutInWord];
    switch (word as CutInWord) {
      case 'character':
        return values.speakerName ? values.speakerName : values.unknownSpeaker;
      case 'time':
        return formatCutInTimeOfDay(clock().nowMs);
      case 'elapsed':
        return formatCutInSpan(clock().elapsedMs / 1000);
      case 'remaining': {
        const remainingMs = clock().remainingMs;
        return remainingMs === null ? CUT_IN_NO_TIME : formatCutInSpan(Math.ceil(remainingMs / 1000));
      }
    }
  });
}

/** Whether a text layer's words have a word telling the time, which only then need drawing again as time passes. */
export function hasCutInClockWord(text: string): boolean {
  if (!text.includes('{')) return false;
  for (const [, , word] of text.matchAll(WORD_PATTERN)) {
    if (word && CLOCK_WORDS.has(word)) return true;
  }
  return false;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}
