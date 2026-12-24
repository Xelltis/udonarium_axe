import { heardTextOf, wordFits, wordsFitting } from '@axe/domain/tabletop/board-switch/heard-words';
import type { SwitchWordMatch } from '@axe/domain/tabletop/board-switch/switch-heard';

function fits(text: string, said: string, match: SwitchWordMatch = 'inside'): boolean {
  return wordFits({ text, match }, said);
}

describe('a word a switch listens for', () => {
  const rolled = 'GUNDOG：ランク２アイテム決定表(44) → 防弾盾';

  it('stands anywhere in a line, at its end, or as the whole of it, as it is asked to', () => {
    expect(fits('決定表', rolled)).toBe(true);
    expect(fits('決定表', rolled, 'end')).toBe(false);
    expect(fits('防弾盾', rolled, 'end')).toBe(true);
    expect(fits('防弾盾', rolled, 'whole')).toBe(false);
    expect(fits(rolled, rolled, 'whole')).toBe(true);
  });

  it('is held to its spaces, at either end too, and to the widths and the cases of its letters', () => {
    expect(fits(' → 防弾盾', rolled)).toBe(true);
    expect(fits(' → 防弾盾', 'ランク２アイテム決定表(44) → 上級防弾盾')).toBe(false);
    expect(fits('防弾盾', 'ランク２アイテム決定表(44) → 上級防弾盾')).toBe(true);
    expect(fits('防弾盾 ', rolled)).toBe(false);
    expect(fits('ランク2', rolled)).toBe(false);
    expect(fits('gundog', rolled)).toBe(false);
  });

  it('reads the break of a line as one space', () => {
    const long = '2d6\n→ 7[3,4]\n→ 7\n→ 成功';

    expect(fits(' → 成功', long, 'end')).toBe(true);
    expect(fits('7 → 成功', long)).toBe(true);
    expect(fits('7  → 成功', long)).toBe(false);
    expect(fits('→ 7\n→ 成功', long, 'end')).toBe(true);
  });

  it('takes a star, half- or full-width, for any run of letters of one line, none and a star among them', () => {
    expect(fits('決定表(*) → 防弾盾', rolled)).toBe(true);
    expect(fits('決定表(＊) → 防弾盾', rolled, 'end')).toBe(true);
    expect(fits('決定表(*) → 防弾盾', '決定表() → 防弾盾', 'whole')).toBe(true);
    expect(fits('決定表(*) → 防弾盾', rolled, 'whole')).toBe(false);
    expect(fits('*決定表(*) → 防弾盾', rolled, 'whole')).toBe(true);
    expect(fits('2*3', '2*3+1')).toBe(true);
    expect(fits('防弾盾*', rolled, 'whole')).toBe(false);
    expect(fits('GUNDOG*', rolled, 'whole')).toBe(true);
    expect(fits('*', '', 'whole')).toBe(true);
  });

  it('carries no star over the break of a line', () => {
    expect(fits('甲*乙', '甲と\n乙')).toBe(false);
    expect(fits('甲* 乙', '甲と\n乙')).toBe(true);
    expect(fits('甲*', '甲と\n乙', 'whole')).toBe(false);
    expect(fits('*乙', '甲と\n乙', 'end')).toBe(true);
  });

  it('finds the run a star stands for wherever it may lie, not at the first place it might start', () => {
    expect(fits('甲*乙', '甲\n甲乙')).toBe(true);
    expect(fits('甲*乙', '甲乙乙', 'whole')).toBe(true);
    expect(fits('甲*乙*丙', '甲乙\n丙 甲と乙と丙')).toBe(true);
    expect(fits('甲*乙*丙', '丙乙甲')).toBe(false);
  });

  it('answers at once however many stars a word and however long a line has', () => {
    const started = performance.now();

    expect(fits(`${'a*'.repeat(200)}b`, 'a'.repeat(20_000), 'whole')).toBe(false);
    expect(fits(`${'a*'.repeat(200)}c`, `${'a'.repeat(5_000)}b\nc`, 'end')).toBe(false);

    expect(performance.now() - started).toBeLessThan(3000);
  });

  it('is not listened for where nothing but blanks is written', () => {
    expect(fits('', rolled)).toBe(false);
    expect(fits(' ', rolled)).toBe(false);
  });
});

describe('a line as a switch hears it', () => {
  it('is what the chat shows: without the marks of its decorations, ruby read as the words under it', () => {
    expect(heardTextOf('[赤]宝箱[/赤]を|開《ひら》く\r\n鍵')).toBe('宝箱を開く\n鍵');
  });
});

describe('the words a line is heard as', () => {
  it('are all that fit it, in the order written', () => {
    const words = [
      { text: '手榴弾', match: 'inside' as const },
      { text: '盾', match: 'end' as const },
      { text: '鍵', match: 'inside' as const },
    ];

    expect(wordsFitting(words, '手榴弾と手榴弾と盾')).toEqual([0, 1]);
  });

  it('are heard once where two are written alike, by the first that fits', () => {
    const words = [
      { text: '盾', match: 'whole' as const },
      { text: '盾', match: 'inside' as const },
      { text: '盾', match: 'end' as const },
    ];

    expect(wordsFitting(words, '盾')).toEqual([0]);
    expect(wordsFitting(words, '丸い盾')).toEqual([1]);
  });
});
