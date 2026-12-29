const PLAY_HASH_PREFIX = '#play?';

/** The largest scenario that is fetched or written out, in bytes. */
export const MAX_SCENARIO_BYTES = 100 * 1024 * 1024;

/** A scenario to be fetched and started on, as the address of the page asks for it. */
export interface ScenarioLink {
  /** Where the zip is fetched from. */
  readonly url: string;
  /** How large whoever wrote the link found it, in bytes; null where the link does not say. */
  readonly size: number | null;
  /** The hash the file had when it was put on a list, for one picked there; missing for a link. */
  readonly sha256?: string;
}

/** The link that starts a scenario: the page itself, with where the zip lies and how large it is after its `#`. */
export function buildScenarioLink(pageUrl: string, link: ScenarioLink): string {
  const query = new URLSearchParams({ u: link.url });
  if (link.size !== null) query.set('s', `${link.size}`);
  return `${pageUrl.split('#')[0]}${PLAY_HASH_PREFIX}${query}`;
}

/** Reads what a page is asked to start on, or null where its address asks for no scenario or for one it may not fetch. */
export function parseScenarioLink(hash: string): ScenarioLink | null {
  if (!hash.startsWith(PLAY_HASH_PREFIX)) return null;
  const query = new URLSearchParams(hash.slice(PLAY_HASH_PREFIX.length));
  const url = scenarioUrlOf(query.get('u') ?? '');
  if (url === null) return null;
  const size = Number(query.get('s'));
  return { url, size: Number.isSafeInteger(size) && size > 0 ? size : null };
}

/** Whether an address asks for a scenario at all, readable or not. */
export function asksForScenario(hash: string): boolean {
  return hash.startsWith(PLAY_HASH_PREFIX);
}

/**
 * The address a scenario is fetched from, as somebody wrote it: over https, or from this machine while something is
 * tried out, and with no name or password in it. Null for any other.
 *
 * The page GitHub shows a file of a repository on is turned into where the file itself is read, as the first is what
 * a browser's address bar gives to copy.
 */
export function scenarioUrlOf(written: string): string | null {
  let url: URL;
  try {
    url = new URL(written.trim());
  } catch {
    return null;
  }
  const local = url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
  if ((url.protocol !== 'https:' && !local) || url.username !== '' || url.password !== '') return null;
  const file = /^\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/.exec(url.pathname);
  if (url.hostname === 'github.com' && file) {
    return `https://raw.githubusercontent.com/${file[1]}/${file[2]}/${file[3]}`;
  }
  url.hash = '';
  return url.href;
}

/** Whether an address is a file of a GitHub release, which a browser is not let read from another site's page. */
export function isReleaseFile(url: string): boolean {
  return /^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\/(?:latest\/)?download\//.test(url);
}

/** The site an address lies on, as a reader is told it. */
export function siteOf(url: string): string {
  return new URL(url).host;
}
