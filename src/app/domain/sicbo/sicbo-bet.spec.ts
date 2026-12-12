import { isBetClosed, isBetOn } from '@axe/domain/minigame/minigame-bet';
import {
  chipPayoutsOf,
  chipsOf,
  payoutOf,
  payoutRangeOf,
  readBet,
  type SicboBet,
  stakedOf,
  writeBet,
} from '@axe/domain/sicbo/sicbo-bet';

describe('a sic bo bet', () => {
  const bet: SicboBet = {
    round: 'r1',
    chips: [
      { spot: 'small', amount: 100 },
      { spot: 'total-10', amount: 50 },
    ],
    stake: { kind: 'points' },
  };

  it('reads back what it wrote, staked out of points or a character’s value, settled or come to nothing', () => {
    expect(readBet(writeBet(bet))).toEqual(bet);
    const onItem: SicboBet = {
      ...bet,
      stake: { kind: 'item', character: 'c1', item: 'e1' },
      settled: { from: 30, to: 0 },
    };
    expect(readBet(writeBet(onItem))).toEqual(onItem);
    expect(readBet(writeBet({ ...bet, voided: true }))).toEqual({ ...bet, voided: true });
  });

  it('lays the chips out in the order of the layout, adding up two on one spot and leaving out what is none', () => {
    expect(
      chipsOf([
        ['single-3', 10],
        ['big', 20],
        ['no-spot', 5],
        ['odd', 0],
        ['even', '5'],
        ['single-3', 2.8],
      ])
    ).toEqual([
      { spot: 'big', amount: 20 },
      { spot: 'single-3', amount: 12 },
    ]);
  });

  it('reads no bet with no throw, no chip, or what is not a bet', () => {
    expect(readBet('')).toBeNull();
    expect(readBet('not json')).toBeNull();
    expect(readBet(JSON.stringify({ r: '', p: { big: 10 } }))).toBeNull();
    expect(readBet(JSON.stringify({ r: 'r1', p: {} }))).toBeNull();
    expect(readBet(JSON.stringify({ r: 'r1', p: { 'total-3': 10 } }))).toBeNull();
    expect(readBet(JSON.stringify({ r: 'r1', p: [10] }))).toBeNull();
  });

  it('tells which throw it is on and whether it is done with', () => {
    expect(isBetOn(bet, 'r1')).toBe(true);
    expect(isBetOn(bet, 'r2')).toBe(false);
    expect(isBetOn(null, 'r1')).toBe(false);
    expect(isBetClosed(bet)).toBe(false);
    expect(isBetClosed({ ...bet, settled: { from: 1, to: 2 } })).toBe(true);
    expect(isBetClosed({ ...bet, voided: true })).toBe(true);
  });

  it('adds up what every spot gains or loses on a throw', () => {
    expect(stakedOf(bet.chips)).toBe(150);
    expect(chipPayoutsOf(bet.chips, [1, 4, 5])).toEqual([100, 300]);
    expect(payoutOf(bet.chips, [1, 4, 5])).toBe(400);
    expect(payoutOf(bet.chips, [2, 2, 2])).toBe(-150);
    expect(payoutOf(bet.chips, [5, 5, 6])).toBe(-150);
    expect(payoutOf(bet.chips, [3, 3, 4])).toBe(400);
    expect(payoutOf(bet.chips, [2, 4, 4])).toBe(400);
  });

  it('finds the most and the least a bet can come to over every throw', () => {
    const chips = [
      { spot: 'small', amount: 100 },
      { spot: 'big', amount: 100 },
    ] as const;

    expect(payoutRangeOf(bet.chips)).toEqual({ best: 400, worst: -150, bestDice: expect.any(Array) });
    expect(payoutRangeOf(chips)).toEqual({ best: 0, worst: -200, bestDice: [1, 1, 2] });
    expect(payoutRangeOf([{ spot: 'triple-6', amount: 10 }])).toEqual({ best: 1500, worst: -10, bestDice: [6, 6, 6] });
    expect(
      payoutRangeOf([
        { spot: 'big', amount: 50 },
        { spot: 'total-14', amount: 20 },
        { spot: 'combo-56', amount: 20 },
        { spot: 'single-6', amount: 20 },
      ])
    ).toEqual({ best: 410, worst: -110, bestDice: [3, 5, 6] });
    expect(payoutRangeOf([])).toEqual({ best: 0, worst: 0, bestDice: null });
  });
});
