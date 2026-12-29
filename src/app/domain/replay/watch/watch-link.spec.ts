import { asksToWatch, buildWatchLink, parseWatchLink } from '@axe/domain/replay/watch/watch-link';

describe('the link that shows a replay', () => {
  it('leads back to the file it was made for, from a page whatever its address says already', () => {
    const file = 'https://a.example/ログ/port.axe-watch.zip?v=2&x=1';
    const link = buildWatchLink('https://axe.example/app/?lang=ja#room', file)!;
    expect(link.startsWith('https://axe.example/app/?lang=ja#watch?u=')).toBe(true);
    expect(parseWatchLink(new URL(link).hash)).toBe(new URL(file).href);
  });

  it('is not made for what may not be fetched', () => {
    for (const address of ['', 'port.axe-watch.zip', 'javascript:alert(1)', 'ftp://a.example/x']) {
      expect(buildWatchLink('https://axe.example/', address)).toBeNull();
    }
  });

  it('asks for a replay even where it cannot be told which', () => {
    expect(asksToWatch('#watch?u=nonsense')).toBe(true);
    expect(parseWatchLink('#watch?u=nonsense')).toBeNull();
    expect(asksToWatch('#watching')).toBe(false);
    expect(parseWatchLink('#scenario?u=https%3A%2F%2Fa.example%2Fx')).toBeNull();
  });
});
