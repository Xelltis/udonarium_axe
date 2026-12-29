const DOOR_PREFIX = '#from-yoki?';
/** The way the two hand a session over that this app knows. */
const DOOR_VERSION = 1;
const LONGEST_NONCE = 100;
/** Where a page may lie that is not read over a line others could listen in on. */
const HERE = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Whose page opened this one to hand it a session, and the word it is known by. */
export interface YokiDoor {
  readonly origin: string;
  readonly nonce: string;
}

/** Whether an address asks for a session of Yoki to be taken in, readable or not. */
export function asksForYoki(hash: string): boolean {
  return hash.startsWith(DOOR_PREFIX);
}

/** What such an address says; `newer` for a way of handing over this app does not know, and null for one that says nothing. */
export function parseYokiDoor(hash: string): YokiDoor | 'newer' | null {
  if (!asksForYoki(hash)) return null;
  const said = new URLSearchParams(hash.slice(DOOR_PREFIX.length));
  if (Number(said.get('v')) > DOOR_VERSION) return 'newer';
  const origin = originIn(said.get('o') ?? '');
  const nonce = said.get('n') ?? '';
  return origin && nonce && nonce.length <= LONGEST_NONCE ? { origin, nonce } : null;
}

/** An origin as it was written, or null for what is none, or one no session is taken from. */
function originIn(written: string): string | null {
  try {
    const { origin, protocol, hostname } = new URL(written);
    if (protocol !== 'https:' && !(protocol === 'http:' && HERE.has(hostname))) return null;
    return origin === written ? origin : null;
  } catch {
    return null;
  }
}
