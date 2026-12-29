/** A session as it is handed on to a calendar or a chat somewhere else. */
export interface SessionTime {
  readonly title: string;
  readonly at: number;
  /** How long it is put down for, in minutes. */
  readonly minutes: number;
  /** Tells it from any other in a calendar, so that the same one taken in twice stands there once. */
  readonly id: string;
}

const MINUTE_MS = 60_000;
/** The longest a line of a calendar file may be before it is folded, in bytes. */
const LINE_BYTES = 75;

/** A calendar file holding the session, in UTC, which every calendar shows in its reader's own zone. */
export function calendarFileOf(session: SessionTime, now: number): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Udonarium Axe//Schedule//JA',
    'BEGIN:VEVENT',
    `UID:${session.id}@udonarium-axe`,
    `DTSTAMP:${stampOf(now)}`,
    `DTSTART:${stampOf(session.at)}`,
    `DTEND:${stampOf(endOf(session))}`,
    `SUMMARY:${escaped(session.title)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(folded).join('\r\n')}\r\n`;
}

/** The page of Google Calendar that puts the session down, for its reader to look over and save. */
export function googleCalendarUrlOf(session: SessionTime): string {
  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: session.title,
    dates: `${stampOf(session.at)}/${stampOf(endOf(session))}`,
  });
  return `https://calendar.google.com/calendar/render?${query}`;
}

/** The words to paste in Discord, which shows the time in the zone of whoever reads it and how long there is to it. */
export function discordWordsOf({ title, at }: SessionTime): string {
  const seconds = Math.floor(at / 1000);
  return `**${title}** <t:${seconds}:F>（<t:${seconds}:R>）`;
}

function endOf({ at, minutes }: SessionTime): number {
  return at + minutes * MINUTE_MS;
}

function stampOf(at: number): string {
  return new Date(at).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
}

function escaped(words: string): string {
  return words.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
}

/** Folds a line longer than a calendar file may hold, never within a letter. */
function folded(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let part = '';
  for (const letter of line) {
    if (encoder.encode(part + letter).length > LINE_BYTES - (parts.length > 0 ? 1 : 0)) {
      parts.push(part);
      part = '';
    }
    part += letter;
  }
  return [...parts, part].join('\r\n ');
}
