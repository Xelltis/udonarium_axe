import { payoutOf, sideOfDice } from '@axe/domain/chohan/chohan-rules';

describe('chō-han rules', () => {
  describe('sideOfDice()', () => {
    it('calls an even total even (丁) and an odd one odd (半)', () => {
      expect(sideOfDice([4, 6])).toBe('cho');
      expect(sideOfDice([1, 1])).toBe('cho');
      expect(sideOfDice([2, 3])).toBe('han');
      expect(sideOfDice([6, 5])).toBe('han');
    });
  });

  describe('payoutOf()', () => {
    it('pays what was staked on the right side and takes it on the wrong one', () => {
      expect(payoutOf('cho', 200, [4, 6])).toBe(200);
      expect(payoutOf('han', 50, [4, 6])).toBe(-50);
      expect(payoutOf('han', 30, [2, 3])).toBe(30);
    });
  });
});
