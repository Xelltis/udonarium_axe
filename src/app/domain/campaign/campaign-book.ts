import type { PieceSheet } from '@axe/domain/campaign/sheet-growth';

/** What stands in a book beside its sessions: somebody met, or a thread of the story to be taken up again. */
export const CAMPAIGN_NOTE_KINDS = ['person', 'thread'] as const;
export type CampaignNoteKind = (typeof CAMPAIGN_NOTE_KINDS)[number];

/** How a note stands: still in the story, settled, or gone from it. */
export const CAMPAIGN_NOTE_STATES = ['open', 'settled', 'gone'] as const;
export type CampaignNoteState = (typeof CAMPAIGN_NOTE_STATES)[number];

export interface CampaignNote {
  readonly id: string;
  readonly kind: CampaignNoteKind;
  readonly name: string;
  readonly word: string;
  readonly state: CampaignNoteState;
  /** Whether it is the keeper's own, left out of a book handed to others. */
  readonly secret: boolean;
}

/** A session played and closed. */
export interface CampaignSession {
  readonly id: string;
  readonly title: string;
  /** When it was played, in milliseconds since the epoch. */
  readonly playedAt: number;
  readonly members: readonly string[];
  readonly recap: string;
  /** The keeper's own words on it, left out of a book handed to others. */
  readonly memo: string;
  /** What the sheets of the players' pieces said as it was closed, for the next one to be measured against. */
  readonly sheets: readonly PieceSheet[];
  /** What the room it was closed on is kept by, or null for one whose room is not here. */
  readonly room: string | null;
}

/** What is written of the session being played, before it is closed. */
export interface CampaignDraft {
  readonly title: string;
  readonly memo: string;
}

/** The record of one campaign, kept by one person in their own browser and told to no room. */
export interface CampaignBook {
  readonly id: string;
  readonly name: string;
  /** When it was last opened, which the list and what is put in a book from the table go by. */
  readonly openedAt: number;
  readonly now: CampaignDraft;
  /** The sessions in the order they were played. */
  readonly sessions: readonly CampaignSession[];
  readonly notes: readonly CampaignNote[];
}

/** How many letters each thing in a book may hold. */
export const CAMPAIGN_LENGTHS = { name: 60, title: 80, member: 40, recap: 20_000, memo: 20_000, word: 400 } as const;
/** The most sessions and notes read out of a file, more than any campaign has. */
const MOST_READ = 1000;

export function newCampaignBook(id: string, name: string, at: number): CampaignBook {
  return { id, name, openedAt: at, now: { title: '', memo: '' }, sessions: [], notes: [] };
}

/** The newest session of a book, or null in one that has none. */
export function lastSessionOf(book: CampaignBook): CampaignSession | null {
  return book.sessions.at(-1) ?? null;
}

/** A book with a session put in the place its day gives it, and nothing left of what was written before it was closed. */
export function withSessionClosed(book: CampaignBook, session: CampaignSession): CampaignBook {
  return { ...book, now: { title: '', memo: '' }, sessions: inOrder([...book.sessions, session]) };
}

export function withSessionChanged(
  book: CampaignBook,
  id: string,
  to: Partial<Omit<CampaignSession, 'id'>>
): CampaignBook {
  return { ...book, sessions: inOrder(book.sessions.map((one) => (one.id === id ? { ...one, ...to } : one))) };
}

export function withoutSession(book: CampaignBook, id: string): CampaignBook {
  return { ...book, sessions: book.sessions.filter((one) => one.id !== id) };
}

/** A book with a note written in, in the place of the one that goes by its id. */
export function withNote(book: CampaignBook, note: CampaignNote): CampaignBook {
  const stands = book.notes.some(({ id }) => id === note.id);
  return {
    ...book,
    notes: stands ? book.notes.map((one) => (one.id === note.id ? note : one)) : [...book.notes, note],
  };
}

export function withoutNote(book: CampaignBook, id: string): CampaignBook {
  return { ...book, notes: book.notes.filter((one) => one.id !== id) };
}

/**
 * A book as it may be handed to the others who play: what happened, who was there and whom they met. The keeper's own
 * words, what they marked as theirs, what the sheets said and every room stay behind.
 */
export function campaignToHandRound(book: CampaignBook): CampaignBook {
  return {
    ...book,
    now: { title: '', memo: '' },
    sessions: book.sessions.map((one) => ({ ...one, memo: '', sheets: [], room: null })),
    notes: book.notes.filter(({ secret }) => !secret),
  };
}

/** Reads a book out of a file, whatever wrote it: null for what is none, and what of it cannot be read left out. */
export function readCampaignBook(value: unknown): CampaignBook | null {
  const book = recordOf(value);
  const name = wordsOf(book['name'], CAMPAIGN_LENGTHS.name).trim();
  if (!isId(book['id']) || !name) return null;
  const now = recordOf(book['now']);
  return {
    id: book['id'],
    name,
    openedAt: timeOf(book['openedAt']),
    now: { title: wordsOf(now['title'], CAMPAIGN_LENGTHS.title), memo: wordsOf(now['memo'], CAMPAIGN_LENGTHS.memo) },
    sessions: inOrder(listOf(book['sessions']).flatMap((one) => readSession(one) ?? [])),
    notes: listOf(book['notes']).flatMap((one) => readNote(one) ?? []),
  };
}

function readSession(value: unknown): CampaignSession | null {
  const session = recordOf(value);
  if (!isId(session['id'])) return null;
  return {
    id: session['id'],
    title: wordsOf(session['title'], CAMPAIGN_LENGTHS.title),
    playedAt: timeOf(session['playedAt']),
    members: listOf(session['members']).flatMap((one) => wordsOf(one, CAMPAIGN_LENGTHS.member) || []),
    recap: wordsOf(session['recap'], CAMPAIGN_LENGTHS.recap),
    memo: wordsOf(session['memo'], CAMPAIGN_LENGTHS.memo),
    sheets: listOf(session['sheets']).flatMap((one) => readSheet(one) ?? []),
    room: isId(session['room']) ? session['room'] : null,
  };
}

function readSheet(value: unknown): PieceSheet | null {
  const sheet = recordOf(value);
  const name = wordsOf(sheet['name'], CAMPAIGN_LENGTHS.name);
  if (!name) return null;
  const numbers = Object.entries(recordOf(sheet['numbers'])).filter(
    (entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1])
  );
  return { name, numbers: Object.fromEntries(numbers) };
}

function readNote(value: unknown): CampaignNote | null {
  const note = recordOf(value);
  const name = wordsOf(note['name'], CAMPAIGN_LENGTHS.name).trim();
  if (!isId(note['id']) || !name) return null;
  return {
    id: note['id'],
    kind: CAMPAIGN_NOTE_KINDS.find((one) => one === note['kind']) ?? 'person',
    name,
    word: wordsOf(note['word'], CAMPAIGN_LENGTHS.word),
    state: CAMPAIGN_NOTE_STATES.find((one) => one === note['state']) ?? 'open',
    secret: note['secret'] === true,
  };
}

function inOrder(sessions: readonly CampaignSession[]): CampaignSession[] {
  return [...sessions].sort((a, b) => a.playedAt - b.playedAt);
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && /^[\w-]{1,64}$/.test(value);
}

function recordOf(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value.slice(0, MOST_READ) : [];
}

function wordsOf(value: unknown, most: number): string {
  return typeof value === 'string' ? value.slice(0, most) : '';
}

function timeOf(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}
