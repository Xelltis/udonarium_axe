import { AWAY_MS, type AwayLine, digestSince, readMarks } from '@axe/domain/away/away-digest';

const HOUR = 60 * 60 * 1000;
const mark = { at: 10 * HOUR, round: 1, turn: '三島' };
const line = (identifier: string, at: number, more: Partial<AwayLine> = {}): AwayLine => ({
  identifier,
  at,
  isRoll: false,
  isToMe: false,
  isMine: false,
  ...more,
});

describe('what went on while the reader was away', () => {
  it('counts what was said, rolled and whispered since, and where to read on', () => {
    const lines = [
      line('seen', mark.at - 1),
      line('later', mark.at + 3),
      line('first', mark.at + 1, { isToMe: true }),
      line('roll', mark.at + 2, { isRoll: true }),
      line('own', mark.at + 4, { isMine: true }),
    ];
    expect(digestSince(mark, { at: mark.at + HOUR, round: 2, turn: '東' }, lines)).toEqual({
      since: mark.at,
      lines: 2,
      rolls: 1,
      whispers: 1,
      firstLine: 'first',
      turn: { from: mark, to: { round: 2, turn: '東' } },
    });
  });

  it('is nothing to tell of where they were not away for long, never here, or nothing went on', () => {
    const said = [line('a', mark.at + 1)];
    expect(digestSince(mark, { ...mark, at: mark.at + AWAY_MS - 1 }, said)).toBeNull();
    expect(digestSince(null, { ...mark, at: mark.at + HOUR }, said)).toBeNull();
    expect(digestSince(mark, { ...mark, at: mark.at + HOUR }, [])).toBeNull();
    expect(digestSince(mark, { ...mark, at: mark.at + HOUR }, said)?.turn).toBeNull();
  });

  it('reads the marks it wrote, and forgets a room long gone', () => {
    const written = JSON.parse(JSON.stringify({ a: mark, old: { ...mark, at: 0 }, torn: null, bare: { at: mark.at } }));
    expect(readMarks(written, mark.at + 1, HOUR)).toEqual({ a: mark, bare: { at: mark.at, round: 0, turn: '' } });
    expect(readMarks('none', 0, HOUR)).toEqual({});
  });
});
