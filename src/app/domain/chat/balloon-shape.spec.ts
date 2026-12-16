import { type BalloonShape, balloonShapeFor, balloonShapeOf } from '@axe/domain/chat/balloon-shape';

describe('balloonShapeOf', () => {
  const each = (cases: readonly (readonly [string, BalloonShape])[]) =>
    expect(cases.map(([line]) => [line, balloonShapeOf(line)])).toEqual(cases);

  it('tells each way of saying a line by how it is written', () => {
    each([
      ['「今日はいい天気だな」', 'normal'],
      ['「行くぞ！」', 'shout'],
      ['「逃げろ！！」', 'scream'],
      ['「なんだって！？」', 'flash'],
      ['「あなたは誰ですか？」', 'ask'],
      ['「でも、私は…」', 'falter'],
      ['「…こっちだ…」', 'whisper'],
      ['（あやしい……）', 'thought'],
      ['「今日はごちそう♪」', 'melody'],
      ['「ありがとう♥」', 'love'],
      ['「あ゛あ゛…許さん゛」', 'dread'],
      ['『こちら管制、応答せよ』', 'device'],
    ]);
  });

  it('reads the marks in either width, and the ones that are two marks in one', () => {
    each([
      ['Run!', 'shout'],
      ['Run!!', 'scream'],
      ['What?', 'ask'],
      ['What?!', 'flash'],
      ['逃げろ‼', 'scream'],
      ['うそ⁉️', 'flash'],
      ['大好き❤️', 'love'],
      ['Hmm...', 'falter'],
      ['そうか・・・', 'falter'],
      ['そうか。。', 'falter'],
      ['(あれは、もしかして)', 'thought'],
      ['〈応答せよ〉', 'device'],
    ]);
  });

  it('reads the run of marks a line ends on as one, the rest of the line as nothing', () => {
    each([
      ['「え…？」', 'ask'],
      ['「やった！♪」', 'melody'],
      ['「えっ…！？」', 'flash'],
      ['「うおおおー！！ 」', 'scream'],
      ['「でも…。」', 'falter'],
      ['「待て！話を聞け」', 'normal'],
      ['「なぜ？ 教えてくれ。」', 'normal'],
      ['「……」', 'falter'],
      ['「…わかった」', 'normal'],
    ]);
  });

  it('goes by the last thing the line quotes, and by the whole line where it quotes nothing', () => {
    each([
      ['アキラは叫んだ！「静かに…」', 'falter'],
      ['「待て！」と言って「行くな」', 'normal'],
      ['「おのれ！」アキラは剣を抜いた。', 'shout'],
      ['アキラは剣を抜いた！', 'shout'],
    ]);
  });

  it('takes a line for a thought or a voice over a device only where that encloses the whole of it', () => {
    each([
      ['（まずい）と思った', 'normal'],
      ['（まずい）（逃げよう）', 'normal'],
      ['（あいつ（兄）か）', 'thought'],
      ['（まずい！！）', 'thought'],
      ['「『月の剣』を探せ」', 'normal'],
      ['（）', 'normal'],
    ]);
  });

  it('does not take a letter written in two for a groan', () => {
    each([
      ['「がんばる」'.normalize('NFD'), 'normal'],
      ['「あ゙」', 'dread'],
    ]);
  });

  it('reads past decorations, ruby and the stamps put inside a line', () => {
    each([
      ['「**行くぞ！**」', 'shout'],
      ['「行くぞ！［わーい:feel:joy］」', 'shout'],
    ]);
  });
});

describe('balloonShapeFor', () => {
  it('keeps the shape picked by hand, and follows the words only for a line left to them', () => {
    expect(balloonShapeFor('normal', '行くぞ！', true)).toBe('normal');
    expect(balloonShapeFor('device', '行くぞ！', false)).toBe('device');
    expect(balloonShapeFor('auto', '行くぞ！', true)).toBe('shout');
    expect(balloonShapeFor('auto', '行くぞ！', false)).toBe('normal');
  });
});
