/** The entry a scenario handed round keeps what is said of it in, beside the room it is saved as. */
export const SCENARIO_ABOUT_ENTRY = 'scenario.json';
const FORMAT = 'axe-scenario';
const VERSION = 1;

export const MAX_TITLE_LENGTH = 60;
export const MAX_SUMMARY_LENGTH = 400;
/** How long any other line said of a scenario may be. */
export const MAX_LINE_LENGTH = 120;
const MOST_PLAYERS = 20;
const MOST_MINUTES = 60 * 24;

/** What is said of a scenario on its cover, before anything in it is shown. */
export interface ScenarioAbout {
  readonly title: string;
  readonly author: string;
  readonly summary: string;
  /** How many play it besides the game master, from and to; null where it is not said. */
  readonly players: { readonly min: number; readonly max: number } | null;
  /** About how long it takes, in minutes, from and to; null where it is not said. */
  readonly minutes: { readonly min: number; readonly max: number } | null;
  /** The rules it is played by, as its author calls them. */
  readonly system: string;
  readonly language: string;
  /** What in it some may not want to meet. */
  readonly warnings: string;
  /** What may be done with it, such as whether a stream of it may be shown. */
  readonly terms: string;
  /** The picture on its cover, by the identifier the zip keeps it under; empty for none. */
  readonly cover: string;
  /** The scene set out first, by identifier; empty for none. */
  readonly firstScene: string;
}

export const BLANK_ABOUT: ScenarioAbout = {
  title: '',
  author: '',
  summary: '',
  players: null,
  minutes: null,
  system: '',
  language: '',
  warnings: '',
  terms: '',
  cover: '',
  firstScene: '',
};

/** Writes what is said of a scenario as the entry of its zip. */
export function writeScenarioAbout(about: ScenarioAbout): string {
  return `${JSON.stringify({ format: FORMAT, version: VERSION, ...about }, null, 2)}\n`;
}

/**
 * Reads what a zip says of the scenario in it, or null where it is no such entry. It was written by somebody else, so
 * each part is held to its kind and its length, one that is neither being left blank, and what a later version adds is
 * passed over.
 */
export function readScenarioAbout(json: string): ScenarioAbout | null {
  let held: unknown;
  try {
    held = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof held !== 'object' || held === null || (held as { format?: unknown }).format !== FORMAT) return null;
  return aboutFrom(held as Readonly<Record<string, unknown>>);
}

/** What is said of a scenario in fields somebody else wrote, each held to its kind and its length. */
export function aboutFrom(said: Readonly<Record<string, unknown>>): ScenarioAbout {
  return {
    title: lineOf(said['title'], MAX_TITLE_LENGTH),
    author: lineOf(said['author']),
    summary: wordsOf(said['summary'], MAX_SUMMARY_LENGTH),
    players: spanOf(said['players'], MOST_PLAYERS),
    minutes: spanOf(said['minutes'], MOST_MINUTES),
    system: lineOf(said['system']),
    language: lineOf(said['language']),
    warnings: lineOf(said['warnings']),
    terms: wordsOf(said['terms'], MAX_SUMMARY_LENGTH),
    cover: lineOf(said['cover']),
    firstScene: lineOf(said['firstScene']),
  };
}

function wordsOf(value: unknown, longest: number): string {
  return typeof value === 'string' ? [...value.trim()].slice(0, longest).join('') : '';
}

function lineOf(value: unknown, longest = MAX_LINE_LENGTH): string {
  return wordsOf(typeof value === 'string' ? value.replace(/\s+/g, ' ') : value, longest);
}

function spanOf(value: unknown, most: number): { min: number; max: number } | null {
  const { min, max } = (value ?? {}) as { min?: unknown; max?: unknown };
  const counts = (count: unknown): count is number =>
    typeof count === 'number' && Number.isInteger(count) && count >= 1 && count <= most;
  if (!counts(min) || !counts(max)) return null;
  return { min: Math.min(min, max), max: Math.max(min, max) };
}
