import { scenarioUrlOf } from '@axe/domain/scenario-share/scenario-link';

const WATCH_HASH_PREFIX = '#watch?';

/** The largest replay to be shown that is fetched, in bytes. */
export const MAX_WATCH_BYTES = 300 * 1024 * 1024;

/** The link that shows a replay: the page itself, with where the file lies after its `#`. */
export function buildWatchLink(pageUrl: string, fileUrl: string): string | null {
  const url = scenarioUrlOf(fileUrl);
  return url && `${pageUrl.split('#')[0]}${WATCH_HASH_PREFIX}${new URLSearchParams({ u: url })}`;
}

/** Whether an address asks for a replay to be shown, readable or not. */
export function asksToWatch(hash: string): boolean {
  return hash.startsWith(WATCH_HASH_PREFIX);
}

/** Where the replay lies that an address asks for, or null for one that may not be fetched. */
export function parseWatchLink(hash: string): string | null {
  return asksToWatch(hash)
    ? scenarioUrlOf(new URLSearchParams(hash.slice(WATCH_HASH_PREFIX.length)).get('u') ?? '')
    : null;
}
