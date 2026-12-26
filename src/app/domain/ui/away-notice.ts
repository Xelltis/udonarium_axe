import { foldForSearch } from '@axe/core/util/search-fold';
import type { ChatMessage } from '@axe/domain/chat/chat-message';

/** What a browser notice may tell of while the reader looks elsewhere, in the order it is listed. */
export const AWAY_NOTICE_KINDS = ['turn', 'whisper', 'called', 'asked', 'lines'] as const;

/**
 * One of them: the turn of the reader's own character; a whisper to the reader; a line with their name
 * or their character's in it; a roll call, a vote or an alarm that is for them; and any line at all.
 */
export type AwayNoticeKind = (typeof AWAY_NOTICE_KINDS)[number];

/** What the reader chose to be told of while they look elsewhere, kept in their browser. */
export interface AwayNoticeSetting {
  /** Whether the title of the page counts the lines that came meanwhile. */
  readonly title: boolean;
  /** Whether the browser shows a notice for each kind chosen. */
  readonly browser: boolean;
  readonly kinds: Readonly<Record<AwayNoticeKind, boolean>>;
}

export const DEFAULT_AWAY_NOTICE: AwayNoticeSetting = {
  title: true,
  browser: false,
  kinds: { turn: true, whisper: true, called: true, asked: true, lines: false },
};

/** Reads a setting back, each part that cannot be read as it is to begin with. */
export function parseAwayNotice(stored: string | null): AwayNoticeSetting {
  let raw: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(stored ?? '{}');
    if (typeof parsed === 'object' && parsed !== null) raw = parsed as Record<string, unknown>;
  } catch {
    return DEFAULT_AWAY_NOTICE;
  }
  const flag = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);
  const kinds = (typeof raw['kinds'] === 'object' && raw['kinds'] !== null ? raw['kinds'] : {}) as Record<
    string,
    unknown
  >;
  return {
    title: flag(raw['title'], DEFAULT_AWAY_NOTICE.title),
    browser: flag(raw['browser'], DEFAULT_AWAY_NOTICE.browser),
    kinds: Object.fromEntries(
      AWAY_NOTICE_KINDS.map((kind) => [kind, flag(kinds[kind], DEFAULT_AWAY_NOTICE.kinds[kind])])
    ) as Record<AwayNoticeKind, boolean>,
  };
}

/** The shortest name looked for in a line: one letter turns up in words that call nobody. */
const LEAST_NAME_LENGTH = 2;

/** Whether a text has one of the names in it, whatever width or case either is written in. */
export function callsByName(text: string, names: readonly string[]): boolean {
  const said = foldForSearch(text);
  return names.some((name) => {
    const called = foldForSearch(name.trim());
    return [...called].length >= LEAST_NAME_LENGTH && said.includes(called);
  });
}

/**
 * What a line said by somebody else is to a reader who looks elsewhere: a whisper to them, a call by
 * name, or a line as any other. Whether the reader may read it at all is asked before.
 */
export function awayKindOfLine(line: Pick<ChatMessage, 'isDirect' | 'text'>, names: readonly string[]): AwayNoticeKind {
  if (line.isDirect) return 'whisper';
  return callsByName(line.text ?? '', names) ? 'called' : 'lines';
}

/** The title of the page with how many lines came unseen before it, as `(3) Udonarium Axe`. */
export function titleWithUnseen(title: string, unseen: number): string {
  return unseen > 0 ? `(${unseen > 99 ? '99+' : unseen}) ${title}` : title;
}

/** How many letters of a line a notice shows. */
const NOTICE_TEXT_LENGTH = 80;

/** The words of a line as a notice shows them: on one line, and cut short past a length. */
export function noticeTextOf(text: string): string {
  const letters = [...text.replace(/\s+/g, ' ').trim()];
  return letters.length > NOTICE_TEXT_LENGTH
    ? `${letters.slice(0, NOTICE_TEXT_LENGTH - 1).join('')}…`
    : letters.join('');
}
