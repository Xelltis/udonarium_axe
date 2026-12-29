import { decodeInvitePassword, encodeInvitePassword } from '@axe/domain/peer/invite-link';

const HANDHELD_PREFIX = '#hand?';

/**
 * What a phone is for a seat: a second screen of whoever is at the table already (`screen`), who then is one person with
 * two of them, or the only one of somebody who comes in by it (`seat`).
 */
export type HandheldWay = 'screen' | 'seat';

/** What a phone is told by the code it reads: which room, who handed the code out, and the word it is let in by once. */
export interface HandheldLink {
  readonly roomId: string;
  readonly roomName: string;
  /** The key of the room on a room server; empty for SkyWay. */
  readonly roomKey: string;
  readonly password: string;
  /** The user whose seat handed the code out, and answers for it. */
  readonly from: string;
  readonly code: string;
  readonly way: HandheldWay;
  /** Who comes in by it, for a seat of its own. */
  readonly name: string;
}

export function buildHandheldLink(pageUrl: string, link: HandheldLink): string {
  const said = new URLSearchParams({ r: link.roomId, n: link.roomName, f: link.from, c: link.code });
  if (link.roomKey) said.set('k', link.roomKey);
  if (link.password) said.set('p', encodeInvitePassword(link.password, link.roomId + link.roomName));
  if (link.way === 'seat') said.set('s', link.name);
  return `${pageUrl.split('#')[0]}${HANDHELD_PREFIX}${said}`;
}

/** Whether an address opens the page as something held in hand, readable or not. */
export function asksForHandheld(hash: string): boolean {
  return hash.startsWith(HANDHELD_PREFIX);
}

export function parseHandheldLink(hash: string): HandheldLink | null {
  if (!asksForHandheld(hash)) return null;
  const said = new URLSearchParams(hash.slice(HANDHELD_PREFIX.length));
  const [roomId, roomName, from, code] = ['r', 'n', 'f', 'c'].map((key) => said.get(key) ?? '');
  if (!roomId || !roomName || !from || !code) return null;
  const masked = said.get('p') ?? '';
  return {
    roomId,
    roomName,
    roomKey: said.get('k') ?? '',
    password: masked ? decodeInvitePassword(masked, roomId + roomName) : '',
    from,
    code,
    way: said.has('s') ? 'seat' : 'screen',
    name: said.get('s') ?? '',
  };
}
