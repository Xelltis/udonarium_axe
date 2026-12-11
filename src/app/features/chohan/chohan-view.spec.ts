import type { ChohanBet } from '@axe/domain/chohan/chohan-bet';
import { formatChange, formatPoints, outcomeOf, sideTotalsOf, winnersOf } from '@axe/features/chohan/chohan-view';

const points = { kind: 'points' } as const;

function bet(side: 'cho' | 'han', amount: number, extra: Partial<ChohanBet> = {}): { bet: ChohanBet } {
  return { bet: { round: 'r', side, amount, stake: points, ...extra } };
}

describe('the chō-han panel as it reads the round', () => {
  it('tells nothing of a bet before the throw is shown', () => {
    expect(outcomeOf(bet('cho', 10).bet, null)).toBeNull();
  });

  it('tells a bet won or lost by what was staked, with what it went from and to once settled', () => {
    expect(outcomeOf(bet('cho', 200).bet, [4, 6])).toEqual({ kind: 'won', payout: 200, settled: null });
    expect(outcomeOf(bet('han', 50, { settled: { from: 120, to: 70 } }).bet, [4, 6])).toEqual({
      kind: 'lost',
      payout: -50,
      settled: { from: 120, to: 70 },
    });
    expect(outcomeOf(bet('cho', 5, { voided: true }).bet, [4, 6])).toEqual({ kind: 'void' });
  });

  it('adds up each side, and counts the seats on the side the throw fell on', () => {
    const bets = [bet('cho', 200), bet('han', 50), bet('cho', 100), bet('cho', 5, { voided: true })];

    expect(sideTotalsOf(bets)).toEqual({ cho: { amount: 305, seats: 3 }, han: { amount: 50, seats: 1 } });
    expect(winnersOf(bets, [4, 6])).toBe(2);
    expect(winnersOf(bets, [2, 3])).toBe(1);
  });

  it('writes points with their thousands marked, and a change with its sign', () => {
    expect(formatPoints(1200)).toBe('1,200');
    expect([formatChange(200), formatChange(-50), formatChange(0)]).toEqual(['+200', '−50', '0']);
  });
});
