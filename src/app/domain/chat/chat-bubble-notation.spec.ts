import {
  bubbleNotationOf,
  bubbleNotationSites,
  bubbleWrittenIn,
  liftBubbleNotation,
  rewriteBubbleNotation,
  takeBubbleNotation,
} from '@axe/domain/chat/chat-bubble-notation';
import { CHAT_COLORS } from '@axe/domain/chat/chat-decoration';

describe('the colour of a bubble written in a line', () => {
  it('is taken out of the words wherever it stands, and gives the colour', () => {
    expect(takeBubbleNotation('[吹き出し:桃]こんにちは')).toEqual({
      text: 'こんにちは',
      color: CHAT_COLORS.pink,
      ink: null,
    });
    expect(takeBubbleNotation('こんにちは[吹き出し:桃]')).toEqual({
      text: 'こんにちは',
      color: CHAT_COLORS.pink,
      ink: null,
    });
    expect(takeBubbleNotation('こん[吹き出し:桃]にちは')).toEqual({
      text: 'こんにちは',
      color: CHAT_COLORS.pink,
      ink: null,
    });
  });

  it('reads the same colour by its name in any of the three languages', () => {
    for (const written of [
      '[吹き出し:桃]',
      '[bubble:pink]',
      '[Bubble:Pink]',
      '[말풍선:분홍]',
      '［吹き出し：ピンク］',
    ]) {
      expect(takeBubbleNotation(`${written}やあ`)).toEqual({ text: 'やあ', color: CHAT_COLORS.pink, ink: null });
    }
  });

  it('reads a colour written as a number', () => {
    expect(takeBubbleNotation('[bubble:#fc8]hi').color).toBe('#ffcc88');
    expect(takeBubbleNotation('[bubble: #FFCC88 ]hi').color).toBe('#ffcc88');
  });

  it('takes the last colour where more than one is written, and every one out of the words', () => {
    expect(takeBubbleNotation('[吹き出し:赤]あ[吹き出し:青]い')).toEqual({
      text: 'あい',
      color: CHAT_COLORS.blue,
      ink: null,
    });
  });

  it('leaves a colour the chat does not know as the words it is', () => {
    expect(takeBubbleNotation('[吹き出し:むらさきいろ]やあ')).toEqual({
      text: '[吹き出し:むらさきいろ]やあ',
      color: null,
      ink: null,
    });
  });

  it('writes one with a backslash before it as words, without the backslash', () => {
    expect(takeBubbleNotation('\\[吹き出し:桃]は吹き出しの色')).toEqual({
      text: '[吹き出し:桃]は吹き出しの色',
      color: null,
      ink: null,
    });
  });

  it('keeps a backslash before one naming a colour the chat does not know', () => {
    expect(takeBubbleNotation('\\[吹き出し:むらさきいろ]')).toEqual({
      text: '\\[吹き出し:むらさきいろ]',
      color: null,
      ink: null,
    });
  });

  it('leaves a line with none as it was', () => {
    expect(takeBubbleNotation('[赤]やあ[/赤] [吹き出し] [吹き出し:]')).toEqual({
      text: '[赤]やあ[/赤] [吹き出し] [吹き出し:]',
      color: null,
      ink: null,
    });
  });

  it('takes the space between it and the words where it stands at either end of the line', () => {
    expect(takeBubbleNotation('[吹き出し:桃] こんにちは').text).toBe('こんにちは');
    expect(takeBubbleNotation('[吹き出し:桃]\nこんにちは').text).toBe('こんにちは');
    expect(takeBubbleNotation('こんにちは [吹き出し:桃]\n').text).toBe('こんにちは');
    expect(takeBubbleNotation('  こんにちは[吹き出し:桃]').text).toBe('  こんにちは');
    expect(takeBubbleNotation('[吹き出し:桃]こんにちは  ').text).toBe('こんにちは  ');
    expect(takeBubbleNotation('こん [吹き出し:桃] にちは').text).toBe('こん  にちは');
    expect(takeBubbleNotation('こんにちは[吹き出し:桃] [bubble:red]').text).toBe('こんにちは');
  });

  it('leaves a line that says nothing but the colour as the words it is', () => {
    for (const text of ['[吹き出し:桃]', ' [吹き出し:桃] [bubble:red] ']) {
      expect(takeBubbleNotation(text)).toEqual({ text, color: null, ink: null });
      expect(liftBubbleNotation(text)).toEqual({ text, color: null, ink: null });
    }
  });

  it('is lifted out before the rest is read, leaving one written as words to go out as words', () => {
    expect(liftBubbleNotation('[吹き出し:桃]&T 次へ')).toEqual({ text: '&T 次へ', color: CHAT_COLORS.pink, ink: null });
    expect(liftBubbleNotation('\\[吹き出し:桃]と[吹き出し:青]')).toEqual({
      text: '\\[吹き出し:桃]と',
      color: CHAT_COLORS.blue,
      ink: null,
    });
    expect(takeBubbleNotation(liftBubbleNotation('\\[吹き出し:桃]と[吹き出し:青]').text)).toEqual({
      text: '[吹き出し:桃]と',
      color: null,
      ink: null,
    });
  });

  it('gives the colour of the writing as well where one is written after a slash, half-width or full-width', () => {
    const worn = { text: 'やあ', color: '#333355', ink: CHAT_COLORS.white };
    for (const written of [
      '[吹き出し:#335/白]',
      '［吹き出し：#335／白］',
      '[bubble: #335 / white ]',
      '[말풍선:#335/#ffffff]',
    ]) {
      expect(takeBubbleNotation(`${written}やあ`), written).toEqual(worn);
    }
    expect(takeBubbleNotation('[吹き出し:桃/白]あ[吹き出し:青]い').ink).toBeNull();
  });

  it('stays as the words it is where the chat does not know the colour of the writing', () => {
    for (const text of ['[吹き出し:桃/むらさきいろ]やあ', '[吹き出し:桃/]やあ', '[吹き出し:/白]やあ']) {
      expect(takeBubbleNotation(text)).toEqual({ text, color: null, ink: null });
    }
  });

  it('tells the bubble a line goes out in as written, the last it can read', () => {
    expect(bubbleWrittenIn('[吹き出し:桃/白]あ[吹き出し:zzz]')).toMatchObject({ written: '桃', inkWritten: '白' });
    expect(bubbleWrittenIn('\\[吹き出し:桃]と[吹き出し:zzz]')).toBeNull();
  });

  it('says where each stands and what it names', () => {
    expect(bubbleNotationSites('a[吹き出し:桃]b\\[bubble:zzz]')).toEqual([
      {
        from: 1,
        to: 9,
        color: CHAT_COLORS.pink,
        written: '桃',
        ink: null,
        inkWritten: null,
        unknown: null,
        escaped: false,
      },
      { from: 10, to: 23, color: null, written: 'zzz', ink: null, inkWritten: null, unknown: 'zzz', escaped: true },
    ]);
  });

  it('is written by a button in the language of the screen', () => {
    expect(bubbleNotationOf('桃', 'ja')).toBe('[吹き出し:桃]');
    expect(bubbleNotationOf('pink', 'en')).toBe('[bubble:pink]');
    expect(bubbleNotationOf('분홍', 'ko')).toBe('[말풍선:분홍]');
    expect(bubbleNotationOf('桃', 'ja', '白')).toBe('[吹き出し:桃/白]');
  });

  it('is put at the start of the line by a button, in place of every one written in it', () => {
    const line = 'こん[吹き出し:赤]にちは[bubble:zzz]\\[吹き出し:青]';
    const rewritten = rewriteBubbleNotation(line, '[吹き出し:桃]');
    expect(rewritten.text).toBe('[吹き出し:桃]こんにちは\\[吹き出し:青]');
    expect(rewritten.moved(0)).toBe(8);
    expect(rewritten.moved(2)).toBe(10);
    expect(rewritten.moved(5)).toBe(10);
    expect(rewritten.moved(11)).toBe(11);
    expect(rewritten.moved(14)).toBe(13);
    expect(rewritten.moved(line.length)).toBe(rewritten.text.length);
  });

  it('is taken out of the line by a button that takes the line back to its own bubble', () => {
    expect(rewriteBubbleNotation('[吹き出し:赤]こんにちは', '').text).toBe('こんにちは');
    expect(rewriteBubbleNotation('こんにちは', '').text).toBe('こんにちは');
  });
});
