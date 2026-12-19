import { fillTriggerFormula, mayBeTriggerBotRoll, readTriggerTarget } from '@axe/domain/tabletop/trigger-formula';

describe('trigger formulas', () => {
  const sheet = (name: string) => ({ 敏捷: 3, 回避: 12, 不調: -1 })[name] ?? null;

  describe('fillTriggerFormula', () => {
    it('puts each name in braces as the number the sheet holds under it', () => {
      expect(fillTriggerFormula('2d6+{敏捷}', sheet)).toEqual({ text: '2d6+3', missing: [] });
      expect(fillTriggerFormula('{ 回避 }+5', sheet)).toEqual({ text: '12+5', missing: [] });
    });

    it('folds the sign before a number below nought into one', () => {
      expect(fillTriggerFormula('2d6+{不調}', sheet).text).toBe('2d6-1');
      expect(fillTriggerFormula('2d6-{不調}', sheet).text).toBe('2d6+1');
    });

    it('puts a name the sheet holds nothing under as nought, and names it once', () => {
      expect(fillTriggerFormula('1d20+{幸運}+{幸運}', sheet)).toEqual({ text: '1d20+0+0', missing: ['幸運'] });
    });

    it('leaves a formula naming nothing as it was written', () => {
      expect(fillTriggerFormula('1d6+2', sheet)).toEqual({ text: '1d6+2', missing: [] });
    });
  });

  describe('readTriggerTarget', () => {
    it('reads a number, or a sum of numbers', () => {
      expect(readTriggerTarget('15')).toBe(15);
      expect(readTriggerTarget('12+5')).toBe(17);
      expect(readTriggerTarget(' 10 - 2 ')).toBe(8);
    });

    it('reads nothing, or anything else, as no number to reach', () => {
      expect(readTriggerTarget('')).toBeNull();
      expect(readTriggerTarget('敏捷')).toBeNull();
      expect(readTriggerTarget('high')).toBeNull();
    });
  });

  describe('mayBeTriggerBotRoll', () => {
    it('takes a line written with Latin letters or numbers as one the dice bot may roll', () => {
      expect(mayBeTriggerBotRoll('CC<={回避}')).toBe(true);
      expect(mayBeTriggerBotRoll('2d6+{敏捷}>=10')).toBe(true);
    });

    it('takes words with neither as asking for a roll, never as one', () => {
      expect(mayBeTriggerBotRoll('敏捷')).toBe(false);
      expect(mayBeTriggerBotRoll('知覚判定')).toBe(false);
    });
  });
});
