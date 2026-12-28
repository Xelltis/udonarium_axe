import { HIDDEN, withoutPrivateWords } from '@axe/domain/fault-report/private-words';

describe('withoutPrivateWords', () => {
  it('hides every name of the room and the people in it, the longest first', () => {
    expect(withoutPrivateWords('「金曜の卓」のアキラと、アキラの馬', ['アキラ', '金曜の卓', 'アキラの馬'])).toBe(
      `「${HIDDEN}」の${HIDDEN}と、${HIDDEN}`
    );
  });

  it('reads a name as it is written, whatever it means in a pattern', () => {
    expect(withoutPrivateWords('failed for A+B (c)', ['A+B (c)'])).toBe(`failed for ${HIDDEN}`);
  });

  it('leaves a name of one letter, which would take every word it stands in along', () => {
    expect(withoutPrivateWords('TypeError at a line', ['a', ''])).toBe('TypeError at a line');
  });

  it('keeps the script and the line an address points into, and nothing else of it', () => {
    expect(withoutPrivateWords('at x (https://axe.example.com/chunk-AB12.js:3:45)', [])).toBe(
      'at x (chunk-AB12.js:3:45)'
    );
  });

  it.each([
    ['an invitation with the password of a room', 'https://axe.example.com/#join?r=1&n=room&p=c2VjcmV0'],
    ['the address of a sheet', 'https://sheet.example.jp/view?id=123'],
    ['a socket', 'wss://room.example.com/rooms/9?token=abc'],
    ['a mail address', 'someone@example.com'],
    ['an identifier', '3f2504e0-4f89-41d3-9a0c-0305e82c3301'],
    ['the hash of a picture', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['an address on the network', '192.168.10.24'],
  ])('hides %s', (_, secret) => {
    expect(withoutPrivateWords(`failed: ${secret} again`, [])).toBe(`failed: ${HIDDEN} again`);
  });
});
