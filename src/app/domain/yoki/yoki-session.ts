import { HANDOUT_LENGTHS } from '@axe/domain/handout/handout-role';

/** What Yoki calls the message a session comes in, and what this page says once it can take one. */
export const YOKI_SESSION = 'yoki:session';
export const AXE_READY = 'axe:ready';

/** How far a day of the zone Yoki keeps its days by stands from the world's. */
const ZONE_OFFSET = '+09:00';

const LONGEST_NAME = 100;
const LONGEST_URL = 2000;
const MOST_PEOPLE = 60;
const MOST_SLOTS = 12;

/** A role of the session: what everybody reads of it, what only its player does, and who it was given to over there. */
export interface YokiSlot {
  readonly pos: number;
  readonly label: string;
  readonly summary: string;
  readonly secret: string;
  readonly assigned: string;
}

/** The sheet somebody handed in for the character they play. */
export interface YokiSheet {
  readonly member: string;
  readonly pc: string;
  readonly url: string;
}

/** A session settled on in Yoki, as its game master's page hands it over. */
export interface YokiSession {
  readonly groupName: string;
  readonly groupUrl: string;
  readonly id: string;
  readonly name: string;
  readonly system: string;
  /** When it begins, in milliseconds since the epoch; null where the day or the time is not settled. */
  readonly at: number | null;
  /** When it ends, as it is written there; empty where that is not said. */
  readonly end: string;
  readonly members: readonly string[];
  readonly slots: readonly YokiSlot[];
  readonly sheets: readonly YokiSheet[];
}

/**
 * Reads a session as another page hands it over. All of it is taken for words and none of it for markup, each cut to
 * the longest it may be, and what is not as it should be is left out. Null for what holds no session.
 */
export function readYokiSession(value: unknown): YokiSession | null {
  const { group, session, slots, sheets } = fieldsOf(value);
  const { id, name, system, date, start, end, members } = fieldsOf(session);
  const read = { id: wordsOf(id), name: wordsOf(name) };
  if (!read.id && !read.name) return null;
  return {
    ...read,
    groupName: wordsOf(fieldsOf(group)['name']),
    groupUrl: addressOf(fieldsOf(group)['url']),
    system: wordsOf(system),
    at: momentOf(wordsOf(date), wordsOf(start)),
    end: /^\d{2}:\d{2}$/.test(wordsOf(end)) ? wordsOf(end) : '',
    members: listOf(members, MOST_PEOPLE).flatMap((one) => wordsOf(one) || []),
    slots: listOf(slots, MOST_SLOTS)
      .map(slotOf)
      .filter(({ label, summary, secret }) => label || summary || secret),
    sheets: listOf(sheets, MOST_PEOPLE)
      .map(sheetOf)
      .filter(({ url }) => url !== ''),
  };
}

function slotOf(value: unknown): YokiSlot {
  const { pos, label, summary, secret, assigned } = fieldsOf(value);
  return {
    pos: typeof pos === 'number' && Number.isInteger(pos) ? pos : 0,
    label: wordsOf(label, HANDOUT_LENGTHS.name),
    summary: wordsOf(summary, HANDOUT_LENGTHS.words),
    secret: wordsOf(secret, HANDOUT_LENGTHS.words),
    assigned: wordsOf(assigned),
  };
}

function sheetOf(value: unknown): YokiSheet {
  const { member, pc, url } = fieldsOf(value);
  return { member: wordsOf(member), pc: wordsOf(pc), url: addressOf(url) };
}

function momentOf(date: string, start: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(start)) return null;
  const at = Date.parse(`${date}T${start}:00${ZONE_OFFSET}`);
  return Number.isFinite(at) ? at : null;
}

function fieldsOf(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function listOf(value: unknown, most: number): unknown[] {
  return Array.isArray(value) ? value.slice(0, most) : [];
}

function wordsOf(value: unknown, most = LONGEST_NAME): string {
  return typeof value === 'string' ? value.trim().slice(0, most) : '';
}

/** An address a page may be opened at, or nothing for any other. */
function addressOf(value: unknown): string {
  const written = wordsOf(value, LONGEST_URL);
  return /^https?:\/\//i.test(written) && URL.canParse(written) ? written : '';
}
