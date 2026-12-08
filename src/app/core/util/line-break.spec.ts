import { breakIntoLines } from '@axe/core/util/line-break';

/** Every character is one unit wide, so widths read as character counts. */
const byChars = (text: string) => [...text].length;

describe('breakIntoLines()', () => {
  it('gives an empty paragraph one empty line', () => {
    expect(breakIntoLines('', byChars, 4)).toEqual(['']);
  });

  it('fills each line with as much as fits, Japanese between any two characters and words kept whole', () => {
    expect(breakIntoLines('あいうえおか', byChars, 4)).toEqual(['あいうえ', 'おか']);
    expect(breakIntoLines('GO AHEAD NOW', byChars, 8)).toEqual(['GO AHEAD', 'NOW']);
  });

  it('keeps a stop off the start of a line and an opening bracket off its end', () => {
    expect(breakIntoLines('あいう。え', byChars, 3)).toEqual(['あいう。', 'え']);
    expect(breakIntoLines('あい「う」', byChars, 3)).toEqual(['あい', '「う」']);
  });

  it('breaks a word wider than a whole line where it must', () => {
    expect(breakIntoLines('ABCDEFG', byChars, 3)).toEqual(['ABC', 'DEF', 'G']);
  });
});
