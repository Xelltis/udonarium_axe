import {
  calendarFileOf,
  discordWordsOf,
  googleCalendarUrlOf,
  type SessionTime,
} from '@axe/domain/schedule/schedule-handout';

const SESSION: SessionTime = {
  title: '霧の港, 第4回; つづき',
  at: Date.UTC(2027, 0, 9, 12, 0),
  minutes: 180,
  id: 'poll-1',
};

describe('a session handed on', () => {
  it('is written for a calendar in UTC, with what the format keeps for itself escaped', () => {
    const file = calendarFileOf(SESSION, Date.UTC(2026, 11, 29));

    expect(file).toContain('DTSTART:20270109T120000Z\r\n');
    expect(file).toContain('DTEND:20270109T150000Z\r\n');
    expect(file).toContain('SUMMARY:霧の港\\, 第4回\\; つづき\r\n');
    expect(file.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(file.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('folds a long line without breaking a letter, and it reads the same unfolded', () => {
    const title = '灯'.repeat(80);
    const file = calendarFileOf({ ...SESSION, title }, 0);

    for (const line of file.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(file.replaceAll('\r\n ', '')).toContain(`SUMMARY:${title}\r\n`);
  });

  it('opens Google Calendar with the title and both ends of it', () => {
    const query = new URL(googleCalendarUrlOf(SESSION)).searchParams;

    expect(query.get('text')).toBe(SESSION.title);
    expect(query.get('dates')).toBe('20270109T120000Z/20270109T150000Z');
  });

  it('is written for Discord so that everyone reads it in their own zone', () => {
    expect(discordWordsOf(SESSION)).toBe('**霧の港, 第4回; つづき** <t:1799496000:F>（<t:1799496000:R>）');
  });
});
