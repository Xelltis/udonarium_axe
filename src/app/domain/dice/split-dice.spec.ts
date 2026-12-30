import { splitManyDice, type SumSystem } from '@axe/domain/dice/split-dice';
import { DynamicLoader } from 'bcdice';

describe('splitManyDice', () => {
  let plain: SumSystem;

  beforeAll(async () => {
    plain = await new DynamicLoader().dynamicLoad('DiceBot');
  });

  it.each([
    ['201d10', '200d10+1d10'],
    ['400D6', '200D6+200D6'],
    ['(10+191)d10', '200d10+1d10'],
    ['((10+5)*20)d10', '200d10+100d10'],
    ['201d(5+5)', '200d(5+5)+1d(5+5)'],
    ['201d10+201d6+5', '200d10+1d10+200d6+1d6+5'],
    ['201d10>=1000', '200d10+1d10>=1000'],
    ['201b10>=5', '200b10+1b10>=5'],
  ])('has %s thrown as %s', (asked, thrown) => {
    expect(splitManyDice(asked, plain)).toBe(thrown);
  });

  it('puts the parts in brackets where what stands beside them would take in but one of them', () => {
    expect(splitManyDice('201d10*2', plain)).toBe('(200d10+1d10)*2');
    expect(splitManyDice('5-201d10', plain)).toBe('5-(200d10+1d10)');
    expect(splitManyDice('(201d10+3)/2', plain)).toBe('(200d10+1d10+3)/2');
  });

  it('keeps the count of repeats, the mark of a secret roll and what is written after the command', () => {
    expect(splitManyDice('3 201d10 総攻撃 201d10', plain)).toBe('3 200d10+1d10 総攻撃 201d10');
    expect(splitManyDice('x2 201d10', plain)).toBe('x2 200d10+1d10');
    expect(splitManyDice('S(1+200)d10', plain)).toBe('S200d10+1d10');
  });

  it('works a share out in a count as the game system rounds it', async () => {
    expect(splitManyDice('(403/2)d10', plain)).toBe('200d10+1d10');
    expect(splitManyDice('(401/2U)d10', plain)).toBe('200d10+1d10');
    expect(splitManyDice('(401/2)d10', plain)).toBe('(401/2)d10');
  });

  it.each([
    '200d10',
    '(10+5)d10',
    '10001d10',
    '201d10KH3',
    '201r10>=9',
    '201u10[10]',
    'choice[201d10,2]',
    'CC<=50',
    '201回目',
    'HP201d10',
    '',
  ])('leaves %s as it is', (line) => {
    expect(splitManyDice(line, plain)).toBe(line);
  });

  it('adds up every die asked for', () => {
    const rolled = (asked: string) => plain.eval(splitManyDice(asked, plain))!.text;
    expect(rolled('(10+191)d1')).toMatch(/＞ 201$/);
    expect(rolled('2000d1*2')).toMatch(/＞ 4000$/);
    expect(rolled('5000-201d1')).toMatch(/＞ 4799$/);
    expect(rolled('201d1>=201')).toMatch(/＞ 201 ＞ 成功$/);
  });
});
