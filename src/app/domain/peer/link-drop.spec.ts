import { linkDropLengthWords } from '@axe/domain/peer/link-drop';

const SECONDS = 'feature.lobby.linkQuality.drops.seconds';
const MINUTES = 'feature.lobby.linkQuality.drops.minutes';
const HOURS = 'feature.lobby.linkQuality.drops.hours';

describe('linkDropLengthWords', () => {
  it.each([
    ['59 seconds', 59_000, SECONDS, { s: 59 }],
    ['60 seconds', 60_000, MINUTES, { m: 1, s: 0 }],
    ['61 seconds', 61_000, MINUTES, { m: 1, s: 1 }],
    ['59 minutes 59 seconds', (59 * 60 + 59) * 1000, MINUTES, { m: 59, s: 59 }],
    ['an hour', 3_600_000, HOURS, { h: 1, m: 0 }],
    ['an hour and 2 minutes', (3600 + 2 * 60) * 1000, HOURS, { h: 1, m: 2 }],
  ])('words %s', (_name, ms, key, params) => {
    expect(linkDropLengthWords(ms)).toEqual({ key, params });
  });

  it('counts whole units, cutting down what is left over rather than rounding it up', () => {
    expect(linkDropLengthWords(59_999)).toEqual({ key: SECONDS, params: { s: 59 } });
    expect(linkDropLengthWords(3_599_999)).toEqual({ key: MINUTES, params: { m: 59, s: 59 } });
    expect(linkDropLengthWords((3600 + 179) * 1000)).toEqual({ key: HOURS, params: { h: 1, m: 2 } });
  });

  it('words a length it cannot count as no time at all', () => {
    expect(linkDropLengthWords(-5_000)).toEqual({ key: SECONDS, params: { s: 0 } });
    expect(linkDropLengthWords(Number.NaN)).toEqual({ key: SECONDS, params: { s: 0 } });
  });
});
