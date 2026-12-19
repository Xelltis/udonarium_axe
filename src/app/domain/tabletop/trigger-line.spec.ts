import { fillTriggerLine, TriggerLineValues } from '@axe/domain/tabletop/trigger-line';

describe('fillTriggerLine', () => {
  const values: TriggerLineValues = { piece: 'ゴブリン', resource: 'HP', amount: 5, reduced: 2, left: 12, most: 20 };

  it('fills in the piece, the resource, how much, what is left and the full', () => {
    expect(fillTriggerLine('{コマ}は{リソース}を{量}受けた（{残り}/{最大}）', values)).toBe(
      'ゴブリンはHPを5受けた（12/20）'
    );
  });

  it('fills in the same words written in English', () => {
    expect(fillTriggerLine('{piece} lost {amount} {resource} ({left}/{max})', values)).toBe(
      'ゴブリン lost 5 HP (12/20)'
    );
  });

  it('fills in what was taken off the damage, and nothing where nothing was', () => {
    expect(fillTriggerLine('（軽減 {軽減}）', values)).toBe('（軽減 2）');
    expect(fillTriggerLine('({reduced})', { ...values, reduced: null })).toBe('()');
  });

  it('reads a word with room round it inside the braces', () => {
    expect(fillTriggerLine('{ 残り }', values)).toBe('12');
  });

  it('leaves a word it does not know as it was written', () => {
    expect(fillTriggerLine('{敏捷}と{コマ}', values)).toBe('{敏捷}とゴブリン');
  });

  it('leaves a word naming nothing empty, such as the full of a resource that has none', () => {
    expect(fillTriggerLine('残り{残り}/{最大}', { ...values, most: null })).toBe('残り12/');
    expect(fillTriggerLine('残り{残り}', { ...values, left: null })).toBe('残り');
  });
});
