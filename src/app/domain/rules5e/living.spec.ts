import { type KeptBy, type Living, livingCost, LIVINGS } from '@axe/domain/rules5e/living';

describe('what a day of living costs somebody', () => {
  it('is what the books have for it, for one who does nothing to earn it', () => {
    const costs = [0, 10, 20, 100, 200, 400, 1000];
    expect(LIVINGS.map((living) => livingCost('5.1', living))).toEqual(costs);
    expect(LIVINGS.map((living) => livingCost('5.2.1', living))).toEqual(costs);
  });

  it('is less by the older rules for whoever makes things, or plies a trade', () => {
    const costs = (by: KeptBy): number[] =>
      (['modest', 'comfortable', 'wealthy', 'aristocratic'] as const).map((living) => livingCost('5.1', living, by));
    expect(costs('crafting')).toEqual([0, 100, 400, 1000]);
    expect(costs('trade')).toEqual([0, 200, 400, 1000]);
    expect(costs('stage')).toEqual([0, 0, 0, 1000]);
  });

  it('is the same by the newer rules whatever one does', () => {
    const each: Living = 'comfortable';
    expect((['crafting', 'trade', 'stage'] as const).map((by) => livingCost('5.2.1', each, by))).toEqual([
      200, 200, 200,
    ]);
  });
});
