import {
  awayKindOfLine,
  callsByName,
  DEFAULT_AWAY_NOTICE,
  noticeTextOf,
  parseAwayNotice,
  titleWithUnseen,
} from '@axe/domain/ui/away-notice';

describe('what a reader who looks elsewhere is told of', () => {
  it('starts with the count in the title alone, and with every kind but every line chosen for the notices', () => {
    expect(parseAwayNotice(null)).toEqual(DEFAULT_AWAY_NOTICE);
    expect(DEFAULT_AWAY_NOTICE.title).toBe(true);
    expect(DEFAULT_AWAY_NOTICE.browser).toBe(false);
    expect(DEFAULT_AWAY_NOTICE.kinds).toEqual({ turn: true, whisper: true, called: true, asked: true, lines: false });
  });

  it('reads back what was chosen, and what cannot be read as it is to begin with', () => {
    const chosen = { title: false, browser: true, kinds: { ...DEFAULT_AWAY_NOTICE.kinds, turn: false } };
    expect(parseAwayNotice(JSON.stringify(chosen))).toEqual(chosen);
    expect(parseAwayNotice('{broken')).toEqual(DEFAULT_AWAY_NOTICE);
    expect(parseAwayNotice('{"browser":true,"kinds":{"lines":"yes"}}')).toEqual({
      ...DEFAULT_AWAY_NOTICE,
      browser: true,
    });
  });

  it('hears a name in a line whatever width or case it is in, and no name of one letter', () => {
    expect(callsByName('ねえアキラ、こっち', ['アキラ'])).toBe(true);
    expect(callsByName('ねえｱｷﾗ', ['アキラ'])).toBe(true);
    expect(callsByName('hey NOAH', ['Noah'])).toBe(true);
    expect(callsByName('あの木', ['木'])).toBe(false);
    expect(callsByName('誰か', ['', '  '])).toBe(false);
  });

  it('takes a whisper for one whoever it names, a line with a name for a call, and any other for a line', () => {
    expect(awayKindOfLine({ isDirect: true, text: 'アキラへ' }, ['アキラ'])).toBe('whisper');
    expect(awayKindOfLine({ isDirect: false, text: 'アキラへ' }, ['アキラ'])).toBe('called');
    expect(awayKindOfLine({ isDirect: false, text: 'やあ' }, ['アキラ'])).toBe('lines');
  });

  it('writes the count before the title, up to 99, and nothing for none', () => {
    expect(titleWithUnseen('Udonarium Axe', 0)).toBe('Udonarium Axe');
    expect(titleWithUnseen('Udonarium Axe', 3)).toBe('(3) Udonarium Axe');
    expect(titleWithUnseen('Udonarium Axe', 120)).toBe('(99+) Udonarium Axe');
  });

  it('shows the words of a line on one line, cut short past eighty letters', () => {
    expect(noticeTextOf(' 一行目\n二行目 ')).toBe('一行目 二行目');
    expect([...noticeTextOf('あ'.repeat(200))]).toHaveLength(80);
  });
});
