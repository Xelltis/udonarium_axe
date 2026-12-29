import { browserWords } from '@axe/domain/fault-report/browser-words';

const CHROME_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36';

describe('browserWords', () => {
  it.each([
    [CHROME_WINDOWS, 'Chrome 148 / Windows'],
    [`${CHROME_WINDOWS} Edg/148.0.0.0`, 'Edge 148 / Windows'],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0', 'Firefox 150 / Linux'],
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
      'Safari 26.1 / macOS',
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
      'Safari 26.1 / iOS 18',
    ],
    [
      'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Mobile Safari/537.36',
      'Chrome 148 / Android 10',
    ],
  ])('names %s', (userAgent, words) => {
    expect(browserWords(userAgent)).toBe(words);
  });

  it('tells Windows 11 from 10 by what the browser adds, as its string does not', () => {
    expect(browserWords(CHROME_WINDOWS, { platform: 'Windows', platformVersion: '15.0.0' })).toBe(
      'Chrome 148 / Windows 11'
    );
    expect(browserWords(CHROME_WINDOWS, { platform: 'Windows', platformVersion: '10.0.0' })).toBe(
      'Chrome 148 / Windows 10'
    );
  });

  it('gives the string itself for a browser it does not know', () => {
    expect(browserWords('SomethingNew')).toBe('SomethingNew');
  });
});
