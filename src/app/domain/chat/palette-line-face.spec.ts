import { commandEndOf, paletteLineFace } from '@axe/domain/chat/palette-line-face';

describe('paletteLineFace', () => {
  it('parts a line into the name after its command and the command', () => {
    expect(paletteLineFace('2d6+7 精密射撃 命中 / 射程:20m')).toEqual({
      name: '精密射撃 命中 / 射程:20m',
      formula: '2d6+7',
    });
    expect(paletteLineFace('CC<=50 目星')).toEqual({ name: '目星', formula: 'CC<=50' });
    expect(paletteLineFace(':HP-5 毒')).toEqual({ name: '毒', formula: ':HP-5' });
    expect(paletteLineFace('choice[赤,青] くじ')).toBeNull();
    expect(paletteLineFace('choice[red,blue] draw')).toEqual({ name: 'draw', formula: 'choice[red,blue]' });
  });

  it('keeps a reference nothing answered in the command, whatever it is named', () => {
    expect(paletteLineFace('2d6+{隠 密} 隠密判定')).toEqual({ name: '隠密判定', formula: '2d6+{隠 密}' });
    expect(paletteLineFace('1d100<={SAN} SANチェック')).toEqual({ name: 'SANチェック', formula: '1d100<={SAN}' });
  });

  it('leaves the breaks written in a line out of its name', () => {
    expect(paletteLineFace('2d6+9=>　\\n【探索判定】')).toEqual({ name: '【探索判定】', formula: '2d6+9=>' });
    expect(paletteLineFace('2d6+9 剣で斬る\\n　渾身の一撃')).toEqual({ name: '剣で斬る 渾身の一撃', formula: '2d6+9' });
    expect(paletteLineFace('2d6+9 \\n')).toBeNull();
  });

  it('counts how often a line is rolled, and what aims it, to its command', () => {
    expect(paletteLineFace('x3 2d6+5 斬撃')).toEqual({ name: '斬撃', formula: 'x3 2d6+5' });
    expect(paletteLineFace('2d6+5 ta:範囲 全体攻撃')).toEqual({ name: '全体攻撃', formula: '2d6+5 ta:範囲' });
  });

  it('leaves a line that is no command and a name as it is', () => {
    for (const line of [
      ':MP-2',
      '2d6+3',
      '「ここは任せて先に行け！」',
      '3 goblins appear',
      '2nd attack',
      'Hello there',
    ]) {
      expect(paletteLineFace(line)).toBeNull();
    }
  });
});

describe('commandEndOf', () => {
  /** A line with a mark where a figure written on to its command goes. */
  const marked = (line: string) => `${line.slice(0, commandEndOf(line))}|${line.slice(commandEndOf(line))}`;

  it('is where a figure added counts to the roll, before the name after it', () => {
    expect(marked('2d6+8 ロングソード 命中力判定')).toBe('2d6+8| ロングソード 命中力判定');
    expect(marked('K20[10]+9 ダメージ')).toBe('K20[10]+9| ダメージ');
    expect(marked('2d6+{能力/基本/敏捷度} 先制判定')).toBe('2d6+{能力/基本/敏捷度}| 先制判定');
    expect(marked(' :HP-5 毒')).toBe(' :HP-5| 毒');
  });

  it('is the end of words to say, and of a command with no name after it', () => {
    expect(marked('「下がっていろ」')).toBe('「下がっていろ」|');
    expect(marked('2d6+8')).toBe('2d6+8|');
  });
});
