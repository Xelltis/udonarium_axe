import { asksForYoki, parseYokiDoor } from '@axe/domain/yoki/yoki-door';

const door = (said: Record<string, string>) => `#from-yoki?${new URLSearchParams(said)}`;

describe('the address Yoki opens this page by', () => {
  it('says whose page it is and by what word it is known', () => {
    expect(parseYokiDoor(door({ v: '1', o: 'https://yoki.example', n: 'abc' }))).toEqual({
      origin: 'https://yoki.example',
      nonce: 'abc',
    });
    expect(parseYokiDoor(door({ v: '1', o: 'http://localhost:5173', n: 'abc' }))).toMatchObject({
      origin: 'http://localhost:5173',
    });
  });

  it('is turned down where the page is none a session is taken from, or nothing is said', () => {
    for (const o of [
      '',
      'yoki.example',
      'http://yoki.example',
      'https://yoki.example/path',
      'javascript:alert(1)',
      '*',
    ]) {
      expect(parseYokiDoor(door({ v: '1', o, n: 'abc' }))).toBeNull();
    }
    expect(parseYokiDoor(door({ v: '1', o: 'https://yoki.example', n: '' }))).toBeNull();
    expect(parseYokiDoor(door({ v: '1', o: 'https://yoki.example', n: 'x'.repeat(101) }))).toBeNull();
  });

  it('tells a way of handing over that came later', () => {
    expect(parseYokiDoor(door({ v: '2' }))).toBe('newer');
  });

  it('is told from any other address', () => {
    expect(asksForYoki('#from-yoki?')).toBe(true);
    expect(asksForYoki('#from-yokiboshi')).toBe(false);
    expect(parseYokiDoor('#scenario?u=x')).toBeNull();
  });
});
