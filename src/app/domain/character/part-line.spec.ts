import { PARTS_A_LINE, readWrittenParts } from '@axe/domain/character/part-line';

describe('the parts of a creature written in a line', () => {
  const part = (name: string, now: number | null = null, max = now) => ({ name, now, max });

  it('reads each name with the number right after it as what the part lives by', () => {
    expect(readWrittenParts('頭30 右腕20 左腕20')).toEqual([part('頭', 30), part('右腕', 20), part('左腕', 20)]);
  });

  it('reads a name with no number as a part that lives by nothing', () => {
    expect(readWrittenParts('頭 胴 尾')).toEqual([part('頭'), part('胴'), part('尾')]);
  });

  it('reads a number standing alone as that of the name before it, with a colon or an equals sign or none', () => {
    const read = [part('頭', 30), part('尾', 10)];

    for (const line of [
      '頭 30 尾 10',
      '頭:30 尾=10',
      '頭：３０　尾＝１０',
      '頭 :30 尾 =10',
      '頭30、尾10',
      '頭30\n尾10',
    ]) {
      expect(readWrittenParts(line), line).toEqual(read);
    }
  });

  it('reads what is left and all of it where both are written', () => {
    expect(readWrittenParts('頭15/30 尾 3／10')).toEqual([part('頭', 15, 30), part('尾', 3, 10)]);
  });

  it('keeps a number a name ends in where another follows it', () => {
    expect(readWrittenParts('触手1 20 触手2 20')).toEqual([part('触手1', 20), part('触手2', 20)]);
  });

  it('passes over a number with no name before it, and one past the first after a name', () => {
    expect(readWrittenParts('30 頭 20 10')).toEqual([part('頭', 20)]);
    expect(readWrittenParts('  ,、 ')).toEqual([]);
  });

  it('reads no more than a line may name', () => {
    expect(readWrittenParts('脚 '.repeat(PARTS_A_LINE + 5))).toHaveLength(PARTS_A_LINE);
  });
});
