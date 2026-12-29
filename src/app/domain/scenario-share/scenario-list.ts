import { aboutFrom, type ScenarioAbout } from '@axe/domain/scenario-share/scenario-about';
import { type ScenarioLink, scenarioUrlOf } from '@axe/domain/scenario-share/scenario-link';

/** The list a deployment shows unless its config names another. */
export const DEFAULT_LIST_URL = 'https://xelltis.github.io/udonarium_axe/scenarios/index.json';
const FORMAT = 'axe-scenario-list';
/** The most scenarios taken from one list; whatever stands after them is passed over. */
export const MOST_LISTED = 500;

/** A scenario on a list: what goes on its cover, where it is fetched from and how it is told to be the same still. */
export interface ListedScenario {
  readonly about: ScenarioAbout;
  readonly link: ScenarioLink & { readonly sha256: string };
  /** Where the picture of its cover is, which has to be on the site of the list itself; empty for none. */
  readonly cover: string;
}

/** What a list is narrowed by; a part left empty narrows nothing. */
export interface ListWish {
  /** Words that all stand somewhere in what is said of it. */
  readonly words: string;
  /** How many play it besides the game master. */
  readonly players: number | null;
  /** The most minutes there are for it. */
  readonly minutes: number | null;
}

export const NO_WISH: ListWish = { words: '', players: null, minutes: null };

/**
 * Where the list of scenarios is, as the config of the deployment has it: `scenarios.url`, the app's own list where it
 * is not written, and null where it is written empty or cannot be used, which shows no list.
 */
export function listUrlOf(config: unknown): string | null {
  const scenarios = (config as { scenarios?: { url?: unknown } } | null | undefined)?.scenarios;
  if (scenarios?.url === undefined) return DEFAULT_LIST_URL;
  return typeof scenarios.url === 'string' ? scenarioUrlOf(scenarios.url) : null;
}

/**
 * Reads a list of scenarios, or null where it is none. One that says no title, no place it can be fetched from or no
 * hash of its file is passed over, so that one written wrong takes none of the others with it. Places are read from
 * where the list itself lies, so that one put beside it is named by its file alone.
 */
export function readScenarioList(json: string, listUrl: string): ListedScenario[] | null {
  let held: unknown;
  try {
    held = JSON.parse(json);
  } catch {
    return null;
  }
  const { format, scenarios } = (held ?? {}) as { format?: unknown; scenarios?: unknown };
  if (format !== FORMAT || !Array.isArray(scenarios)) return null;
  return scenarios.slice(0, MOST_LISTED).flatMap((entry: unknown) => listedFrom(entry, listUrl) ?? []);
}

/** The scenarios that fit what is wished for, in the order of the list. */
export function fittingScenarios(list: readonly ListedScenario[], wish: ListWish): ListedScenario[] {
  const words = wish.words.normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter(({ about }) => {
    const { players, minutes } = about;
    if (wish.players !== null && players && (wish.players < players.min || wish.players > players.max)) return false;
    if (wish.minutes !== null && minutes && minutes.min > wish.minutes) return false;
    const said = [about.title, about.author, about.summary, about.system, about.warnings]
      .join('\n')
      .normalize('NFKC')
      .toLowerCase();
    return words.every((word) => said.includes(word));
  });
}

function listedFrom(entry: unknown, listUrl: string): ListedScenario | null {
  if (typeof entry !== 'object' || entry === null) return null;
  const said = entry as Readonly<Record<string, unknown>>;
  const about = aboutFrom(said);
  const url = placeOf(said['url'], listUrl);
  const sha256 = typeof said['sha256'] === 'string' ? said['sha256'].toLowerCase() : '';
  if (!about.title || !url || !/^[0-9a-f]{64}$/.test(sha256)) return null;
  const size = said['size'];
  return {
    about: { ...about, cover: '', firstScene: '' },
    link: { url, size: Number.isSafeInteger(size) && (size as number) > 0 ? (size as number) : null, sha256 },
    cover: besideList(said['cover'], listUrl),
  };
}

function placeOf(written: unknown, listUrl: string): string | null {
  if (typeof written !== 'string' || written === '') return null;
  try {
    return scenarioUrlOf(new URL(written, listUrl).href);
  } catch {
    return null;
  }
}

/** A picture on the site of the list, as looking through a list is to ask nothing of any other. */
function besideList(written: unknown, listUrl: string): string {
  const url = placeOf(written, listUrl);
  return url !== null && new URL(url).origin === new URL(listUrl).origin ? url : '';
}
