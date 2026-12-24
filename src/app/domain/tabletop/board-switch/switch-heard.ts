import type { SwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import {
  isSwitchRecord,
  readSwitchText,
  readSwitchWord,
  switchLeftOver,
} from '@axe/domain/tabletop/board-switch/switch-read';

/**
 * Whose lines a switch listens to: `any` line said, a dice bot's answer to a roll alone (`dice`), or
 * what a game master says alone (`master`), the lines the switches the master set up say among them.
 */
export const SWITCH_HEARD_FROM = ['any', 'dice', 'master'] as const;

export type SwitchHeardFrom = (typeof SWITCH_HEARD_FROM)[number];

/** Where in a line a word has to stand: anywhere `inside` it, at its `end`, or as the `whole` of it. */
export const SWITCH_WORD_MATCHES = ['inside', 'end', 'whole'] as const;

export type SwitchWordMatch = (typeof SWITCH_WORD_MATCHES)[number];

/** As many words as one switch listens for. */
export const MAX_SWITCH_WORDS = 20;

/** As long as one word a switch listens for may be, in characters. */
export const MAX_SWITCH_WORD_LENGTH = 500;

/** One thing a switch listens for in what is said, and what it does as it hears it. */
export interface SwitchWord {
  /** What is listened for, as it is written: spaces, widths of letters and cases told apart. */
  text: string;
  match: SwitchWordMatch;
  /** What is done as this is heard. None does what the switch does when it is pressed. */
  actions: SwitchAction[];
  /** Whatever a newer version wrote on the word and this one cannot read, kept as it came. */
  extra: Record<string, unknown>;
}

/** What a switch listens for, where it goes off as a line is heard. */
export interface SwitchHeard {
  from: SwitchHeardFrom;
  /** The chat tab it listens to, by identifier. Empty listens to every tab the players may read. */
  tab: string;
  words: SwitchWord[];
  /** Whatever a newer version wrote beside the words and this one cannot read, kept as it came. */
  extra: Record<string, unknown>;
}

/** What a switch that has never listened listens for: any line in any tab, and no words yet. */
export function noSwitchHeard(): SwitchHeard {
  return { from: 'any', tab: '', words: [], extra: {} };
}

/** A fresh word to listen for, found anywhere in a line, with nothing of its own to do yet. */
export function newSwitchWord(text = ''): SwitchWord {
  return { text: text.slice(0, MAX_SWITCH_WORD_LENGTH), match: 'inside', actions: [], extra: {} };
}

/** Whether a word is listened for at all, which one with nothing but blanks in it is not. */
export function isSwitchWordHeard(word: Pick<SwitchWord, 'text'>): boolean {
  return word.text.trim().length > 0;
}

/** Whether anything has been written about what a switch listens for, so that it is worth keeping. */
export function isSwitchHeardWritten(heard: SwitchHeard): boolean {
  return heard.words.length > 0 || heard.from !== 'any' || heard.tab.length > 0 || Object.keys(heard.extra).length > 0;
}

/**
 * The words added to those a switch listens for: a line of the text given apiece, the blank ones left
 * out, until it listens for as many as it may. They go after the word at the place given, or in its
 * stead where nothing has been written on it, and at the end where no place is given. This is how the
 * rows of a dice table are put in at once.
 */
export function withPastedWords(words: readonly SwitchWord[], pasted: string, at = words.length): SwitchWord[] {
  const held = words[at];
  const blank = held !== undefined && !isSwitchWordHeard(held) && held.actions.length < 1;
  const before = words.slice(0, blank ? at : at + 1);
  const after = words.slice(at + 1);
  const added = pasted
    .split(/\r\n?|\n/)
    .filter((line) => line.trim().length > 0)
    .slice(0, MAX_SWITCH_WORDS - before.length - after.length)
    .map((line) => newSwitchWord(line));
  return [...before, ...added, ...after];
}

/**
 * Whether a word says the same as one written before it, and so is never heard on its own: of two
 * words written alike the first that fits a line answers it.
 */
export function repeatsEarlierWord(words: readonly SwitchWord[], at: number): boolean {
  const word = words[at];
  if (!word || !isSwitchWordHeard(word)) return false;
  return words.slice(0, at).some((earlier) => earlier.text === word.text);
}

/**
 * What a switch does for the words a line was heard as, list after list in the order the words are
 * written: what each word does on its own, and for the first with nothing of its own what the switch
 * does as it is pressed, once however many of them there are.
 */
export function listsHeardFor(
  words: readonly SwitchWord[],
  usual: readonly SwitchAction[]
): (readonly SwitchAction[])[] {
  const plain = words.find((word) => word.actions.length < 1);
  return words.flatMap((word) => (word.actions.length > 0 ? [word.actions] : word === plain ? [usual] : []));
}

const WORD_KEYS = ['text', 'match', 'do'];
const HEARD_KEYS = ['from', 'tab', 'words', 'off', 'steps', 'offSteps'];

/** What a switch listens for, read from what was stored, each word's own actions read by the reader given. */
export function readSwitchHeard(raw: unknown, readList: (list: unknown) => SwitchAction[]): SwitchHeard {
  if (!isSwitchRecord(raw)) return noSwitchHeard();
  const words = Array.isArray(raw['words']) ? raw['words'] : [];
  return {
    from: readSwitchWord(raw['from'], SWITCH_HEARD_FROM),
    tab: readSwitchText(raw['tab']),
    words: words
      .filter(isSwitchRecord)
      .slice(0, MAX_SWITCH_WORDS)
      .map((word) => ({
        text: readSwitchText(word['text']).slice(0, MAX_SWITCH_WORD_LENGTH),
        match: readSwitchWord(word['match'], SWITCH_WORD_MATCHES),
        actions: readList(word['do']),
        extra: switchLeftOver(word, WORD_KEYS),
      })),
    extra: switchLeftOver(raw, HEARD_KEYS),
  };
}

/** What a switch listens for, as it is stored, each word's own actions written by the writer given. */
export function writeSwitchHeard(
  heard: SwitchHeard,
  writeList: (actions: readonly SwitchAction[]) => Record<string, unknown>[]
): Record<string, unknown> {
  return {
    ...heard.extra,
    from: heard.from,
    tab: heard.tab,
    words: heard.words.slice(0, MAX_SWITCH_WORDS).map((word) => ({
      ...word.extra,
      text: word.text.slice(0, MAX_SWITCH_WORD_LENGTH),
      match: word.match,
      do: writeList(word.actions),
    })),
  };
}
