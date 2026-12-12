import { readBet, writeBet } from '@axe/domain/chohan/chohan-bet';
import { isBetClosed, isBetOn } from '@axe/domain/minigame/minigame-bet';

describe('chō-han bets', () => {
  it('reads back a bet of points', () => {
    const bet = { round: 'r1', side: 'cho', amount: 200, stake: { kind: 'points' } } as const;

    expect(readBet(writeBet(bet))).toEqual(bet);
  });

  it("reads back a bet on a character's item, with what it went from and to once settled", () => {
    const bet = {
      round: 'r2',
      side: 'han',
      amount: 50,
      stake: { kind: 'item', character: 'goblin', item: 'gold' },
      settled: { from: 120, to: 70 },
    } as const;

    expect(readBet(writeBet(bet))).toEqual(bet);
  });

  it('reads no bet from what is not one', () => {
    expect(readBet('')).toBeNull();
    expect(readBet('not json')).toBeNull();
    expect(readBet('[1,2]')).toBeNull();
    expect(readBet(JSON.stringify({ r: '', s: 'cho', a: 10 }))).toBeNull();
    expect(readBet(JSON.stringify({ r: 'r', s: 'even', a: 10 }))).toBeNull();
    expect(readBet(JSON.stringify({ r: 'r', s: 'cho', a: 0 }))).toBeNull();
    expect(readBet(JSON.stringify({ r: 'r', s: 'cho', a: '10' }))).toBeNull();
    expect(readBet(undefined)).toBeNull();
  });

  it('takes an item half named as points, and a part amount as the whole below it', () => {
    expect(readBet(JSON.stringify({ r: 'r', s: 'cho', a: 10.9, c: 'goblin' }))).toEqual({
      round: 'r',
      side: 'cho',
      amount: 10,
      stake: { kind: 'points' },
    });
  });

  it('tells a bet on this round from one left over from another', () => {
    const bet = readBet(writeBet({ round: 'r1', side: 'cho', amount: 10, stake: { kind: 'points' } }));

    expect(isBetOn(bet, 'r1')).toBe(true);
    expect(isBetOn(bet, 'r2')).toBe(false);
    expect(isBetOn(bet, '')).toBe(false);
    expect(isBetOn(null, 'r1')).toBe(false);
  });

  it('reads back a bet that came to nothing, and closes it as one settled is', () => {
    const open = { round: 'r3', side: 'cho', amount: 5, stake: { kind: 'item', character: 'c', item: 'hp' } } as const;
    const voided = { ...open, voided: true } as const;
    const settled = { ...open, settled: { from: 10, to: 15 } } as const;

    expect(readBet(writeBet(voided))).toEqual(voided);
    expect(isBetClosed(open)).toBe(false);
    expect(isBetClosed(voided)).toBe(true);
    expect(isBetClosed(settled)).toBe(true);
  });
});
