import {
  PALETTE_SECOND_PRESS_MS,
  PaletteLinePicker,
  paletteLineText,
} from '@axe/features/chat/chat-palette/palette-line-picker';

describe('PaletteLinePicker', () => {
  let held: string;
  let sent: string[];
  let picker: PaletteLinePicker;

  beforeEach(() => {
    vi.useFakeTimers();
    held = '';
    sent = [];
    picker = new PaletteLinePicker({
      text: () => held,
      put: (text) => (held = text),
      send: () => sent.push(held),
    });
  });

  afterEach(() => {
    picker.cancel();
    vi.useRealTimers();
  });

  it('puts a line pressed into the input, its written line breaks made real, and sends nothing', () => {
    picker.press('2d6 攻撃\\n命中したら追加');

    expect(held).toBe('2d6 攻撃\n命中したら追加');
    expect(sent).toEqual([]);
  });

  it('sends the line pressed again before the second press runs out, from the input', () => {
    picker.press('2d6 攻撃');
    vi.advanceTimersByTime(PALETTE_SECOND_PRESS_MS - 1);
    picker.press('2d6 攻撃');

    expect(sent).toEqual(['2d6 攻撃']);
  });

  it('puts the line in again, sending nothing, once the second press has run out', () => {
    picker.press('2d6 攻撃');
    vi.advanceTimersByTime(PALETTE_SECOND_PRESS_MS + 1);
    picker.press('2d6 攻撃');

    expect(held).toBe('2d6 攻撃');
    expect(sent).toEqual([]);
  });

  it('puts another line in rather than sending the first, and sends that one pressed again', () => {
    picker.press('2d6 攻撃');
    picker.press('2d6+2 回避');

    expect(held).toBe('2d6+2 回避');
    expect(sent).toEqual([]);

    picker.press('2d6+2 回避');

    expect(sent).toEqual(['2d6+2 回避']);
  });

  it('puts the line in again rather than sending what was written over it in the input', () => {
    picker.press('2d6 攻撃');
    held = '2d6 攻撃 書き足し';
    picker.press('2d6 攻撃');

    expect(held).toBe('2d6 攻撃');
    expect(sent).toEqual([]);
  });

  it('makes each written line break of a line real, and leaves the rest as it is', () => {
    expect(paletteLineText('a\\nb\\nc')).toBe('a\nb\nc');
    expect(paletteLineText('2d6 {HP}')).toBe('2d6 {HP}');
  });
});
