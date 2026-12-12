import {
  FRESH_PURSE,
  hasSettled,
  MINIGAME_SETTLED_MEMORY,
  readPurse,
  refillPurse,
  rememberSettled,
  settlePoints,
  writePurse,
} from '@axe/domain/minigame/minigame-purse';

describe('the minigames purse', () => {
  it('starts with a thousand points and nothing settled', () => {
    expect(FRESH_PURSE).toEqual({ points: 1000, settled: [] });
    expect(readPurse(null)).toEqual(FRESH_PURSE);
  });

  it('reads back what it wrote', () => {
    const purse = { points: 340, settled: ['r2', 'r1'] };

    expect(readPurse(writePurse(purse))).toEqual(purse);
  });

  it('takes what is not a purse as a fresh one, and keeps points whole and never below nothing', () => {
    expect(readPurse('not json')).toEqual(FRESH_PURSE);
    expect(readPurse('[1]')).toEqual(FRESH_PURSE);
    expect(readPurse(JSON.stringify({ p: 'many' }))).toEqual(FRESH_PURSE);
    expect(readPurse(JSON.stringify({ p: -20, s: ['r', 3, ''] }))).toEqual({ points: 0, settled: ['r'] });
    expect(readPurse(JSON.stringify({ p: 12.7 }))).toEqual({ points: 12, settled: [] });
  });

  it('settles a bet once, gaining or losing what was staked, and no lower than nothing', () => {
    const won = settlePoints(FRESH_PURSE, 'r1', 200)!;

    expect(won).toEqual({ purse: { points: 1200, settled: ['r1'] }, from: 1000, to: 1200 });
    expect(settlePoints(won.purse, 'r1', 200)).toBeNull();
    expect(settlePoints({ points: 50, settled: [] }, 'r2', -80)).toEqual({
      purse: { points: 0, settled: ['r2'] },
      from: 50,
      to: 0,
    });
  });

  it('remembers the newest settled bets only', () => {
    let purse = FRESH_PURSE;
    for (let i = 0; i < MINIGAME_SETTLED_MEMORY + 5; i++) purse = rememberSettled(purse, `r${i}`);

    expect(purse.settled).toHaveLength(MINIGAME_SETTLED_MEMORY);
    expect(hasSettled(purse, `r${MINIGAME_SETTLED_MEMORY + 4}`)).toBe(true);
    expect(hasSettled(purse, 'r0')).toBe(false);
    expect(rememberSettled(purse, 'r24')).toBe(purse);
  });

  it('gives the starting points back only to a purse with none left', () => {
    expect(refillPurse({ points: 0, settled: ['r'] })).toEqual({ points: 1000, settled: ['r'] });
    const some = { points: 1, settled: [] };

    expect(refillPurse(some)).toBe(some);
  });
});
