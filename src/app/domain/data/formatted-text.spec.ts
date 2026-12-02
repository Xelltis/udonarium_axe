import { FORMATTED_TEXT, formattedBlocksOf, formattedRunsOf, isFormattedText } from '@axe/domain/data/formatted-text';

describe('words read for drawing with formatting', () => {
  it('asks for formatting only where the kept format says so, and reads anything else as typed', () => {
    expect(isFormattedText(FORMATTED_TEXT)).toBe(true);
    expect(isFormattedText('')).toBe(false);
    expect(isFormattedText('markdown')).toBe(false);
    expect(isFormattedText(undefined)).toBe(false);
  });

  it('reads headings, lists and quotes from the marks that start their lines', () => {
    expect(formattedBlocksOf('# 洞窟\n## 入口\n### 罠\n#### 四つ')).toEqual([
      { kind: 'heading', level: 1, text: '洞窟' },
      { kind: 'heading', level: 2, text: '入口' },
      { kind: 'heading', level: 3, text: '罠' },
      { kind: 'paragraph', lines: ['#### 四つ'] },
    ]);
    expect(formattedBlocksOf('- たいまつ\n- ロープ')).toEqual([{ kind: 'bullets', items: ['たいまつ', 'ロープ'] }]);
    expect(formattedBlocksOf('> 古い碑文\n>二行目')).toEqual([{ kind: 'quote', lines: ['古い碑文', '二行目'] }]);
  });

  it('numbers a list from the number its first item was written with', () => {
    expect(formattedBlocksOf('1. 扉を調べる\n2. 開ける')).toEqual([
      { kind: 'numbers', start: 1, items: ['扉を調べる', '開ける'] },
    ]);
    expect(formattedBlocksOf('3. 三つ目\n9. 次')).toEqual([{ kind: 'numbers', start: 3, items: ['三つ目', '次'] }]);
    expect(formattedBlocksOf(`${'9'.repeat(40)}. 大きすぎる`)).toEqual([
      { kind: 'numbers', start: 1, items: ['大きすぎる'] },
    ]);
  });

  it('keeps a single break within a paragraph, starts another at a blank line, and ends a list at a plain line', () => {
    expect(formattedBlocksOf('一行目\r\n二行目\n\n\n次の段落')).toEqual([
      { kind: 'paragraph', lines: ['一行目', '二行目'] },
      { kind: 'paragraph', lines: ['次の段落'] },
    ]);
    expect(formattedBlocksOf('- 一つ\n1. 番号\nふつうの行')).toEqual([
      { kind: 'bullets', items: ['一つ'] },
      { kind: 'numbers', start: 1, items: ['番号'] },
      { kind: 'paragraph', lines: ['ふつうの行'] },
    ]);
  });

  it('keeps a fenced block as it was typed, to its end where it is never closed', () => {
    expect(formattedBlocksOf('前\n```js\n# そのまま\n  - 字下げ\n```\n後')).toEqual([
      { kind: 'paragraph', lines: ['前'] },
      { kind: 'code', text: '# そのまま\n  - 字下げ' },
      { kind: 'paragraph', lines: ['後'] },
    ]);
    expect(formattedBlocksOf('```\n閉じない')).toEqual([{ kind: 'code', text: '閉じない' }]);
  });

  it('leaves marks that do not start a line, stars and underscores, as words', () => {
    expect(formattedBlocksOf('ダメージは 2*3_4 - 1 # です')).toEqual([
      { kind: 'paragraph', lines: ['ダメージは 2*3_4 - 1 # です'] },
    ]);
    expect(formattedBlocksOf('#見出しではない\n-1')).toEqual([{ kind: 'paragraph', lines: ['#見出しではない', '-1'] }]);
  });

  it('cuts a line at the code between backticks, and leaves a lone backtick as a word', () => {
    expect(formattedRunsOf('判定は `2d6+3` で`a`')).toEqual([
      { text: '判定は ', code: false },
      { text: '2d6+3', code: true },
      { text: ' で', code: false },
      { text: 'a', code: true },
    ]);
    expect(formattedRunsOf('`だけ')).toEqual([{ text: '`だけ', code: false }]);
    expect(formattedRunsOf('')).toEqual([{ text: '', code: false }]);
  });
});
