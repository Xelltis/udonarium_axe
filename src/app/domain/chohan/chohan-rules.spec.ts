import {
  CHOHAN_HISTORY_LIMIT,
  clampStake,
  diceFromBytes,
  payoutOf,
  pushHistory,
  readDice,
  readHistory,
  sideOfDice,
  stakeAfter,
  writeDice,
} from '@axe/domain/chohan/chohan-rules';

describe('chō-han rules', () => {
  describe('sideOfDice()', () => {
    it('calls an even total even (丁) and an odd one odd (半)', () => {
      expect(sideOfDice([4, 6])).toBe('cho');
      expect(sideOfDice([1, 1])).toBe('cho');
      expect(sideOfDice([2, 3])).toBe('han');
      expect(sideOfDice([6, 5])).toBe('han');
    });
  });

  describe('readDice() and writeDice()', () => {
    it('reads back what it wrote', () => {
      expect(readDice(writeDice([3, 5]))).toEqual([3, 5]);
    });

    it('reads nothing that is not two faces of a die', () => {
      expect(readDice('')).toBeNull();
      expect(readDice('3')).toBeNull();
      expect(readDice('0,4')).toBeNull();
      expect(readDice('7,1')).toBeNull();
      expect(readDice('2.5,1')).toBeNull();
      expect(readDice('1,2,3')).toBeNull();
      expect(readDice(undefined)).toBeNull();
    });
  });

  describe('the throws remembered', () => {
    it('puts the newest first', () => {
      const once = pushHistory('', [4, 6]);
      const twice = pushHistory(once, [2, 3]);

      expect(readHistory(twice)).toEqual([
        [2, 3],
        [4, 6],
      ]);
    });

    it(`keeps no more than ${CHOHAN_HISTORY_LIMIT}`, () => {
      let history = '';
      for (let i = 0; i < CHOHAN_HISTORY_LIMIT + 3; i++) history = pushHistory(history, [1 + (i % 6), 2]);

      expect(readHistory(history)).toHaveLength(CHOHAN_HISTORY_LIMIT);
      expect(readHistory(history)[0]).toEqual([1 + ((CHOHAN_HISTORY_LIMIT + 2) % 6), 2]);
    });

    it('leaves out what it cannot read', () => {
      expect(readHistory('4,6;x;9,9;1,2')).toEqual([
        [4, 6],
        [1, 2],
      ]);
    });
  });

  describe('diceFromBytes()', () => {
    it('turns bytes into faces', () => {
      expect(diceFromBytes([0, 5])).toEqual([1, 6]);
      expect(diceFromBytes([6, 251])).toEqual([1, 6]);
    });

    it('passes over the bytes past the last whole six, which would lean toward the low faces', () => {
      expect(diceFromBytes([252, 255, 1, 253, 2])).toEqual([2, 3]);
    });

    it('gives nothing when the bytes run out first', () => {
      expect(diceFromBytes([252, 3])).toBeNull();
      expect(diceFromBytes([])).toBeNull();
    });

    it('comes out even across every byte that is kept', () => {
      const counts = [0, 0, 0, 0, 0, 0];
      for (let byte = 0; byte < 256; byte++) {
        const dice = diceFromBytes([byte, byte]);
        if (dice) counts[dice[0] - 1]++;
      }

      expect(new Set(counts).size).toBe(1);
    });
  });

  describe('payoutOf()', () => {
    it('pays what was staked on the right side and takes it on the wrong one', () => {
      expect(payoutOf('cho', 200, [4, 6])).toBe(200);
      expect(payoutOf('han', 50, [4, 6])).toBe(-50);
      expect(payoutOf('han', 30, [2, 3])).toBe(30);
    });
  });

  describe('stakeAfter()', () => {
    it('raises or lowers the value by the payout', () => {
      expect(stakeAfter(120, -50)).toBe(70);
      expect(stakeAfter(120, 50)).toBe(170);
    });

    it('never takes the value below nothing', () => {
      expect(stakeAfter(30, -50)).toBe(0);
    });

    it('never raises it past the upper bound, nor lowers one already past it by winning', () => {
      expect(stakeAfter(18, 10, 20)).toBe(20);
      expect(stakeAfter(25, 10, 20)).toBe(25);
      expect(stakeAfter(25, -10, 20)).toBe(15);
    });
  });

  describe('clampStake()', () => {
    it('keeps a whole amount up to all that is held', () => {
      expect(clampStake(200, 1000)).toBe(200);
      expect(clampStake(1500, 1000)).toBe(1000);
      expect(clampStake(12.7, 1000)).toBe(12);
    });

    it('stakes nothing where nothing is held or the amount is no amount', () => {
      expect(clampStake(10, 0)).toBe(0);
      expect(clampStake(-5, 100)).toBe(0);
      expect(clampStake(Number.NaN, 100)).toBe(0);
    });
  });
});
