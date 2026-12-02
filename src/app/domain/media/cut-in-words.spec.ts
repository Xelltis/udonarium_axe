import {
  CUT_IN_NO_TIME,
  CUT_IN_WORDS,
  cutInClockAt,
  type CutInClockReading,
  fillCutInWords,
  formatCutInSpan,
  formatCutInTimeOfDay,
  hasCutInClockWord,
} from '@axe/domain/media/cut-in-words';

/** A quarter past nine in the evening where the test runs, with some seconds over. */
const EVENING = new Date(2026, 11, 2, 21, 15, 42).getTime();

function fill(text: string, reading: Partial<CutInClockReading> = {}, speakerName: string | null = null): string {
  return fillCutInWords(text, {
    speakerName,
    unknownSpeaker: '？？？',
    clock: () => ({ nowMs: EVENING, elapsedMs: 0, remainingMs: null, ...reading }),
  });
}

describe('the words a cut-in text layer can write', () => {
  describe('how long a time is written', () => {
    it('writes minutes and seconds up to an hour, and hours, minutes and seconds from an hour on', () => {
      expect(formatCutInSpan(0)).toBe('0:00');
      expect(formatCutInSpan(59)).toBe('0:59');
      expect(formatCutInSpan(60)).toBe('1:00');
      expect(formatCutInSpan(599)).toBe('9:59');
      expect(formatCutInSpan(600)).toBe('10:00');
      expect(formatCutInSpan(3599)).toBe('59:59');
      expect(formatCutInSpan(3600)).toBe('1:00:00');
      expect(formatCutInSpan(3661)).toBe('1:01:01');
      expect(formatCutInSpan(36_000 + 59)).toBe('10:00:59');
    });

    it('writes a time below nothing, or one that is not a number, as nothing', () => {
      expect(formatCutInSpan(-5)).toBe('0:00');
      expect(formatCutInSpan(Number.NaN)).toBe('0:00');
    });

    it('writes the time of day as the hours and minutes of a 24-hour clock, each two figures', () => {
      expect(formatCutInTimeOfDay(EVENING)).toBe('21:15');
      expect(formatCutInTimeOfDay(new Date(2026, 0, 1, 9, 5, 59).getTime())).toBe('09:05');
      expect(formatCutInTimeOfDay(new Date(2026, 0, 1, 0, 0, 0).getTime())).toBe('00:00');
      expect(formatCutInTimeOfDay(Number.NaN)).toBe(CUT_IN_NO_TIME);
    });
  });

  describe('what the words telling the time read at a moment', () => {
    const shownAtMs = 1_000_000;

    it('counts from when the cut-in came up, and down to when it closes', () => {
      expect(cutInClockAt(shownAtMs + 2_500, { shownAtMs, playbackMs: 10_000, countsFromMs: shownAtMs })).toEqual({
        nowMs: shownAtMs + 2_500,
        elapsedMs: 2_500,
        remainingMs: 7_500,
      });
    });

    it('stops at nothing either way, rather than going below it', () => {
      const early = cutInClockAt(shownAtMs - 300, { shownAtMs, playbackMs: 10_000, countsFromMs: shownAtMs });
      expect(early.elapsedMs).toBe(0);
      expect(early.remainingMs).toBe(10_000);

      const late = cutInClockAt(shownAtMs + 12_000, { shownAtMs, playbackMs: 10_000, countsFromMs: shownAtMs });
      expect(late.remainingMs).toBe(0);
    });

    it('has no time left to tell for a cut-in that does not close of itself', () => {
      expect(cutInClockAt(shownAtMs + 2_000, { shownAtMs, playbackMs: 0, countsFromMs: shownAtMs }).remainingMs).toBe(
        null
      );
      expect(
        cutInClockAt(shownAtMs + 2_000, { shownAtMs, playbackMs: Number.NaN, countsFromMs: shownAtMs }).remainingMs
      ).toBe(null);
    });

    it('holds the whole time left while it has not begun to run out, as a video still loading, and counts from when it did', () => {
      const loading = cutInClockAt(shownAtMs + 4_000, { shownAtMs, playbackMs: 5_000, countsFromMs: null });
      expect(loading).toEqual({ nowMs: shownAtMs + 4_000, elapsedMs: 4_000, remainingMs: 5_000 });

      const playing = cutInClockAt(shownAtMs + 6_000, {
        shownAtMs,
        playbackMs: 5_000,
        countsFromMs: shownAtMs + 4_000,
      });
      expect(playing.remainingMs).toBe(3_000);
    });
  });

  describe('filling a layer’s words in', () => {
    it('writes how long the cut-in has been up in whole seconds gone', () => {
      expect(fill('{elapsed}', { elapsedMs: 0 })).toBe('0:00');
      expect(fill('{elapsed}', { elapsedMs: 59_999 })).toBe('0:59');
      expect(fill('{elapsed}', { elapsedMs: 60_000 })).toBe('1:00');
      expect(fill('{elapsed}', { elapsedMs: 3_725_000 })).toBe('1:02:05');
    });

    it('writes how long it has left in seconds rounded up, so the last second reads one and nothing comes as it closes', () => {
      expect(fill('{remaining}', { remainingMs: 10_000 })).toBe('0:10');
      expect(fill('{remaining}', { remainingMs: 3_500 })).toBe('0:04');
      expect(fill('{remaining}', { remainingMs: 1 })).toBe('0:01');
      expect(fill('{remaining}', { remainingMs: 0 })).toBe('0:00');
      expect(fill('{remaining}', { remainingMs: 3_600_000 })).toBe('1:00:00');
    });

    it('writes a stand-in for how long is left where the cut-in does not close of itself', () => {
      expect(fill('{remaining}', { remainingMs: null })).toBe('--:--');
    });

    it('writes the time of day of the moment', () => {
      expect(fill('いま {time}')).toBe('いま 21:15');
    });

    it('fills in every word there is, and the same word each time it comes', () => {
      expect(fill('{time} / {elapsed} / {remaining}', { elapsedMs: 61_000, remainingMs: 29_000 })).toBe(
        '21:15 / 1:01 / 0:29'
      );
      expect(fill('{elapsed}〜{elapsed}', { elapsedMs: 5_000 })).toBe('0:05〜0:05');
    });

    it('fills in the speaker’s name along with the clock', () => {
      expect(fill('{character}の手番 残り{remaining}', { remainingMs: 30_000 }, 'ヒロ')).toBe('ヒロの手番 残り0:30');
      expect(fill('{character}、参戦！', {}, '')).toBe('？？？、参戦！');
      expect(fill('{character}、参戦！', {}, null)).toBe('？？？、参戦！');
    });

    it('keeps a word written with its braces doubled as the word itself', () => {
      expect(fill('{{character}} と書く', {}, 'ヒロ')).toBe('{character} と書く');
      expect(fill('{{time}} は {time}')).toBe('{time} は 21:15');
      expect(fill('{{remaining}}')).toBe('{remaining}');
    });

    it('leaves words with none of the words in them as they were, without reading the clock', () => {
      const clock = vi.fn(() => ({ nowMs: EVENING, elapsedMs: 0, remainingMs: null }));
      const values = { speakerName: 'ヒロ', unknownSpeaker: '？？？', clock };

      expect(fillCutInWords('ドンッ！', values)).toBe('ドンッ！');
      expect(fillCutInWords('{character}、参戦！', values)).toBe('ヒロ、参戦！');
      expect(fillCutInWords('{{time}}', values)).toBe('{time}');
      expect(clock).not.toHaveBeenCalled();

      fillCutInWords('{time} {elapsed} {remaining}', values);
      expect(clock).toHaveBeenCalledTimes(1);
    });

    it('leaves a word it does not know as it was typed, as a newer version’s words show on this one', () => {
      expect(fill('{date} {weather} {{foo}} {Time} { time } {time', { elapsedMs: 5_000 })).toBe(
        '{date} {weather} {{foo}} {Time} { time } {time'
      );
      expect(fill('{date} {elapsed}', { elapsedMs: 5_000 })).toBe('{date} 0:05');
    });

    it('lists every word it fills in', () => {
      expect(Object.values(CUT_IN_WORDS)).toEqual(['{character}', '{time}', '{elapsed}', '{remaining}']);
    });
  });

  describe('whether a layer’s words tell the time', () => {
    it('says so for each word telling the time', () => {
      expect(hasCutInClockWord('いま {time}')).toBe(true);
      expect(hasCutInClockWord('{elapsed}経過')).toBe(true);
      expect(hasCutInClockWord('残り{remaining}')).toBe(true);
      expect(hasCutInClockWord('{{time}} {remaining}')).toBe(true);
    });

    it('says not for words without one, the speaker’s name alone, a word kept as itself, or a word it does not know', () => {
      expect(hasCutInClockWord('ドンッ！')).toBe(false);
      expect(hasCutInClockWord('{character}、参戦！')).toBe(false);
      expect(hasCutInClockWord('{{time}} と書く')).toBe(false);
      expect(hasCutInClockWord('{date} {Time}')).toBe(false);
      expect(hasCutInClockWord('')).toBe(false);
    });
  });
});
