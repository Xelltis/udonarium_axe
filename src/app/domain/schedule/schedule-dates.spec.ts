import {
  bestFirst,
  MAX_DATES,
  nextMark,
  nightsUntil,
  readDates,
  readMarks,
  type ScheduleDate,
  standingsOf,
  weeklyFrom,
  writeDates,
} from '@axe/domain/schedule/schedule-dates';

const local = (month: number, day: number, hour = 21): number => new Date(2027, month - 1, day, hour).getTime();
const dates: ScheduleDate[] = [
  { id: 'fri', at: local(1, 8) },
  { id: 'sat', at: local(1, 9) },
  { id: 'sun', at: local(1, 10) },
];

describe('the dates of a poll', () => {
  it('read back as they were written, in the order of time and each moment once', () => {
    const [fri, sat, sun] = dates;

    expect(readDates(writeDates([sun, fri, sat]))).toEqual(dates);
    expect(readDates(writeDates([fri, { id: 'again', at: fri.at }]))).toHaveLength(1);
  });

  it('are no more than a poll may offer, however many were written', () => {
    const many = Array.from({ length: MAX_DATES + 5 }, (_, at) => ({ id: `${at}`, at }));

    expect(readDates(writeDates(many))).toHaveLength(MAX_DATES);
    expect(readDates(JSON.stringify(many))).toHaveLength(MAX_DATES);
  });

  it('leave out what is no date, whatever another version wrote', () => {
    expect(readDates('[{"id":"a","at":5},{"id":"","at":5},{"id":"b","at":"soon"},null,7]')).toEqual([
      { id: 'a', at: 5 },
    ]);
    expect(readDates('not json')).toEqual([]);
    expect(readDates('{}')).toEqual([]);
  });
});

describe('what a seat says of them', () => {
  it('goes round as it is pressed', () => {
    expect([undefined, 'yes', 'maybe', 'no'].map((mark) => nextMark(mark as never))).toEqual([
      'yes',
      'maybe',
      'no',
      'yes',
    ]);
  });

  it('leaves out any word that is no mark', () => {
    expect(readMarks('{"fri":"yes","sat":"perhaps","sun":1}')).toEqual({ fri: 'yes' });
    expect(readMarks('[]')).toEqual({});
    expect(readMarks('')).toEqual({});
  });
});

describe('how the dates stand', () => {
  const standings = standingsOf(dates, [
    { fri: 'yes', sat: 'yes', sun: 'no' },
    { fri: 'maybe', sat: 'yes', sun: 'yes' },
    { sat: 'maybe', sun: 'yes' },
  ]);

  it('suits all only where nobody said no and everybody said something', () => {
    expect(standings.map(({ id, suitsAll }) => [id, suitsAll])).toEqual([
      ['fri', false],
      ['sat', true],
      ['sun', false],
    ]);
    expect(standingsOf(dates, []).some(({ suitsAll }) => suitsAll)).toBe(false);
  });

  it('puts what suits all first, and then the one most can come to', () => {
    expect(bestFirst(standings).map(({ id }) => id)).toEqual(['sat', 'sun', 'fri']);
  });
});

describe('dates by the calendar', () => {
  it('go on by the week at the same time of day', () => {
    expect(weeklyFrom(local(1, 9), 3)).toEqual([local(1, 9), local(1, 16), local(1, 23)]);
  });

  it('are told by the nights until them rather than by hours', () => {
    expect(nightsUntil(local(1, 9, 1), local(1, 8, 23))).toBe(1);
    expect(nightsUntil(local(1, 8, 23), local(1, 8, 1))).toBe(0);
    expect(nightsUntil(local(1, 7), local(1, 8))).toBe(-1);
  });
});
