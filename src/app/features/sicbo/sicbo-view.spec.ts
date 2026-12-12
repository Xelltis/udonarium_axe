import type { SicboBet } from '@axe/domain/sicbo/sicbo-bet';
import { SICBO_SPOTS } from '@axe/domain/sicbo/sicbo-rules';
import {
  callOf,
  facesOf,
  othersOnSpots,
  outcomeOf,
  rateLabelOf,
  SICBO_BOARD,
  wonSpotsOf,
} from '@axe/features/sicbo/sicbo-view';

describe('sicbo-view', () => {
  const bet: SicboBet = {
    round: 'r1',
    stake: { kind: 'points' },
    chips: [
      { spot: 'big', amount: 200 },
      { spot: 'single-6', amount: 100 },
    ],
  };

  it('lays every spot on the board once, in the order the layout lists them', () => {
    expect(SICBO_BOARD.flatMap((section) => section.spots)).toEqual(SICBO_SPOTS);
    expect(SICBO_BOARD.map((section) => [section.key, section.spots.length, section.columns])).toEqual([
      ['evenMoney', 4, 4],
      ['triples', 7, 7],
      ['doubles', 6, 6],
      ['totals', 14, 7],
      ['combos', 15, 5],
      ['singles', 6, 6],
    ]);
    expect(SICBO_BOARD[0].spots).toEqual(['small', 'odd', 'even', 'big']);
  });

  it('draws each spot with its faces and prints what it pays', () => {
    expect([
      facesOf('triple-4'),
      facesOf('double-2'),
      facesOf('combo-35'),
      facesOf('single-6'),
      facesOf('big'),
    ]).toEqual([[4, 4, 4], [2, 2], [3, 5], [6], []]);
    expect(
      ['small', 'anyTriple', 'triple-1', 'double-1', 'total-4', 'total-10', 'combo-12', 'single-1'].map((spot) =>
        rateLabelOf(spot as never)
      )
    ).toEqual(['1:1', '1:24', '1:150', '1:8', '1:50', '1:6', '1:5', '1:1〜1:3']);
  });

  it('calls a throw by its total, big or small and odd or even, and a triple as a triple alone', () => {
    expect(callOf([3, 5, 6])).toEqual({ total: 14, size: 'big', parity: 'even' });
    expect(callOf([1, 2, 4])).toEqual({ total: 7, size: 'small', parity: 'odd' });
    expect(callOf([4, 4, 4])).toEqual({ total: 12, size: 'triple', parity: null });
    expect([...wonSpotsOf([4, 4, 4])]).toEqual(['anyTriple', 'triple-4', 'double-4', 'total-12', 'single-4']);
  });

  it('tells what a bet came to spot by spot, and nothing before the throw', () => {
    expect(outcomeOf(bet, null)).toBeNull();
    expect(outcomeOf(bet, [6, 6, 6])).toEqual({
      kind: 'won',
      payout: 100,
      chips: [
        { spot: 'big', amount: 200, payout: -200 },
        { spot: 'single-6', amount: 100, payout: 300 },
      ],
      settled: null,
    });
    expect(outcomeOf({ ...bet, settled: { from: 1000, to: 700 } }, [1, 2, 3])).toMatchObject({
      kind: 'lost',
      payout: -300,
      settled: { from: 1000, to: 700 },
    });
    expect(
      outcomeOf(
        {
          ...bet,
          chips: [
            { spot: 'small', amount: 10 },
            { spot: 'big', amount: 10 },
          ],
        },
        [1, 2, 3]
      )
    ).toMatchObject({ kind: 'even', payout: 0 });
    expect(outcomeOf({ ...bet, voided: true }, [1, 2, 3])).toEqual({ kind: 'void' });
  });

  it("adds up the other seats' points on each spot, leaving this seat's own out", () => {
    const others = othersOnSpots([
      { mine: true, bet },
      { mine: false, bet },
      { mine: false, bet: { ...bet, chips: [{ spot: 'big', amount: 5 }] } },
    ]);

    expect([...others]).toEqual([
      ['big', 205],
      ['single-6', 100],
    ]);
  });
});
