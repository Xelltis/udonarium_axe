import { keyCapLabel } from '@axe/features/voice/voice-keys';

describe('how a key held to talk is written on its cap', () => {
  it('writes a letter key and a digit key, on the row or the pad, as the letter or the digit', () => {
    expect(keyCapLabel('KeyV')).toBe('V');
    expect(keyCapLabel('Digit3')).toBe('3');
    expect(keyCapLabel('Numpad0')).toBe('0');
  });

  it('writes any other key as its code', () => {
    expect(keyCapLabel('Space')).toBe('Space');
    expect(keyCapLabel('F1')).toBe('F1');
    expect(keyCapLabel('NumpadAdd')).toBe('NumpadAdd');
  });
});
